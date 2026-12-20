/**
 * How old a website's name is, for the site checker (GET /api/dapp-check). Pure: no network, no
 * Node APIs, safe in the browser. The lookup itself is ./server/registration.ts.
 *
 * The date is when the name was registered, read from the public registry for its ending. Many
 * investment-scam sites are only months old, so a site under NEW_SITE_MONTHS is never green.
 * An older date clears nothing: names are sold and reused (joincoinz.com dates from 2015).
 * A date we can't read changes nothing about the answer.
 */

import { formatDate } from '@/lib/format';
import { isLang } from '@/lib/i18n/locale';

/** A site registered less than this many calendar months ago is new. */
export const NEW_SITE_MONTHS = 6;

export type SiteAge =
  /** `domain` is the registered name the date is for: shop.com for pay.shop.com. */
  | { status: 'known'; domain: string; registered: string; isNew: boolean }
  | { status: 'unknown' };

export const AGE_UNKNOWN: SiteAge = { status: 'unknown' };

/** The same day `months` later in UTC; a day the month lacks becomes its last (Aug 31 + 6 = Feb 28). */
function plusMonths(ms: number, months: number): number {
  const d = new Date(ms);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime();
}

export function isNewSite(registeredMs: number, now: number = Date.now()): boolean {
  return now < plusMonths(registeredMs, NEW_SITE_MONTHS);
}

/** The age for a registry's date. A missing, unreadable or future date is unknown, never a guess. */
export function siteAgeFrom(domain: string, registered: string | null | undefined, now: number = Date.now()): SiteAge {
  const ms = registered ? Date.parse(registered) : NaN;
  // One day of slack: a registry's clock can run ahead of ours.
  if (!domain || !Number.isFinite(ms) || ms > now + 86_400_000) return AGE_UNKNOWN;
  return { status: 'known', domain, registered: new Date(ms).toISOString().slice(0, 10), isNew: isNewSite(ms, now) };
}

/** The age inside a /api/dapp-check reply; anything else reads as unknown. */
export function readSiteAge(value: unknown): SiteAge {
  const a = value as Partial<Extract<SiteAge, { status: 'known' }>> | null | undefined;
  return a?.status === 'known' && typeof a.domain === 'string' && typeof a.registered === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.registered)
    ? { status: 'known', domain: a.domain, registered: a.registered, isNew: a.isNew === true }
    : AGE_UNKNOWN;
}

/** "3 months ago" in the reader's language: days under a month, months under two years, then years. */
export function registeredAgo(registered: string, lang: string, now: number = Date.now()): string {
  const from = Date.parse(`${registered}T00:00:00Z`);
  const days = Math.max(0, Math.floor((now - from) / 86_400_000));
  let months = 0;
  while (plusMonths(from, months + 1) <= now) months += 1;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'always' });
  if (days === 0) return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(0, 'day');
  if (months === 0) return rtf.format(-days, 'day');
  if (months < 24) return rtf.format(-months, 'month');
  return rtf.format(-Math.floor(months / 12), 'year');
}

/** "September 22, 2026", on the registry's UTC day. */
export function registeredOn(registered: string, lang: string): string {
  return formatDate(`${registered}T00:00:00Z`, isLang(lang) ? lang : 'en', { style: 'long', timeZone: 'UTC' });
}
