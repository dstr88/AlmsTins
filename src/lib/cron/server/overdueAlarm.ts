/**
 * The alarm for scheduled jobs, run in the background of every tick (/api/cron/tick).
 *
 * It reads the last successes, and when a job is overdue (../overdue.ts) it emails the owner once.
 * Render's clock and the GitHub backup both reach it, so either one alone is enough. A job counts
 * as written about only once the mail server took the email. After a refused or failed send the
 * lock is left to run out, so the next try comes ten minutes later and not with every tick.
 *
 * Never throws: an alarm that fails must not touch the jobs.
 */
import { overdueEmail, overdueToReport, type Heartbeat, type Watched } from '../overdue';

export const ALARM_LOCK_SECONDS = 600;

export interface AlarmDeps {
  now: () => number;
  /** Each name's heartbeat. A name never seen before starts being watched now. */
  readHeartbeats: (names: string[]) => Promise<Map<string, Heartbeat>>;
  acquire: (ttlSeconds: number) => Promise<(() => Promise<void>) | null>;
  /** True only when the mail server accepted the email. */
  send: (mail: { subject: string; text: string }) => Promise<boolean>;
  markAlerted: (names: string[]) => Promise<void>;
  log: (line: string) => void;
}

export async function runOverdueAlarm(watched: readonly Watched[], deps: AlarmDeps): Promise<'none' | 'busy' | 'sent' | 'failed'> {
  try {
    const names = watched.map((w) => w.name);
    const due = async () => overdueToReport(watched, await deps.readHeartbeats(names), deps.now());
    if ((await due()).length === 0) return 'none';

    const release = await deps.acquire(ALARM_LOCK_SECONDS);
    if (!release) return 'busy';
    // Read again: another tick may have sent the email between the first read and the lock.
    const list = await due();
    if (list.length === 0) {
      await release();
      return 'none';
    }
    const sent = await deps.send(overdueEmail(list));
    deps.log(`[clock] overdue: ${list.map((o) => o.name).join(', ')} (email ${sent ? 'sent' : 'not accepted'})`);
    if (!sent) return 'failed';
    await deps.markAlerted(list.map((o) => o.name));
    await release();
    return 'sent';
  } catch (err) {
    deps.log(`[clock] the overdue check failed: ${err instanceof Error ? err.name : 'error'}`);
    return 'failed';
  }
}
