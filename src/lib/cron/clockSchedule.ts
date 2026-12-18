/**
 * The Render clock's schedule: which /api/cron/* jobs it starts, and when.
 *
 * Why this exists (Dec 5, 2026): GitHub Actions skipped almost every scheduled run on this
 * repository. From Dec 2 to Dec 5 the price alerts (every 15 minutes) ran 7 times in 93 hours, the
 * health-factor alerts (every 30) ran 7 times, and the hourly Bitcoin-stamp upgrade ran 7 times. One
 * Render cron service now calls /api/cron/tick every minute, and the tick starts each job below when
 * its time has come. Plan: Planning/claudeCronReliability-plan.html in the owner's vault.
 *
 * Only the jobs where lateness breaks a promise are here. The wallet updates joined them on
 * Dec 17, 2026 (hourly, instead of five weekly GitHub jobs). The weekly Aave sync, the monthly
 * digest, the PetroTins reminder and the agent-wallet pass (a loop of calls, then the day's reports)
 * stay on GitHub, where a few hours late does no harm. Each job here keeps its GitHub workflow for a
 * run by hand; the workflow's schedule stands down once the repository variable CRON_CLOCK is
 * "render" (tests/cron/clockSchedule.test.ts checks both sides).
 *
 * A second starter, .github/workflows/job-clock-backup.yml, makes the same call about once an hour
 * (Dec 18, 2026), so the jobs go on if Render's clock stops. Its schedule never stands down.
 *
 * Pure: no imports, no clock of its own. Times are UTC.
 */

/** A job's slots: every `everyMinutes` minutes, `offsetMinutes` past each boundary, counted from
 *  midnight UTC. Daily at 09:40 is { everyMinutes: 1440, offsetMinutes: 580 }. */
export interface ClockSchedule {
  everyMinutes: number;
  offsetMinutes: number;
}

export interface ClockJob {
  /** The workflow file's name without .yml, and the endpoint's last path segment. */
  id: string;
  path: string;
  schedule: ClockSchedule;
  /** How long one run may take, as the workflow's curl --max-time allowed. The run's lock lasts
   *  this long plus a minute, so a run that hangs cannot hold the job for ever. */
  timeoutSeconds: number;
}

const daily = (hh: number, mm: number): ClockSchedule => ({ everyMinutes: 1440, offsetMinutes: hh * 60 + mm });
const every = (everyMinutes: number, offsetMinutes: number): ClockSchedule => ({ everyMinutes, offsetMinutes });

export const CLOCK_JOBS: readonly ClockJob[] = [
  { id: 'price-alerts', path: '/api/cron/price-alerts', schedule: every(15, 3), timeoutSeconds: 300 },
  // Every minute; each alert then waits 1, 15 or 30 minutes by how close its wallet is to the
  // alert line (src/lib/aave/healthCheckCadence.ts; owner decision, Dec 5, 2026).
  { id: 'health-alerts', path: '/api/cron/health-alerts', schedule: every(1, 0), timeoutSeconds: 240 },
  { id: 'upgrade-anchors', path: '/api/cron/upgrade-anchors', schedule: every(60, 15), timeoutSeconds: 600 },
  // One Bitcoin stamp an hour over every new signature (Dec 8, 2026). Late runs leave signatures
  // undated for longer, which is the gap this job exists to close.
  { id: 'signature-checkpoint', path: '/api/cron/signature-checkpoint', schedule: every(60, 45), timeoutSeconds: 300 },
  { id: 'onboarding-drip', path: '/api/cron/onboarding-drip', schedule: every(60, 0), timeoutSeconds: 300 },
  { id: 'purge-documents', path: '/api/cron/purge-documents', schedule: every(60, 35), timeoutSeconds: 600 },
  // A few wallets an hour, longest wait first (src/lib/sync/dueWallets.ts).
  { id: 'sync-due-wallets', path: '/api/cron/sync-due-wallets', schedule: every(60, 25), timeoutSeconds: 3000 },
  // Security warnings on the user's own wallets (src/lib/walletRisks/due.ts).
  { id: 'check-wallet-risks', path: '/api/cron/check-wallet-risks', schedule: every(60, 50), timeoutSeconds: 1800 },
  // Emails about look-alike addresses that turned up since the last look (src/lib/lookalikeAlerts/).
  { id: 'lookalike-alerts', path: '/api/cron/lookalike-alerts', schedule: every(60, 10), timeoutSeconds: 900 },
  // Pages watched in Verify: each has its own next check time, and a change is read again after a
  // minute before its owner is told (src/lib/pageWatching/rules.ts).
  { id: 'watch-pages', path: '/api/cron/watch-pages', schedule: every(1, 0), timeoutSeconds: 240 },
  { id: 'refresh-threat-lists', path: '/api/cron/refresh-threat-lists', schedule: every(180, 17), timeoutSeconds: 600 },
  { id: 'verify-monitor', path: '/api/cron/verify-monitor', schedule: every(360, 30), timeoutSeconds: 600 },
  { id: 'aave-liquidations', path: '/api/cron/aave-liquidations', schedule: daily(6, 23), timeoutSeconds: 900 },
  { id: 'chase-requests', path: '/api/cron/chase-requests', schedule: daily(9, 20), timeoutSeconds: 600 },
  { id: 'receivables-notices', path: '/api/cron/receivables-notices', schedule: daily(9, 40), timeoutSeconds: 600 },
  { id: 'promo-expiry', path: '/api/cron/promo-expiry', schedule: daily(10, 0), timeoutSeconds: 300 },
];

const MINUTE = 60_000;

/** The most recent slot at or before `nowMs`, in ms since the epoch. */
export function lastSlot(schedule: ClockSchedule, nowMs: number): number {
  const period = schedule.everyMinutes * MINUTE;
  const offset = schedule.offsetMinutes * MINUTE;
  return Math.floor((nowMs - offset) / period) * period + offset;
}

/**
 * Whether a job should start now. A job the clock has never started is not due: the first tick
 * only notes the time, so switching clocks never re-sends a daily email GitHub already sent today.
 * After that a job is due once a slot has passed since its last start. A tick that was missed
 * (Render down for ten minutes) is made up once at the next tick, never once per missed slot.
 */
export function isDue(schedule: ClockSchedule, lastStartedMs: number | null, nowMs: number): boolean {
  if (lastStartedMs === null) return false;
  return lastStartedMs < lastSlot(schedule, nowMs);
}
