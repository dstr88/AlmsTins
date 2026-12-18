import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The tick answers at once; its heartbeat and the overdue check go on behind it and can't break it. */
const t = vi.hoisted(() => ({ recorded: [] as string[], read: vi.fn(), sent: [] as Array<{ to: string; subject: string }>, mail: {} as object, alerted: [] as string[] }));
vi.mock('@/lib/tursoCache', () => ({ getCache: async () => ({ at: Date.now() }), setCache: async () => {} }));
vi.mock('@/lib/cacheLock', () => ({ acquireLock: async (key: string) => ({ key, token: 't', expiresAt: 0 }), releaseLock: async () => {} }));
vi.mock('@/lib/cronHeartbeat', () => ({
  recordCronSuccess: async (n: string) => { t.recorded.push(n); },
  readHeartbeats: t.read,
  markCronAlerted: async (n: string[]) => { t.alerted.push(...n); },
}));
vi.mock('@/lib/email', () => ({ sendMail: async (m: { to: string; subject: string }) => { t.sent.push(m); return t.mail; } }));

import { GET } from '../../src/pages/api/cron/tick';

const tick = (query = '', secret = 'test-secret') =>
  (GET as unknown as (c: { request: Request }) => Promise<Response>)({
    request: new Request(`https://app.test/api/cron/tick${query}`, { headers: { 'x-cron-secret': secret } }),
  });
const old = () => new Map([['price-alerts', { lastSuccessMs: 0, sinceMs: 0, lastAlertedMs: null }]]);
const settle = () => new Promise((r) => setTimeout(r, 10));

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'test-secret');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  t.recorded.length = 0; t.sent.length = 0; t.alerted.length = 0;
  t.mail = { messageId: 'x', accepted: ['owner'], rejected: [] };
  t.read.mockReset().mockResolvedValue(new Map());
});

describe('GET /api/cron/tick', () => {
  it("records the Render clock's call, and not the backup's", async () => {
    expect((await tick()).status).toBe(200);
    expect(t.recorded).toEqual(['render-clock']);
    t.recorded.length = 0;
    expect((await tick('?starter=backup')).status).toBe(200);
    await settle();
    expect(t.recorded).toEqual([]);
    expect(t.read).toHaveBeenCalledTimes(2);
  });

  it('answers without waiting for the overdue check, and when the check fails', async () => {
    t.read.mockReturnValue(new Promise(() => {}));
    expect(await (await tick()).json()).toEqual({ ok: true, started: 0, noted: 0, busy: 0 });
    t.read.mockRejectedValue(new Error('db down'));
    expect((await tick()).status).toBe(200);
    await settle();
  });

  it.each([
    ['accepted', { messageId: 'x', accepted: ['owner'], rejected: [] }, ['price-alerts']],
    ['refused', { messageId: 'x', accepted: [], rejected: ['owner'] }, []],
    ['no mail server', { skipped: 'mail_unconfigured' }, []],
  ])('an overdue job is emailed, and counted only once the mail is taken: %s', async (_w, mail, alerted) => {
    t.mail = mail;
    t.read.mockResolvedValue(old());
    await tick('?starter=backup');
    await settle();
    expect(t.sent).toHaveLength(1);
    expect(t.alerted).toEqual(alerted);
  });

  it('a wrong secret records, checks and starts nothing', async () => {
    expect((await tick('', 'wrong')).status).toBe(401);
    await settle();
    expect(t.recorded).toEqual([]);
    expect(t.read).not.toHaveBeenCalled();
  });
});
