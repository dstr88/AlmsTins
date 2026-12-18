import { describe, expect, it, vi } from 'vitest';
import { CLOCK_JOBS } from '../../src/lib/cron/clockSchedule';
import { RENDER_CLOCK, overdueEmail, overdueToReport, watchedJobs, type Heartbeat } from '../../src/lib/cron/overdue';
import { runOverdueAlarm, type AlarmDeps } from '../../src/lib/cron/server/overdueAlarm';

const NOW = Date.parse('2026-12-18T12:00:00Z');
const MIN = 60_000;
const HOUR = 60 * MIN;
const watched = watchedJobs(CLOCK_JOBS);
const allowed = (name: string) => watched.find((w) => w.name === name)!.allowedMinutes;

const beat = (ageMinutes: number, over: Partial<Heartbeat> = {}): Heartbeat => {
  const ms = NOW - ageMinutes * MIN;
  return { lastSuccessMs: ms, sinceMs: ms, lastAlertedMs: null, ...over };
};
const fresh = () => new Map(watched.map((w) => [w.name, beat(0)]));
const report = (beats: Map<string, Heartbeat>) => overdueToReport(watched, beats, NOW).map((o) => o.name);

describe('when a job is overdue', () => {
  it('watches every job of the clock, and the clock itself', () => {
    expect(watched.map((w) => w.name)).toEqual([RENDER_CLOCK, ...CLOCK_JOBS.map((j) => j.id)]);
  });

  it('one missed run of a job that runs through the day is not worth an email; a missed day of a daily job is', () => {
    for (const { id, schedule, timeoutSeconds } of CLOCK_JOBS) {
      const run = timeoutSeconds / 60;
      if (schedule.everyMinutes < 1440) expect(allowed(id), id).toBeGreaterThan(2 * schedule.everyMinutes + run);
      else {
        expect(allowed(id), id).toBeGreaterThan(1440 + run);
        expect(allowed(id), id).toBeLessThan(2 * 1440);
      }
    }
  });

  it('is counted from the last success, to the minute', () => {
    const beats = fresh();
    beats.set('upgrade-anchors', beat(allowed('upgrade-anchors')));
    expect(report(beats)).toEqual([]);
    beats.set('upgrade-anchors', beat(allowed('upgrade-anchors') + 1));
    expect(report(beats)).toEqual(['upgrade-anchors']);
  });

  it('the first check, with nothing recorded yet, reports nothing', () => {
    expect(report(new Map())).toEqual([]);
  });

  it('a job that never succeeds is overdue counted from when it was first watched', () => {
    const beats = fresh();
    beats.set('promo-expiry', beat(60, { lastSuccessMs: null }));
    expect(report(beats)).toEqual([]);
    beats.set('promo-expiry', beat(3 * 1440, { lastSuccessMs: null }));
    expect(report(beats)).toEqual(['promo-expiry']);
  });

  it('the same job is written about at most once a day', () => {
    const beats = fresh();
    beats.set('price-alerts', beat(5000, { lastAlertedMs: NOW - 23 * HOUR }));
    expect(report(beats)).toEqual([]);
    beats.set('price-alerts', beat(5000, { lastAlertedMs: NOW - 24 * HOUR }));
    expect(report(beats)).toEqual(['price-alerts']);
  });

  it('a stopped Render clock is noticed although the backup keeps every job fresh', () => {
    const beats = fresh();
    beats.set(RENDER_CLOCK, beat(45));
    expect(report(beats)).toEqual([RENDER_CLOCK]);
  });
});

describe('the email', () => {
  const mail = (...names: string[]) => {
    const beats = fresh();
    for (const n of names) beats.set(n, beat(3000));
    return overdueEmail(overdueToReport(watched, beats, NOW));
  };

  it('names the job, how often it runs, and its last success', () => {
    const m = mail('upgrade-anchors');
    expect(m.subject).toBe('Almstins: 1 scheduled job is overdue');
    expect(m.text).toContain('- upgrade-anchors (every hour): last success 2026-12-16 10:00 UTC, 2 days ago');
    expect(m.text).not.toContain('verify-monitor');
  });

  it('says what a stopped clock means, and where to look', () => {
    const m = mail(RENDER_CLOCK);
    expect(m.subject).toBe('Almstins: the Render clock has stopped');
    expect(m.text).toContain('almstins-clock');
    expect(mail(RENDER_CLOCK, 'price-alerts', 'promo-expiry').subject).toBe('Almstins: the Render clock has stopped, 2 scheduled jobs are overdue');
  });

  it('points at Render for a job, never at the GitHub schedule', () => {
    const m = mail('verify-monitor');
    expect(m.text).toContain('[clock]');
    expect(m.text).not.toMatch(/GitHub/);
  });
});

describe('the alarm', () => {
  function setup(over: Partial<AlarmDeps> = {}): { beats: Map<string, Heartbeat>; released: () => Promise<void>; deps: AlarmDeps } {
    const beats = fresh();
    beats.set('price-alerts', beat(5000));
    const released = vi.fn(async () => {});
    const deps = {
      now: () => NOW,
      readHeartbeats: vi.fn(async () => beats),
      acquire: vi.fn(async () => released),
      send: vi.fn(async () => true),
      markAlerted: vi.fn(async () => {}),
      log: vi.fn(),
      ...over,
    };
    return { beats, released, deps };
  }

  it('sends one email, then records it and gives the lock back', async () => {
    const { deps, released } = setup();
    expect(await runOverdueAlarm(watched, deps)).toBe('sent');
    expect(deps.send).toHaveBeenCalledTimes(1);
    expect(deps.markAlerted).toHaveBeenCalledWith(['price-alerts']);
    expect(released).toHaveBeenCalledTimes(1);
  });

  it('an email the server did not take is not counted as sent, and the lock is kept so the next try waits', async () => {
    for (const send of [vi.fn(async () => false), vi.fn(async () => { throw new Error('smtp'); })]) {
      const { deps, released } = setup({ send });
      expect(await runOverdueAlarm(watched, deps)).toBe('failed');
      expect(deps.markAlerted).not.toHaveBeenCalled();
      expect(released).not.toHaveBeenCalled();
    }
  });

  it('with nothing overdue it takes no lock and sends nothing', async () => {
    const { deps, beats } = setup();
    beats.set('price-alerts', beat(0));
    expect(await runOverdueAlarm(watched, deps)).toBe('none');
    expect(deps.acquire).not.toHaveBeenCalled();
  });

  it('two ticks at once send one email', async () => {
    const { deps } = setup({ acquire: vi.fn(async () => null) });
    expect(await runOverdueAlarm(watched, deps)).toBe('busy');
    expect(deps.send).not.toHaveBeenCalled();

    const second = setup({
      acquire: vi.fn(async () => {
        second.beats.set('price-alerts', beat(5000, { lastAlertedMs: NOW }));
        return second.released;
      }),
    });
    expect(await runOverdueAlarm(watched, second.deps)).toBe('none');
    expect(second.deps.send).not.toHaveBeenCalled();
    expect(second.released).toHaveBeenCalled();
  });

  it('never throws, and logs no more than the kind of failure', async () => {
    const { deps } = setup({ readHeartbeats: vi.fn(async () => { throw new TypeError('password in here'); }) });
    expect(await runOverdueAlarm(watched, deps)).toBe('failed');
    expect(deps.log).toHaveBeenCalledWith('[clock] the overdue check failed: TypeError');
  });
});
