// REAL-POSTGRES TEST, opt-in (RUN_PG_CRON_HEARTBEAT=1 + a DATABASE_URL on localhost); it WRITES and
// CREATES TABLES. Not run by CI. Point it at an EMPTY, THROWAWAY database.
//
//   RUN_PG_CRON_HEARTBEAT=1 DATABASE_URL=postgres://postgres@127.0.0.1:54329/cron_heartbeat_test \
//     npx vitest run tests/pgCronHeartbeat.test.ts
import { describe, expect, it } from 'vitest';

const OPT_IN = process.env.RUN_PG_CRON_HEARTBEAT === '1';
const URL_HOST = (() => { try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; } })();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
  throw new Error('RUN_PG_CRON_HEARTBEAT=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows and creates tables.');
}
const d = OPT_IN ? describe : describe.skip;

d('the job heartbeats, on a real Postgres', () => {
  it('a new name starts being watched, and an alert does not move when', async () => {
    const { readHeartbeats, markCronAlerted, recordCronSuccess } = await import('../src/lib/cronHeartbeat');
    const { db } = await import('../src/lib/db');
    expect((await readHeartbeats(['a', 'b'])).size).toBe(0);
    let beats = await readHeartbeats(['a', 'b']);
    expect([...beats.keys()].sort()).toEqual(['a', 'b']);
    expect(beats.get('a')).toMatchObject({ lastSuccessMs: null, lastAlertedMs: null });
    expect(Math.abs(Date.now() - beats.get('a')!.sinceMs)).toBeLessThan(5000);

    await db.execute({ sql: `UPDATE cron_heartbeat SET updated_at = ? WHERE name = 'a'`, args: ['2026-12-01 00:00:00'] });
    await markCronAlerted(['a']);
    beats = await readHeartbeats(['a', 'b']);
    expect(beats.get('a')!.sinceMs).toBe(Date.parse('2026-12-01T00:00:00Z'));
    expect(beats.get('a')!.lastAlertedMs).not.toBeNull();
    expect(beats.get('b')!.lastAlertedMs).toBeNull();

    await recordCronSuccess('a');
    beats = await readHeartbeats(['a', 'b']);
    expect(Math.abs(Date.now() - beats.get('a')!.lastSuccessMs!)).toBeLessThan(5000);
    expect(beats.get('a')!.lastAlertedMs).not.toBeNull();
  });
});
