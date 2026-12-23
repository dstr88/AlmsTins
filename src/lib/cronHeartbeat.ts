/**
 * cronHeartbeat.ts: when each scheduled job last finished well.
 *
 * A job that stops running cannot say so itself. Each job the clock runs has its last success
 * recorded here (src/lib/cron/server/clock.ts; verify-monitor also records its own, so a run by
 * hand counts), and every tick checks the table and emails the owner when one is overdue
 * (src/lib/cron/overdue.ts, src/lib/cron/server/overdueAlarm.ts).
 *
 * Global operator state, not tenant data: a job either ran or it didn't.
 *
 * `updated_at` is the last success or, for a job that has none yet, when it was first watched.
 * Sending an alert never moves it.
 */
import { db } from '@/lib/db';
import type { Heartbeat } from '@/lib/cron/overdue';

const nowUtc = (): string => new Date().toISOString().replace('T', ' ').slice(0, 19);
const parseUtcMs = (s: unknown): number | null => {
  const ms = s ? Date.parse(`${String(s).replace(' ', 'T')}Z`) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

let ensured = false;
async function ensure(): Promise<void> {
  if (ensured) return;
  await db.execute({
    sql: `CREATE TABLE IF NOT EXISTS cron_heartbeat (
            name            TEXT PRIMARY KEY,
            last_success_at TEXT,
            last_alerted_at TEXT,
            updated_at      TEXT NOT NULL
          )`,
    args: [],
  });
  ensured = true;
}

/** Record that a scheduled job finished well just now. Fail-soft: never breaks the job it is attached to. */
export async function recordCronSuccess(name: string): Promise<void> {
  try {
    await ensure();
    const now = nowUtc();
    await db.execute({
      sql: `INSERT INTO cron_heartbeat (name, last_success_at, last_alerted_at, updated_at)
            VALUES (?, ?, NULL, ?)
            ON CONFLICT (name) DO UPDATE SET
              last_success_at = excluded.last_success_at,
              updated_at      = excluded.updated_at`,
      args: [name, now, now],
    });
  } catch (e) {
    console.error('[cronHeartbeat] record failed:', e instanceof Error ? e.name : 'error');
  }
}

/** Each name's heartbeat. A name with no row gets one, so it is watched from now on. */
export async function readHeartbeats(names: string[]): Promise<Map<string, Heartbeat>> {
  await ensure();
  const res = await db.execute({ sql: `SELECT name, last_success_at, last_alerted_at, updated_at FROM cron_heartbeat`, args: [] });
  const beats = new Map<string, Heartbeat>();
  for (const r of res.rows as unknown as Array<Record<string, unknown>>) {
    const lastSuccessMs = parseUtcMs(r.last_success_at);
    const sinceMs = lastSuccessMs ?? parseUtcMs(r.updated_at);
    if (sinceMs === null) continue;
    beats.set(String(r.name), { lastSuccessMs, sinceMs, lastAlertedMs: parseUtcMs(r.last_alerted_at) });
  }
  for (const name of names) {
    if (beats.has(name)) continue;
    await db.execute({
      sql: `INSERT INTO cron_heartbeat (name, last_success_at, last_alerted_at, updated_at)
            VALUES (?, NULL, NULL, ?) ON CONFLICT (name) DO NOTHING`,
      args: [name, nowUtc()],
    });
  }
  return beats;
}

/** The owner was told about these jobs just now. */
export async function markCronAlerted(names: string[]): Promise<void> {
  const now = nowUtc();
  for (const name of names) {
    await db.execute({ sql: `UPDATE cron_heartbeat SET last_alerted_at = ? WHERE name = ?`, args: [now, name] });
  }
}
