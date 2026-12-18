import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLOCK_JOBS, isDue, lastSlot, type ClockJob } from '../../src/lib/cron/clockSchedule';
import { countsOnly, runClockTick, succeeded, type ClockDeps } from '../../src/lib/cron/server/clock';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (r: string) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const exists = (r: string) => fs.existsSync(path.join(ROOT, r));

const at = (iso: string) => Date.parse(iso);

describe('the schedule math', () => {
  it('every 15 minutes, 3 past: the last slot at or before now', () => {
    const s = { everyMinutes: 15, offsetMinutes: 3 };
    expect(lastSlot(s, at('2026-12-05T10:17:59Z'))).toBe(at('2026-12-05T10:03:00Z'));
    expect(lastSlot(s, at('2026-12-05T10:18:00Z'))).toBe(at('2026-12-05T10:18:00Z'));
    expect(lastSlot(s, at('2026-12-05T10:02:00Z'))).toBe(at('2026-12-05T09:48:00Z'));
  });

  it('daily at 09:40 UTC', () => {
    const s = { everyMinutes: 1440, offsetMinutes: 580 };
    expect(lastSlot(s, at('2026-12-05T09:39:00Z'))).toBe(at('2026-12-04T09:40:00Z'));
    expect(lastSlot(s, at('2026-12-05T21:00:00Z'))).toBe(at('2026-12-05T09:40:00Z'));
  });

  it('every 3 hours, 17 past, lands on the same times as the GitHub schedule', () => {
    const s = { everyMinutes: 180, offsetMinutes: 17 };
    expect(lastSlot(s, at('2026-12-05T04:00:00Z'))).toBe(at('2026-12-05T03:17:00Z'));
  });

  it('a job the clock never started is not due: the first tick only notes the time', () => {
    expect(isDue({ everyMinutes: 15, offsetMinutes: 3 }, null, at('2026-12-05T10:20:00Z'))).toBe(false);
  });

  it('due once a slot has passed since the last start, and not again until the next', () => {
    const s = { everyMinutes: 15, offsetMinutes: 3 };
    expect(isDue(s, at('2026-12-05T10:03:10Z'), at('2026-12-05T10:17:00Z'))).toBe(false);
    expect(isDue(s, at('2026-12-05T10:03:10Z'), at('2026-12-05T10:18:00Z'))).toBe(true);
  });

  it('missed slots are made up once, not once each', () => {
    const s = { everyMinutes: 15, offsetMinutes: 3 };
    const last = at('2026-12-05T08:03:00Z');
    expect(isDue(s, last, at('2026-12-05T10:20:00Z'))).toBe(true);
    // After that one start, the next is the next slot.
    expect(isDue(s, at('2026-12-05T10:20:00Z'), at('2026-12-05T10:32:00Z'))).toBe(false);
  });
});

describe('the clock and the GitHub workflows agree', () => {
  const ids = CLOCK_JOBS.map((j) => j.id);

  it('each job id is unique', () => {
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const job of CLOCK_JOBS) {
    it(`${job.id}: its endpoint exists, and its workflow calls it, with the same time limit`, () => {
      expect(exists(`src/pages/api/cron/${job.id}.ts`)).toBe(true);
      expect(job.path).toBe(`/api/cron/${job.id}`);
      const wf = read(`.github/workflows/${job.id}.yml`);
      expect(wf).toContain(`$SYNC_URL${job.path}`);
      const max = /--max-time (\d+)/.exec(wf)?.[1];
      expect(Number(max)).toBe(job.timeoutSeconds);
    });

    it(`${job.id}: its workflow's schedule stands down once CRON_CLOCK is "render", and a run by hand still works`, () => {
      const wf = read(`.github/workflows/${job.id}.yml`);
      expect(wf).toContain("if: ${{ github.event_name != 'schedule' || vars.CRON_CLOCK != 'render' }}");
      expect(wf).toMatch(/workflow_dispatch:/);
    });
  }

  it('no workflow outside the clock carries the stand-down, so nothing is switched off by mistake', () => {
    const files = fs.readdirSync(path.join(ROOT, '.github/workflows')).filter((f) => f.endsWith('.yml'));
    const withSwitch = files.filter((f) => read(`.github/workflows/${f}`).includes('CRON_CLOCK')).map((f) => f.replace(/\.yml$/, ''));
    expect(withSwitch.sort()).toEqual([...ids].sort());
  });

  it('the backup starter calls the tick every hour, says who it is, and its schedule never stands down', () => {
    const wf = read('.github/workflows/job-clock-backup.yml');
    expect(wf).toMatch(/- cron: '\d+ \* \* \* \*'/);
    expect(wf).toContain('"$SYNC_URL/api/cron/tick?starter=backup"');
    expect(wf).toContain('-H "x-cron-secret: $CRON_SECRET"');
    expect(wf).not.toContain('?secret=');
    expect(wf).not.toMatch(/^\s+if:/m);
    expect(read('src/pages/api/cron/tick.ts')).toContain("searchParams.get('starter') !== 'backup'");
  });

  it('the tick endpoint has a handler for every job, and no other', () => {
    const src = read('src/pages/api/cron/tick.ts');
    const handlers = [...src.matchAll(/'([a-z-]+)': \(\) => import\('\.\/([a-z-]+)'\)/g)];
    expect(handlers.map((m) => m[1]).sort()).toEqual([...ids].sort());
    for (const m of handlers) expect(m[2]).toBe(m[1]);
  });

  it('the tick reads the secret from the header only, compared in constant time', () => {
    const src = read('src/pages/api/cron/tick.ts');
    expect(src).toContain("cronSecretMatches(secret, request.headers.get('x-cron-secret'))");
    expect(src).not.toMatch(/searchParams\.get\(['"]secret['"]\)/);
  });
});

describe('one tick', () => {
  const job = (id: string, everyMinutes = 15, offsetMinutes = 0): ClockJob =>
    ({ id, path: `/api/cron/${id}`, schedule: { everyMinutes, offsetMinutes }, timeoutSeconds: 300 });

  function deps(over: Partial<ClockDeps> & { last?: Record<string, number | null> } = {}) {
    const last = { ...(over.last ?? {}) };
    const lines: string[] = [];
    const released: string[] = [];
    const succeededJobs: string[] = [];
    const d: ClockDeps = {
      now: () => at('2026-12-05T10:16:00Z'),
      readLastStart: async (id) => (id in last ? last[id] : null),
      writeLastStart: async (id, ms) => { last[id] = ms; },
      acquire: async (id) => async () => { released.push(id); },
      call: async () => ({ status: 200, body: { ok: true, sent: 2, label: 'Main wallet', ids: ['a'] } }),
      recordSuccess: async (id) => { succeededJobs.push(id); },
      log: (l) => lines.push(l),
      ...over,
    };
    return { d, last, lines, released, succeededJobs };
  }

  it('a job never started is noted, not run', async () => {
    const { d, last } = deps();
    const call = vi.fn(d.call);
    const r = await runClockTick({ ...d, call }, [job('a')]);
    expect(r.noted).toEqual(['a']);
    expect(r.started).toEqual([]);
    expect(call).not.toHaveBeenCalled();
    expect(last.a).toBe(at('2026-12-05T10:16:00Z'));
  });

  it('a due job starts, records its start, logs counts only, and releases its lock', async () => {
    const { d, last, lines, released } = deps({ last: { a: at('2026-12-05T09:50:00Z') } });
    const r = await runClockTick(d, [job('a')]);
    await Promise.all(r.runs);
    expect(r.started).toEqual(['a']);
    expect(last.a).toBe(at('2026-12-05T10:16:00Z'));
    expect(lines).toEqual(['[clock] a HTTP 200 {"ok":true,"sent":2}']);
    expect(released).toEqual(['a']);
  });

  it('a job that is not due is left alone', async () => {
    const { d } = deps({ last: { a: at('2026-12-05T10:15:30Z') } });
    const call = vi.fn(d.call);
    const r = await runClockTick({ ...d, call }, [job('a')]);
    expect(r.started).toEqual([]);
    expect(call).not.toHaveBeenCalled();
  });

  it('a due job whose last run still holds the lock is skipped, and its start is not moved', async () => {
    const before = at('2026-12-05T09:50:00Z');
    const { d, last } = deps({ last: { a: before }, acquire: async () => null });
    const r = await runClockTick(d, [job('a')]);
    expect(r.busy).toEqual(['a']);
    expect(last.a).toBe(before);
  });

  it('a run that throws logs only the error name and still releases the lock', async () => {
    const { d, lines, released } = deps({
      last: { a: at('2026-12-05T09:50:00Z') },
      call: async () => { throw new TypeError('wallet 0xabc for tenant t1 failed'); },
    });
    const r = await runClockTick(d, [job('a')]);
    await Promise.all(r.runs);
    expect(lines).toEqual(['[clock] a failed: TypeError']);
    expect(released).toEqual(['a']);
  });

  it('an answer that is not JSON says so, with no body', async () => {
    const { d, lines } = deps({ last: { a: at('2026-12-05T09:50:00Z') }, call: async () => ({ status: 502, body: null }) });
    const r = await runClockTick(d, [job('a')]);
    await Promise.all(r.runs);
    expect(lines).toEqual(['[clock] a HTTP 502 (response was not JSON)']);
  });

  it('one job failing to start does not stop the others', async () => {
    const { d } = deps({
      last: { a: at('2026-12-05T09:50:00Z'), b: at('2026-12-05T09:50:00Z') },
      acquire: async (id) => { if (id === 'a') throw new Error('db down'); return async () => undefined; },
    });
    const r = await runClockTick(d, [job('a'), job('b')]);
    await Promise.all(r.runs);
    expect(r.started).toEqual(['b']);
  });

  it('two starters at once run a due job once: the second sees the first one\'s start after taking the lock', async () => {
    const { d, last, released } = deps({ last: { a: at('2026-12-05T09:50:00Z') } });
    // The first starter runs the whole job between this tick's first read and its lock.
    let reads = 0;
    const call = vi.fn(d.call);
    const r = await runClockTick({
      ...d, call,
      readLastStart: async () => (++reads === 1 ? at('2026-12-05T09:50:00Z') : at('2026-12-05T10:15:58Z')),
    }, [job('a')]);
    expect(reads).toBe(2);
    expect(r.started).toEqual([]);
    expect(call).not.toHaveBeenCalled();
    expect(last.a).toBe(at('2026-12-05T09:50:00Z'));
    expect(released).toEqual(['a']);
  });

  it('a start that cannot be recorded runs nothing and gives the lock back', async () => {
    const { d, released, lines } = deps({ last: { a: at('2026-12-05T09:50:00Z') }, writeLastStart: async () => { throw new Error('db down'); } });
    const r = await runClockTick(d, [job('a')]);
    expect(r.started).toEqual([]);
    expect(released).toEqual(['a']);
    expect(lines).toEqual(['[clock] a could not be started: Error']);
  });

  it.each([
    ['2xx and ok', { status: 200, body: { ok: true } }, ['a']],
    ['2xx with no ok field', { status: 200, body: { checked: 3 } }, ['a']],
    ['2xx that says ok: false', { status: 200, body: { ok: false } }, []],
    ['an error status', { status: 503, body: { ok: true } }, []],
    ['2xx that is not JSON', { status: 200, body: null }, []],
  ])('a run counts as a success, or not: %s', async (_what, answer, expected) => {
    const { d, succeededJobs } = deps({ last: { a: at('2026-12-05T09:50:00Z') }, call: async () => answer });
    const r = await runClockTick(d, [job('a')]);
    await Promise.all(r.runs);
    expect(succeededJobs).toEqual(expected);
    expect(succeeded(answer.status, answer.body)).toBe(expected.length === 1);
  });

  it('countsOnly keeps numbers and true/false, nothing else', () => {
    expect(countsOnly({ ok: true, n: 3, wallet: '0xabc', list: [1], nested: { a: 1 } })).toEqual({ ok: true, n: 3 });
    expect(countsOnly(null)).toEqual({});
    expect(countsOnly([1, 2])).toEqual({});
  });
});
