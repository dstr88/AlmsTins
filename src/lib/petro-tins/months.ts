/**
 * Months and days as PetroTins counts them: YYYY-MM in UTC, the same as the server that copies each
 * month's bills, so the page and the server never disagree about which month it is.
 */
export function monthOf(now: Date = new Date(), offset = 0): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1)).toISOString().slice(0, 7);
}

export function previousMonth(month: string): string {
  const [year, mm] = month.split('-').map(Number);
  return new Date(Date.UTC(year, mm - 2, 1)).toISOString().slice(0, 7);
}

export function nextMonth(month: string): string {
  const [year, mm] = month.split('-').map(Number);
  return new Date(Date.UTC(year, mm, 1)).toISOString().slice(0, 7);
}

/**
 * Today where the reader is, YYYY-MM-DD, never later than the server's day. The server refuses a
 * day that has not started for it, and an entry dated in the next month would stop that month's
 * bills from being copied.
 */
export function localDay(now: Date = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const utc = now.toISOString().slice(0, 10);
  return local < utc ? local : utc;
}

/** A moment as the database writes one, in UTC: YYYY-MM-DD HH:MM:SS.mmm. Sorts beside created_at. */
export const momentOf = (now: Date = new Date()): string => now.toISOString().replace('T', ' ').slice(0, 23);

const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toString() !== 'Invalid Date';

const utcDay = (now: Date, offset = 0) => new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10);

/** The day to store for a bill being checked now: the reader's own day, or the server's. */
export function paidOnDay(sent: unknown, now: Date = new Date()): string {
  return isDay(sent) && sent <= utcDay(now) && sent >= utcDay(now, -1) ? sent : utcDay(now);
}

/** A day a one-time register line may carry: one that has started. */
export const isPastOrToday = (sent: unknown, now: Date = new Date()): sent is string => isDay(sent) && sent <= utcDay(now);
