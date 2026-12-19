/**
 * Almstins Verify: one account per website. The rules, pure (no database, no network).
 *
 *   1. The first account to prove a website keeps it. To prove one, the account names a control
 *      wallet (shown with the satoshi test) and a second email address. The first address is the one
 *      the account signs in with. Neither may be at the website's own domain, and they must be two
 *      mailboxes. A second control wallet is optional; with two, every change needs both.
 *   2. A website moves only when its control wallet is shown, and either one of its two email
 *      addresses confirms or the asking account's code is on the website. It takes MOVE_DAYS, and
 *      the owner can cancel by showing the control wallet. Changing a control wallet or the second
 *      address, and adding a second wallet later, wait the same number of days.
 *   3. A listing that could not be read again stops counting after MAX_STALE_MS (verifyAnchor.ts).
 *
 * There are no exceptions and nobody reviews a case. Approved platforms follow the same rules.
 * Storage and emails: ./server/. Tables: ./ddl.ts.
 */
import { createHash } from 'node:crypto';
import { getDomain } from 'tldts';
import { canonicalAddress } from '@/lib/verifyTestAmount';

const DAY = 86_400_000;
/** A move, and every change to what controls a website, waits this long. */
export const MOVE_DAYS = 14;
/** The reminder goes out this many days into the wait. */
export const WEEK_DAYS = 7;
/** A request that isn't finished (a test, a link) is dropped after this. */
export const OPEN_DAYS = 7;
/** An emailed link nobody opened stops working after this. */
export const LINK_DAYS = 7;

/** 'YYYY-MM-DD HH:MM:SS' UTC, the format of every date on these rows. */
export const toStamp = (ms: number): string => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
/** A stored stamp back to epoch ms; NaN when missing. */
export const stampMs = (s: string | null | undefined): number => (s ? Date.parse(`${s.replace(' ', 'T')}Z`) : NaN);
/** A stored stamp as ISO 8601, for the screens. */
export const stampIso = (s: string): string => `${s.replace(' ', 'T')}Z`;
export const plusDays = (stamp: string, days: number): string => toStamp(stampMs(stamp) + days * DAY);

// ── Which names are one website ───────────────────────────────────────────────

/** The website a proven name stands for: the name without one leading "www.". */
export function websiteOf(domain: string): string {
  const host = domain.trim().toLowerCase();
  const bare = host.startsWith('www.') ? host.slice(4) : host;
  return bare.includes('.') ? bare : host;
}

/** Every name that is this website itself. */
export function websiteNames(domain: string): [string, string] {
  const site = websiteOf(domain);
  return [site, `www.${site}`];
}

/**
 * The name somebody registered: shop.com for pay.shop.com. On a shared host each customer's name is
 * its own (a.myshopify.com), and the host's own name stands alone.
 */
export function registeredName(domain: string): string {
  const site = websiteOf(domain);
  return getDomain(site, { allowPrivateDomains: true }) ?? site;
}

/** False for a shared host's own name (myshopify.com): the shops under it are other people's websites. */
export const hasNamesUnder = (website: string): boolean => getDomain(website, { allowPrivateDomains: true }) !== null;

/** The website and every name above it up to the registered one, closest first. */
export function coveringNames(domain: string): string[] {
  const site = websiteOf(domain);
  const top = registeredName(site);
  const out = [site];
  let name = site;
  while (name !== top && name.endsWith(`.${top}`)) {
    name = name.slice(name.indexOf('.') + 1);
    out.push(name);
  }
  return out;
}

/** True when `domain` is `website` or a name under it that belongs to the same registered name. */
export const isCoveredBy = (domain: string, website: string): boolean => coveringNames(domain).includes(website);

// ── The control wallet ────────────────────────────────────────────────────────

/**
 * The one-way fingerprint of a control wallet for one website. It is all that is kept when the
 * account is deleted, and what a shown wallet is compared with. An EVM address is the same wallet on
 * every EVM network, whatever its letter case (canonicalAddress).
 */
export const walletPrint = (website: string, rail: string, address: string): string =>
  createHash('sha256').update(`almstins-control-wallet/v1\n${website}\n${canonicalAddress(rail, address)}`).digest('hex');

/** Every control wallet of the website has been shown. A website with none can't be moved. */
export function walletsShown(needed: readonly string[], shown: readonly string[]): boolean {
  return needed.length > 0 && needed.every((p) => shown.includes(p));
}

// ── The two email addresses ───────────────────────────────────────────────────

const EMAIL = /^[^\s@<>"',;:()[\]\\]+@([a-z0-9-]+\.)+[a-z]{2,}$/;
const GMAIL = new Set(['gmail.com', 'googlemail.com']);

/** A typed address, trimmed and lowercased; null when it isn't one. */
export function cleanEmail(raw: unknown): string | null {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}

/** The mailbox behind an address: you+shop@gmail.com and y.o.u@gmail.com are both you@gmail.com. */
export function mailbox(email: string): string {
  const at = email.lastIndexOf('@');
  const host = email.slice(at + 1).toLowerCase();
  const local = email.slice(0, at).toLowerCase().split('+')[0];
  return GMAIL.has(host) ? `${local.replaceAll('.', '')}@gmail.com` : `${local}@${host}`;
}

/** True when whoever runs the website could also run this mailbox. */
export const atWebsite = (email: string, website: string): boolean =>
  registeredName(email.slice(email.lastIndexOf('@') + 1)) === registeredName(website);

export type EmailProblem = 'invalid' | 'at_website' | 'same_mailbox';

/** What is wrong with a second address, or null when it can be asked. */
export function secondEmailProblem(raw: unknown, website: string, main: string | null): EmailProblem | null {
  const email = cleanEmail(raw);
  if (!email) return 'invalid';
  if (atWebsite(email, website)) return 'at_website';
  return main && mailbox(email) === mailbox(main) ? 'same_mailbox' : null;
}

export const mainEmailOk = (main: string | null, website: string): boolean => !!main && !atWebsite(main, website);

// ── Who owns a website ────────────────────────────────────────────────────────

/** What claiming a website came to. */
export type WebsiteClaim =
  /** It is this account's. */
  | 'proven'
  /** Another account has it, or an account that was deleted did. */
  | 'taken'
  /** Free, but the control wallet or the two email addresses are not settled yet. */
  | 'setup'
  /** It could not be told. Nothing was recorded. */
  | 'retry';

/** The outcome code the proving screens show when nothing was recorded; null when the proof stands. */
export const websiteOutcome = (claim: WebsiteClaim | undefined): 'website_taken' | 'website_setup' | 'website_unknown' | null =>
  (({ taken: 'website_taken', setup: 'website_setup', retry: 'website_unknown' } as const)[claim as 'taken' | 'setup' | 'retry'] ?? null);

export interface WebsiteLockRow { website: string; tenantId: string | null }

/** The lock that decides for a name: the closest one at or above it. */
export function closestLock<T extends WebsiteLockRow>(domain: string, locks: readonly T[]): T | null {
  for (const name of coveringNames(domain)) {
    const hit = locks.find((l) => l.website === name);
    if (hit) return hit;
  }
  return null;
}

// ── Changes ───────────────────────────────────────────────────────────────────

export type ChangeKind =
  /** Another account asks for the website. */
  | 'move'
  /** The owner lets it go, so the next account can prove it. */
  | 'release'
  /** The owner replaces a control wallet, or adds a second one. */
  | 'wallet'
  /** The owner replaces the second email address. */
  | 'email';
export const isChangeKind = (v: unknown): v is ChangeKind => v === 'move' || v === 'release' || v === 'wallet' || v === 'email';
/** The website changes hands: the wallet alone is not enough. */
export const leavesOwner = (kind: ChangeKind): boolean => kind === 'move' || kind === 'release';

export interface ChangeFacts {
  kind: ChangeKind;
  /** The website's control wallets, all shown for this request. */
  walletsShown: boolean;
  /** One of the two addresses confirmed, or the asking account's code is on the website. */
  confirmed: boolean;
  /** 'wallet': the new wallet passed its test. 'email': the new address accepted. */
  newValueReady: boolean;
  /** 'move': the asking account has named its own control wallet and two addresses. */
  setupReady: boolean;
}

export type ChangeStep = 'wallets' | 'confirm' | 'new_value' | 'setup';

/** What is still missing before the wait can start, in the order it is asked for. */
export function missingSteps(f: ChangeFacts): ChangeStep[] {
  const out: ChangeStep[] = [];
  if (f.kind === 'move' && !f.setupReady) out.push('setup');
  if (!f.walletsShown) out.push('wallets');
  if (leavesOwner(f.kind) ? !f.confirmed : !f.newValueReady) out.push(leavesOwner(f.kind) ? 'confirm' : 'new_value');
  return out;
}

export type WaitStep = 'none' | 'week' | 'finish';

/** What the hourly job does with a waiting change. `endsAt` is null until the first warning was sent. */
export function waitStep(c: { endsAt: string | null; weekTold: boolean }, now: number): WaitStep {
  const ends = stampMs(c.endsAt);
  if (Number.isNaN(ends)) return 'none';
  if (now >= ends) return 'finish';
  return !c.weekTold && now >= ends - (MOVE_DAYS - WEEK_DAYS) * DAY ? 'week' : 'none';
}
