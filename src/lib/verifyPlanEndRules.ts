/**
 * What happens to an account's Verify destinations when its plan ends or shrinks, as pure rules.
 * The server side (./verifyPlanEnd.ts) reads and writes the rows; the dashboard reads the same
 * numbers from here, so a screen cannot word a different rule from the one applied.
 *
 * The rule, decided Nov 11, 2026 and confirmed Dec 10:
 *   - the day a plan ends, nothing new registers beyond the smaller plan's limits (the cap in
 *     createDestination already does this: it counts every row, paused or not);
 *   - a 14-day notice starts, with emails on day 0, day 7 and day 13;
 *   - on day 14 the destinations over the limits are paused. The merchant picks which stay; with
 *     no pick, the earliest registered stay;
 *   - a paused destination reads like one nobody registered: it is never a warning, never deleted,
 *     and its claim and proof stay, so a new plan restores it at once with no re-proving.
 *
 * Pure and import-free (types only), so a browser component can read it.
 */
import type { VerifyPlanLimits } from './verifyPlans';

/** Days from the end of a plan to the day the destinations over the limits are paused. */
export const VERIFY_NOTICE_DAYS = 14;

/** The days of the notice an email goes out on, counted from the day it started. */
export const VERIFY_NOTICE_EMAIL_DAYS: readonly number[] = [0, 7, 13];

/** A calendar date (YYYY-MM-DD) moved by whole days, in UTC. */
export function addDaysUtc(day: string, days: number): string {
  const d = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from one calendar date to another (negative when `to` is earlier). */
export function daysBetweenUtc(from: string, to: string): number {
  const a = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** What the rules need to know about one destination. */
export interface PlanEndItem {
  id: string;
  kind: 'address' | 'qr';
  /** When it was registered: the earliest stay when the merchant picked nothing. */
  registeredAt: string;
  /** When the merchant picked it to stay, or null. */
  keepAt: string | null;
}

/** Whether these destinations fit a plan's limits: per kind, and in total. */
export function fitsLimits(items: ReadonlyArray<{ kind: 'address' | 'qr' }>, limits: VerifyPlanLimits): boolean {
  const addresses = items.filter((d) => d.kind === 'address').length;
  const qrs = items.length - addresses;
  if (limits.address !== null && addresses > limits.address) return false;
  if (limits.qr !== null && qrs > limits.qr) return false;
  if (limits.total !== null && items.length > limits.total) return false;
  return true;
}

const byThenId = (a: string, b: string, idA: string, idB: string): number =>
  a < b ? -1 : a > b ? 1 : idA < idB ? -1 : idA > idB ? 1 : 0;

/**
 * The destinations that stay when the account is over its limits: the merchant's picks first (in
 * the order picked), then the earliest registered, as many as the limits hold, per kind and in
 * total. Everything else is paused. Deterministic: the same rows always give the same answer.
 */
export function keptIds(items: readonly PlanEndItem[], limits: VerifyPlanLimits): Set<string> {
  const picked = items.filter((d) => d.keepAt).sort((a, b) => byThenId(a.keepAt!, b.keepAt!, a.id, b.id));
  const rest = items.filter((d) => !d.keepAt).sort((a, b) => byThenId(a.registeredAt, b.registeredAt, a.id, b.id));
  const kept = new Set<string>();
  let addresses = 0;
  let qrs = 0;
  for (const d of [...picked, ...rest]) {
    if (limits.total !== null && kept.size >= limits.total) break;
    const held = d.kind === 'qr' ? qrs : addresses;
    const cap = d.kind === 'qr' ? limits.qr : limits.address;
    if (cap !== null && held >= cap) continue;
    kept.add(d.id);
    if (d.kind === 'qr') qrs++;
    else addresses++;
  }
  return kept;
}

/**
 * The notice email due today, or null. `startedOn` is the day the notice started, `sent` the days
 * already sent. When more than one is due (a cron that missed its runs), only the latest goes out
 * and the earlier ones count as sent: the merchant gets the current date, not three emails at once.
 * Nothing is due once the pause day has come.
 */
export function dueNoticeEmail(startedOn: string, pauseOn: string, today: string, sent: readonly number[]): { day: number; skipped: number[] } | null {
  if (today >= pauseOn) return null;
  const elapsed = daysBetweenUtc(startedOn, today);
  const due = VERIFY_NOTICE_EMAIL_DAYS.filter((d) => d <= elapsed && !sent.includes(d));
  if (!due.length) return null;
  const day = due[due.length - 1];
  return { day, skipped: due.slice(0, -1) };
}

/** The sent days as stored (a comma list, e.g. "0,7"), read back. */
export function parseSentDays(stored: unknown): number[] {
  if (typeof stored !== 'string' || !stored.trim()) return [];
  return stored.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n >= 0);
}

/** The sent days in the shape they are stored in. */
export function formatSentDays(days: readonly number[]): string {
  return [...new Set(days)].sort((a, b) => a - b).join(',');
}
