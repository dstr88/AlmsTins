/**
 * The website guard's database side (rules: ../rules.ts). Every call reads across accounts, so it
 * runs on the owner connection (runWithoutDbContext), never in a tenant's request context, and what
 * it returns stays on the server: no caller may show one account who another one is.
 *
 * verifyRegistry.ts claims a website before it records any proof, so nothing here imports it at load
 * time, and its ensureVerifyTables creates these tables.
 */
import { db } from '@/lib/db';
import { runWithoutDbContext } from '@/lib/dbContext';
import { isLang, type Lang } from '@/lib/i18n/locale';
import { staleCutoffUtc } from '@/lib/verifyAnchor';
import {
  closestLock, coveringNames, hasNamesUnder, mainEmailOk, registeredName, toStamp, websiteNames, websiteOf, type ChangeKind, type WebsiteClaim,
} from '../rules';

/** Advisory lock class for a website ("VRFW"); the Verify caps use 0x56524659. */
export const WEBSITE_LOCK_CLASS = 0x56524657;
/** One at a time for every name under a registered name, so a name and the one above it can't race. */
export const websiteLock = (domain: string) => ({
  sql: `SELECT pg_advisory_xact_lock(${WEBSITE_LOCK_CLASS}, hashtext(?))`,
  args: [registeredName(domain)],
});

export const marks = (xs: readonly unknown[]): string => xs.map(() => '?').join(', ');
export const text = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));
export const langOf = (v: unknown): Lang => (typeof v === 'string' && isLang(v) ? v : 'en');

export interface ControlWallet { slot: 1 | 2; rail: string | null; address: string | null; print: string }

/** A proven website and what controls it. `tenantId` is null once its account was deleted. */
export interface WebsiteLock {
  website: string;
  tenantId: string | null;
  wallets: ControlWallet[];
  second: { email: string; lang: Lang; stop: string } | null;
  provenAt: string;
}

/** What an account has named so far for a website it hasn't proven. */
export interface WebsiteSetup {
  tenantId: string;
  website: string;
  wallets: ControlWallet[];
  second: { email: string; lang: Lang; state: 'asked' | 'accepted' | 'declined'; askedAt: string | null } | null;
}

export interface WebsiteChange {
  id: string;
  website: string;
  kind: ChangeKind;
  askedBy: string;
  state: 'open' | 'waiting' | 'done' | 'canceled';
  slot: 1 | 2;
  newWallet: { rail: string; address: string; print: string } | null;
  newEmail: { email: string; lang: Lang; state: 'asked' | 'accepted' | 'declined'; stop: string } | null;
  confirmLinks: string[];
  confirmSentAt: string | null;
  confirmedBy: 'email' | 'website' | null;
  startedAt: string | null;
  endsAt: string | null;
  weekTold: boolean;
  createdAt: string;
}

const slotOf = (v: unknown): 1 | 2 => (Number(v) === 2 ? 2 : 1);
const stateOf = (v: unknown) => (v === 'accepted' || v === 'declined' ? v : 'asked');

function walletsOf(r: any): ControlWallet[] {
  return ([1, 2] as const).filter((n) => text(r[`wallet_${n}_print`])).map((n) => ({
    slot: n, rail: text(r[`wallet_${n}_rail`]), address: text(r[`wallet_${n}_address`]), print: String(r[`wallet_${n}_print`]),
  }));
}

export const toLock = (r: any): WebsiteLock => ({
  website: String(r.website), tenantId: text(r.tenant_id), wallets: walletsOf(r), provenAt: String(r.proven_at),
  second: text(r.second_email) ? { email: String(r.second_email), lang: langOf(r.second_email_lang), stop: String(r.second_email_stop ?? '') } : null,
});

export const toSetup = (r: any): WebsiteSetup => ({
  tenantId: String(r.tenant_id), website: String(r.website), wallets: walletsOf(r),
  second: text(r.second_email)
    ? { email: String(r.second_email), lang: langOf(r.second_email_lang), state: stateOf(r.second_email_state), askedAt: text(r.second_email_asked_at) } : null,
});

export const toChange = (r: any): WebsiteChange => ({
  id: String(r.id), website: String(r.website), kind: String(r.kind) as ChangeKind, askedBy: String(r.asked_by),
  state: String(r.state) as WebsiteChange['state'], slot: slotOf(r.slot),
  newWallet: text(r.new_wallet_print)
    ? { rail: String(r.new_wallet_rail), address: String(r.new_wallet_address), print: String(r.new_wallet_print) } : null,
  newEmail: text(r.new_email)
    ? { email: String(r.new_email), lang: langOf(r.new_email_lang), state: stateOf(r.new_email_state), stop: String(r.new_email_stop ?? '') } : null,
  confirmLinks: String(r.confirm_links ?? '').split(' ').filter(Boolean), confirmSentAt: text(r.confirm_sent_at),
  confirmedBy: r.confirmed_by === 'email' || r.confirmed_by === 'website' ? r.confirmed_by : null,
  startedAt: text(r.started_at), endsAt: text(r.ends_at), weekTold: !!text(r.week_told_at), createdAt: String(r.created_at),
});

/** One query on the owner connection. */
export const rows = (sql: string, args: (string | number | null)[] = []): Promise<any[]> =>
  runWithoutDbContext(async () => (await db.execute({ sql, args })).rows as any[]);
export const write = (sql: string, args: (string | number | null)[] = []): Promise<number> =>
  runWithoutDbContext(async () => (await db.execute({ sql, args })).rowsAffected ?? 0);
export type Statement = { sql: string; args: (string | number | null)[] };
/** One transaction on the owner connection; the rows each statement changed. */
export const together = (statements: Statement[]): Promise<number[]> =>
  runWithoutDbContext(async () => (await db.batch(statements, 'write')).map((r) => r.rowsAffected ?? 0));

/** The lock that covers a name, or null when nobody has proven the website or one above it. */
export async function lockFor(domain: string): Promise<WebsiteLock | null> {
  const names = coveringNames(domain);
  return closestLock(domain, (await rows(`SELECT * FROM verify_websites WHERE website IN (${marks(names)})`, names)).map(toLock));
}
export const locksOf = async (tenantId: string): Promise<WebsiteLock[]> =>
  (await rows('SELECT * FROM verify_websites WHERE tenant_id = ? ORDER BY website', [tenantId])).map(toLock);
export const setupsOf = async (tenantId: string): Promise<WebsiteSetup[]> =>
  (await rows('SELECT * FROM verify_website_setups WHERE tenant_id = ? ORDER BY created_at, website', [tenantId])).map(toSetup);
export async function setupOf(tenantId: string, website: string): Promise<WebsiteSetup | null> {
  const [r] = await rows('SELECT * FROM verify_website_setups WHERE tenant_id = ? AND website = ?', [tenantId, website]);
  return r ? toSetup(r) : null;
}
export async function changeById(id: string): Promise<WebsiteChange | null> {
  const [r] = await rows('SELECT * FROM verify_website_changes WHERE id = ?', [id]);
  return r ? toChange(r) : null;
}
/** The request in its 14 days, whoever asked. One website has at most one. */
export async function waitingOn(website: string): Promise<WebsiteChange | null> {
  const [r] = await rows(`SELECT * FROM verify_website_changes WHERE website = ? AND state = 'waiting'`, [website]);
  return r ? toChange(r) : null;
}

/**
 * The address the account signs in with: the first of a website's two addresses. Not the alert
 * address (verifyAlertRecipient.ts), which anyone in the account can change at once.
 */
export async function mainEmail(tenantId: string): Promise<{ email: string; lang: Lang; userId: string } | null> {
  const [r] = await rows(
    `SELECT au.id, au.email, au.lang FROM tenant_memberships tm JOIN auth_users au ON au.id = tm.user_id
     WHERE tm.tenant_id = ? ORDER BY (tm.role = 'owner') DESC, tm.created_at ASC LIMIT 1`, [tenantId]);
  return r && text(r.email) ? { email: String(r.email).trim().toLowerCase(), lang: langOf(r.lang), userId: String(r.id) } : null;
}

/** A first control wallet, a second address that accepted, and a sign-in address away from the website. */
export const setupReady = (setup: WebsiteSetup | null, main: string | null): boolean =>
  !!setup && setup.wallets.some((w) => w.slot === 1) && setup.second?.state === 'accepted' && mainEmailOk(main, setup.website);

/**
 * Claims the website for this account when it may, and marks the proof row. Anything but 'proven'
 * means the caller must record nothing. Never throws: what could not be told is 'retry'.
 */
export async function claimWebsite(tenantId: string, domain: string, now: string): Promise<{ claim: WebsiteClaim; lock: WebsiteLock | null }> {
  try {
    const site = websiteOf(domain);
    const names = coveringNames(domain);
    let lock = await lockFor(domain);
    if (!lock) {
      const [setup, main] = await Promise.all([setupOf(tenantId, site), mainEmail(tenantId)]);
      if (await provenEarlierByOther(tenantId, names)) return { claim: 'taken', lock: null };
      if (!setupReady(setup, main?.email ?? null)) return { claim: 'setup', lock: null };
      await together([
        websiteLock(domain),
        {
          sql: `INSERT INTO verify_websites (website, tenant_id, wallet_1_rail, wallet_1_address, wallet_1_print, wallet_2_rail,
                  wallet_2_address, wallet_2_print, second_email, second_email_lang, second_email_stop, proven_at, updated_at)
                SELECT website, tenant_id, wallet_1_rail, wallet_1_address, wallet_1_print, wallet_2_rail,
                  wallet_2_address, wallet_2_print, second_email, second_email_lang, second_email_stop, ?, ?
                FROM verify_website_setups s
                WHERE s.tenant_id = ? AND s.website = ? AND s.wallet_1_print IS NOT NULL AND s.second_email_state = 'accepted'
                  AND NOT EXISTS (SELECT 1 FROM verify_websites w WHERE w.website IN (${marks(names)}))`,
          args: [now, now, tenantId, site, ...names],
        },
        // The names under it that this account proved first are covered by it from here on.
        ...(hasNamesUnder(site) ? [{
          sql: `DELETE FROM verify_websites WHERE tenant_id = ? AND right(website, ?) = ?
                  AND EXISTS (SELECT 1 FROM verify_websites w WHERE w.website = ? AND w.tenant_id = ?)
                  AND NOT EXISTS (SELECT 1 FROM verify_website_changes c WHERE c.website = verify_websites.website AND c.state = 'waiting')`,
          args: [tenantId, site.length + 1, `.${site}`, site, tenantId],
        }] : []),
        {
          sql: `DELETE FROM verify_website_setups WHERE tenant_id = ? AND website = ?
                  AND EXISTS (SELECT 1 FROM verify_websites w WHERE w.website = ? AND w.tenant_id = ?)`,
          args: [tenantId, site, site, tenantId],
        },
      ]);
      lock = await lockFor(domain);
      if (!lock) return { claim: 'retry', lock: null };
    }
    if (lock.tenantId !== tenantId) return { claim: 'taken', lock };
    // Only while the website is still this account's: a move may have just finished.
    const marked = await together([websiteLock(domain), {
      sql: `UPDATE verify_domain_proofs SET status = 'proven', proven_at = ?, last_seen_at = ?, missing_told_at = NULL, updated_at = ?
            WHERE tenant_id = ? AND domain = ? AND EXISTS (SELECT 1 FROM verify_websites w WHERE w.website = ? AND w.tenant_id = ?)`,
      args: [now, now, now, tenantId, domain, lock.website, tenantId],
    }]);
    return { claim: marked[1] || !(await hasProofRow(tenantId, domain)) ? 'proven' : 'retry', lock };
  } catch (e) {
    console.error('[verify] website not claimed:', e instanceof Error ? e.name : e);
    return { claim: 'retry', lock: null };
  }
}

/**
 * Websites proven before accounts had to name a control wallet. They keep showing, and they stay
 * with the account that proved them first while its code is still there; the hourly job puts each one
 * on its owner's dashboard to set up (startEarlierSetups).
 */
const EARLIER = `SELECT tenant_id, domain, proven_at FROM verify_domain_proofs
    WHERE status = 'proven' AND proven_at IS NOT NULL AND (last_seen_at IS NULL OR last_seen_at >= ?)
  UNION ALL SELECT tenant_id, domain, proven_at FROM verified_entities WHERE proof_status = 'proven' AND proven_at IS NOT NULL`;
const ensureEntities = async (): Promise<void> => (await import('@/lib/verifyEntities')).ensureEntityTables();

/** Another account proved one of these websites before this one did, and nobody has it yet by the rule above. */
async function provenEarlierByOther(tenantId: string, names: readonly string[]): Promise<boolean> {
  await ensureEntities();
  const all = names.flatMap((n) => websiteNames(n));
  const [other] = await rows(
    `WITH e AS (${EARLIER}) SELECT 1 FROM e WHERE e.domain IN (${marks(all)}) AND e.tenant_id <> ?
       AND e.proven_at < COALESCE((SELECT MIN(m.proven_at) FROM e m WHERE m.tenant_id = ? AND m.domain IN (${marks(all)})), '9') LIMIT 1`,
    [staleCutoffUtc(), ...all, tenantId, tenantId, ...all]);
  return !!other;
}

/** Puts those websites on their owners' dashboards. Returns how many were added. */
export async function startEarlierSetups(): Promise<number> {
  await ensureEntities();
  const found = await rows(
    `WITH e AS (${EARLIER}) SELECT DISTINCT e.tenant_id, e.domain FROM e
     WHERE NOT EXISTS (SELECT 1 FROM verify_websites w WHERE e.domain = w.website OR right(e.domain, length(w.website) + 1) = '.' || w.website)
       AND NOT EXISTS (SELECT 1 FROM verify_website_setups s WHERE s.tenant_id = e.tenant_id AND e.domain IN (s.website, 'www.' || s.website))`,
    [staleCutoffUtc()]);
  for (const r of found) await beginSetup(String(r.tenant_id), websiteOf(String(r.domain)));
  return found.length;
}

/** An approved platform proves its website without a row here (verifyEntities.ts keeps its own). */
const hasProofRow = async (tenantId: string, domain: string): Promise<boolean> =>
  (await rows('SELECT 1 FROM verify_domain_proofs WHERE tenant_id = ? AND domain = ?', [tenantId, domain])).length > 0;

/** Starts naming a control wallet and two addresses for a website. Doing it again changes nothing. */
export async function beginSetup(tenantId: string, website: string): Promise<void> {
  const now = toStamp(Date.now());
  const fresh = await write(`INSERT INTO verify_website_setups (tenant_id, website, created_at, updated_at) VALUES (?, ?, ?, ?)
               ON CONFLICT (tenant_id, website) DO NOTHING`, [tenantId, website, now, now]);
  // A test passed for an earlier setup of the same website names no wallet in this one.
  if (fresh) await write(`DELETE FROM verify_control_tests WHERE tenant_id = ? AND website = ? AND purpose = 'setup'`, [tenantId, website]);
}

/** The account's code for the website, under either of its names. */
export async function codesOf(tenantId: string, website: string): Promise<{ domain: string; code: string }[]> {
  const names = websiteNames(website);
  return (await rows('SELECT domain, challenge_token FROM verify_domain_proofs WHERE tenant_id = ? AND domain IN (?, ?)', [tenantId, ...names]))
    .map((r) => ({ domain: String(r.domain), code: String(r.challenge_token) }));
}

/** Every amount a control-wallet test is waiting for on one address, whoever took it. */
export const pendingControlAmounts = async (canonical: string): Promise<string[]> =>
  (await rows(`SELECT expected_amount FROM verify_control_tests WHERE canonical_address = ? AND status = 'pending'`, [canonical]))
    .map((r) => String(r.expected_amount));
