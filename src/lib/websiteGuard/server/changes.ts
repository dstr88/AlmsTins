/**
 * Moving a website, letting it go, and changing what controls it. Every one of them is a request
 * that collects what it needs ('open'), waits MOVE_DAYS while both addresses are warned ('waiting'),
 * and then happens whole, in one transaction, or not at all.
 *
 * Nobody at Almstins decides anything here, and neither account is told who the other one is.
 */
import { randomUUID } from 'node:crypto';
import {
  leavesOwner, missingSteps, MOVE_DAYS, OPEN_DAYS, plusDays, stampMs, toStamp, waitStep, walletsShown, type ChangeKind, type ChangeStep,
} from '../rules';
import { shownPrints } from './controlTest';
import { noticeStatement, sendNotices, toBoth } from './notices';
import { releaseStatements, releaseWallets } from './release';
import { checkAndRecord, codeOnSite } from './siteCheck';
import {
  beginSetup, changeById, codesOf, lockFor, mainEmail, rows, setupOf, setupReady, toChange, together, waitingOn, websiteLock, write,
  type Statement, type WebsiteChange, type WebsiteLock,
} from './store';

const now = (): string => toStamp(Date.now());

/** The website's lock, when it is still the one this request was made about. */
async function lockOf(change: WebsiteChange): Promise<WebsiteLock | null> {
  const lock = await lockFor(change.website);
  if (!lock || lock.website !== change.website) return null;
  return (change.kind === 'move') === (lock.tenantId !== change.askedBy) ? lock : null;
}

export interface ChangeFacts { lock: WebsiteLock; shown: string[]; missing: ChangeStep[] }

/** What a request has and what it still needs. Null when the website is no longer the one it is about. */
export async function factsOf(change: WebsiteChange): Promise<ChangeFacts | null> {
  const lock = await lockOf(change);
  if (!lock) return null;
  const [shown, setup, main] = await Promise.all([
    shownPrints(change.askedBy, change.id, 'current'),
    change.kind === 'move' ? setupOf(change.askedBy, change.website) : null,
    change.kind === 'move' ? mainEmail(change.askedBy) : null,
  ]);
  const needed = lock.wallets.map((w) => w.print);
  return {
    lock, shown: needed.filter((p) => shown.includes(p)),
    missing: missingSteps({
      kind: change.kind, walletsShown: walletsShown(needed, shown), confirmed: change.confirmedBy !== null,
      newValueReady: change.kind === 'email' ? change.newEmail?.state === 'accepted' : change.newWallet !== null,
      setupReady: setupReady(setup, main?.email ?? null),
    }),
  };
}

export type StartError = 'not_found' | 'own_website' | 'invalid' | 'retry';
export type StartResult = { ok: true; id: string } | { ok: false; error: StartError };

/** Opens a request, or returns the one this account already has open on the website. */
export async function openChange(tenantId: string, domain: string, kind: ChangeKind, slot: 1 | 2 = 1): Promise<StartResult> {
  const lock = await lockFor(domain);
  if (!lock) return { ok: false, error: 'not_found' };
  const mine = lock.tenantId === tenantId;
  if (kind === 'move' ? mine : !mine) return { ok: false, error: kind === 'move' ? 'own_website' : 'not_found' };
  // A second wallet needs a first one, which every website has; a wallet is replaced in its own place.
  if (kind === 'wallet' && slot === 2 && !lock.wallets.length) return { ok: false, error: 'invalid' };
  const at = now();
  if (kind === 'move') await beginSetup(tenantId, lock.website);
  // A different request replaces the unfinished one; asking for the same thing again keeps it.
  await write(`UPDATE verify_website_changes SET state = 'canceled', updated_at = ?
               WHERE website = ? AND asked_by = ? AND state = 'open' AND (kind <> ? OR COALESCE(slot, 1) <> ? OR created_at < ?)`,
    [at, lock.website, tenantId, kind, slot, plusDays(at, -OPEN_DAYS)]);
  await write(`INSERT INTO verify_website_changes (id, website, kind, asked_by, state, slot, created_at, updated_at)
               VALUES (?, ?, ?, ?, 'open', ?, ?, ?) ON CONFLICT DO NOTHING`, [randomUUID(), lock.website, kind, tenantId, slot, at, at]);
  const [r] = await rows(`SELECT * FROM verify_website_changes WHERE website = ? AND asked_by = ? AND state = 'open'`, [lock.website, tenantId]);
  return r ? { ok: true, id: String(r.id) } : { ok: false, error: 'retry' };
}

/**
 * Starts the wait once nothing is missing. The website's owner, its wallets and its second address
 * are part of the condition: if any of them changed since they were shown, nothing starts.
 */
export async function startWhenReady(changeId: string): Promise<'started' | 'missing' | 'other_waiting' | 'gone'> {
  const change = await changeById(changeId);
  if (!change || change.state !== 'open') return 'gone';
  const facts = await factsOf(change);
  if (!facts) return 'gone';
  if (facts.missing.length) return 'missing';
  if (await waitingOn(change.website)) return 'other_waiting';
  const { lock } = facts;
  const at = now();
  // With its account deleted the website has no address left to warn, so the wait starts at once.
  const endsAt = lock.tenantId ? null : plusDays(at, MOVE_DAYS);
  const started: Statement = {
    sql: `EXISTS (SELECT 1 FROM verify_website_changes c WHERE c.id = ? AND c.state = 'waiting' AND c.started_at = ?)`, args: [change.id, at],
  };
  try {
    const [, moved] = await together([
      websiteLock(change.website),
      {
        sql: `UPDATE verify_website_changes SET state = 'waiting', started_at = ?, ends_at = ?, updated_at = ?
              WHERE id = ? AND state = 'open' AND EXISTS (SELECT 1 FROM verify_websites w WHERE w.website = ? AND w.tenant_id IS NOT DISTINCT FROM ?
                AND w.wallet_1_print = ? AND w.wallet_2_print IS NOT DISTINCT FROM ?)`,
        args: [at, endsAt, at, change.id, change.website, lock.tenantId, lock.wallets[0]!.print, lock.wallets.find((w) => w.slot === 2)?.print ?? null],
      },
      ...toBoth(lock, { kind: 'started', about: change.kind, changeId: change.id }, started),
    ]);
    if (!moved) return 'gone';
  } catch (e) {
    if ((e as { code?: string })?.code === '23505') return 'other_waiting';
    throw e;
  }
  await sendNotices(change.website);
  return 'started';
}

/** The account's own side of a move (its control wallet, its second address) was just settled. */
export async function startMoveOf(tenantId: string, website: string): Promise<void> {
  const [r] = await rows(`SELECT id FROM verify_website_changes WHERE website = ? AND asked_by = ? AND kind = 'move' AND state = 'open'`, [website, tenantId]);
  if (r) await startWhenReady(String(r.id));
}

// ── Confirming a move or a release ────────────────────────────────────────────

const CONFIRM_GAP_MS = 10 * 60_000;
const CONFIRM_PER_DAY = 3;

/**
 * Emails the confirmation link to both of the website's addresses. Only once its control wallets
 * were shown: nobody can have these emails sent by typing a website's name.
 */
export async function sendConfirmLinks(change: WebsiteChange): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'wallets_first' | 'wait' | 'no_email' }> {
  const facts = change.state === 'open' && leavesOwner(change.kind) ? await factsOf(change) : null;
  if (!facts) return { ok: false, error: 'not_found' };
  if (!facts.lock.tenantId) return { ok: false, error: 'no_email' };
  if (facts.missing.includes('wallets')) return { ok: false, error: 'wallets_first' };
  if (change.confirmedBy) return { ok: true };
  const at = Date.now();
  const [sent] = await rows(`SELECT COUNT(*) AS n FROM verify_website_notices WHERE change_id = ? AND kind = 'confirm' AND recipient = 'main' AND created_at >= ?`,
    [change.id, toStamp(at - 86_400_000)]);
  if (Number(sent?.n ?? 0) >= CONFIRM_PER_DAY) return { ok: false, error: 'wait' };
  const mine = await write(`UPDATE verify_website_changes SET confirm_sent_at = ?, updated_at = ? WHERE id = ? AND state = 'open' AND confirmed_by IS NULL
                              AND (confirm_sent_at IS NULL OR confirm_sent_at < ?)`, [toStamp(at), toStamp(at), change.id, toStamp(at - CONFIRM_GAP_MS)]);
  if (!mine) return { ok: false, error: 'wait' };
  await together(toBoth(facts.lock, { kind: 'confirm', about: change.kind, changeId: change.id }));
  await sendNotices(change.website);
  return { ok: true };
}

const confirmed = (id: string, by: 'email' | 'website'): Promise<number> =>
  write(`UPDATE verify_website_changes SET confirmed_by = ?, confirm_links = NULL, updated_at = ? WHERE id = ? AND state = 'open' AND confirmed_by IS NULL`, [by, now(), id]);

/** The Confirm button on the page behind an emailed link. */
export async function confirmByEmail(change: WebsiteChange): Promise<boolean> {
  const facts = change.state === 'open' && leavesOwner(change.kind) ? await factsOf(change) : null;
  if (!facts || facts.missing.includes('wallets') || !await confirmed(change.id, 'email')) return false;
  await startWhenReady(change.id);
  return true;
}

/** The other way to confirm: the asking account's own code is on the website. */
export async function confirmBySite(change: WebsiteChange): Promise<'confirmed' | 'not_seen' | 'not_found'> {
  if (change.state !== 'open' || !leavesOwner(change.kind) || !await factsOf(change)) return 'not_found';
  if (!await codeOnSite(change.askedBy, change.website)) return 'not_seen';
  await confirmed(change.id, 'website');
  await startWhenReady(change.id);
  return 'confirmed';
}

// ── Stopping a request ────────────────────────────────────────────────────────

/** The account that asked takes its request back. The owner's own waiting request needs its wallet: cancelWithWallets. */
export async function dropChange(tenantId: string, change: WebsiteChange): Promise<boolean> {
  if (change.askedBy !== tenantId || (change.state !== 'open' && !(change.state === 'waiting' && change.kind === 'move'))) return false;
  return stop(change, await lockFor(change.website), false);
}

/** The owner stops a waiting request, having shown every control wallet again for this. */
export async function cancelWithWallets(tenantId: string, change: WebsiteChange): Promise<boolean> {
  const lock = await lockFor(change.website);
  if (change.state !== 'waiting' || !lock || lock.website !== change.website || lock.tenantId !== tenantId) return false;
  if (!walletsShown(lock.wallets.map((w) => w.print), await shownPrints(tenantId, change.id, 'cancel'))) return false;
  return stop(change, lock, true);
}

async function stop(change: WebsiteChange, lock: WebsiteLock | null, byOwner: boolean): Promise<boolean> {
  const at = now();
  const stopped: Statement = {
    sql: `EXISTS (SELECT 1 FROM verify_website_changes c WHERE c.id = ? AND c.state = 'canceled' AND c.updated_at = ?)`, args: [change.id, at],
  };
  const told = change.state === 'waiting' && lock ? [
    ...toBoth(lock, { kind: 'canceled', about: change.kind, changeId: change.id }, stopped),
    ...(byOwner && change.kind === 'move'
      ? [noticeStatement({ website: change.website, tenantId: change.askedBy, recipient: 'asker' }, { kind: 'canceled', about: 'move', changeId: change.id }, stopped)] : []),
  ] : [];
  const [, done] = await together([
    websiteLock(change.website),
    { sql: `UPDATE verify_website_changes SET state = 'canceled', updated_at = ? WHERE id = ? AND state = ?`, args: [at, change.id, change.state] },
    // A warning that never went out would now tell about something that isn't happening.
    { sql: `DELETE FROM verify_website_notices WHERE change_id = ? AND sent_at IS NULL AND ${stopped.sql}`, args: [change.id, ...stopped.args] },
    ...told,
  ]);
  if (!done) return false;
  await sendNotices(change.website);
  return true;
}

// ── The end of the wait ───────────────────────────────────────────────────────

/** Carries out a request whose wait is over. False when it was stopped, or the website changed, in between. */
async function finish(change: WebsiteChange): Promise<boolean> {
  const lock = await lockOf(change);
  const setup = change.kind === 'move' ? await setupOf(change.askedBy, change.website) : null;
  const ready = lock && (change.kind !== 'move' || setupReady(setup, (await mainEmail(change.askedBy))?.email ?? null));
  if (!ready) {
    // The asking account's own side is not settled any more. It gets a week to settle it.
    if (!lock || stampMs(change.endsAt) + OPEN_DAYS * 86_400_000 < Date.now()) await stop(change, lock, true);
    return false;
  }
  const at = now();
  const done: Statement = {
    sql: `EXISTS (SELECT 1 FROM verify_website_changes c WHERE c.id = ? AND c.state = 'done' AND c.updated_at = ?)`, args: [change.id, at],
  };
  const gone = leavesOwner(change.kind);
  const told = { kind: 'done', about: change.kind, changeId: change.id } as const;
  const { website } = change;
  const apply: Statement[] = change.kind === 'move' ? [
    {
      sql: `UPDATE verify_websites SET tenant_id = s.tenant_id, wallet_1_rail = s.wallet_1_rail, wallet_1_address = s.wallet_1_address, wallet_1_print = s.wallet_1_print,
              wallet_2_rail = s.wallet_2_rail, wallet_2_address = s.wallet_2_address, wallet_2_print = s.wallet_2_print, second_email = s.second_email,
              second_email_lang = s.second_email_lang, second_email_stop = s.second_email_stop, proven_at = ?, tried_told_at = NULL, updated_at = ?
            FROM verify_website_setups s
            WHERE verify_websites.website = ? AND s.website = ? AND s.tenant_id = ? AND ${done.sql}`,
      args: [at, at, website, website, change.askedBy, ...done.args],
    },
    { sql: `DELETE FROM verify_website_setups WHERE tenant_id = ? AND website = ? AND ${done.sql}`, args: [change.askedBy, website, ...done.args] },
    noticeStatement({ website, tenantId: change.askedBy, recipient: 'asker' }, { ...told, kind: 'moved_here' }, done),
  ] : change.kind === 'release' ? [
    { sql: `DELETE FROM verify_websites WHERE website = ? AND ${done.sql}`, args: [website, ...done.args] },
  ] : change.kind === 'wallet' && change.newWallet ? [{
    sql: `UPDATE verify_websites SET wallet_${change.slot}_rail = ?, wallet_${change.slot}_address = ?, wallet_${change.slot}_print = ?, updated_at = ? WHERE website = ? AND ${done.sql}`,
    args: [change.newWallet.rail, change.newWallet.address, change.newWallet.print, at, website, ...done.args],
  }] : change.newEmail ? [
    {
      sql: `UPDATE verify_websites SET second_email = ?, second_email_lang = ?, second_email_stop = ?, updated_at = ? WHERE website = ? AND ${done.sql}`,
      args: [change.newEmail.email, change.newEmail.lang, change.newEmail.stop, at, website, ...done.args],
    },
    noticeStatement({ website, tenantId: change.askedBy, recipient: 'second', second: change.newEmail }, told, done),
  ] : [];

  const [, , finished] = await together([
    websiteLock(website),
    // A website that changed hands another way in the meantime is not this request's any more.
    {
      sql: `UPDATE verify_website_changes SET state = 'canceled', updated_at = ? WHERE id = ? AND state = 'waiting'
              AND NOT EXISTS (SELECT 1 FROM verify_websites w WHERE w.website = ? AND w.tenant_id IS NOT DISTINCT FROM ?)`,
      args: [at, change.id, website, lock.tenantId],
    },
    { sql: `UPDATE verify_website_changes SET state = 'done', updated_at = ? WHERE id = ? AND state = 'waiting' AND ends_at <= ?`, args: [at, change.id, at] },
    // Written first: the second address is the old one's until the website row changes.
    ...toBoth(lock, told, done),
    ...(gone && lock.tenantId ? await releaseStatements(lock.tenantId, website, done, at) : []),
    ...apply,
    // Nothing else that was being asked about the website was asked of its new wallets or owner.
    { sql: `UPDATE verify_website_changes SET state = 'canceled', updated_at = ? WHERE website = ? AND state = 'open' AND ${done.sql}`, args: [at, website, ...done.args] },
  ]);
  if (!finished) return false;
  if (gone && lock.tenantId) await releaseWallets(lock.tenantId, website);
  if (change.kind === 'move') {
    // The name shows as soon as the new account's own code is on the website, which may be now.
    for (const { domain } of await codesOf(change.askedBy, website)) {
      await checkAndRecord(change.askedBy, domain)
        .catch((e) => console.error('[verify] moved website not read:', e instanceof Error ? e.name : e));
    }
  }
  return true;
}

export interface ChangeCounts { waiting: number; started: number; reminded: number; finished: number; expired: number; errors: number }

/** The hourly job's pass over the requests. Each is on its own: one that fails never stops the next. */
export async function advanceChanges(at: number): Promise<ChangeCounts> {
  const counts: ChangeCounts = { waiting: 0, started: 0, reminded: 0, finished: 0, expired: 0, errors: 0 };
  // The owner's account was deleted before any warning went out: there is nobody left to warn.
  await write(`UPDATE verify_website_changes SET ends_at = ? WHERE state = 'waiting' AND ends_at IS NULL
                 AND EXISTS (SELECT 1 FROM verify_websites w WHERE w.website = verify_website_changes.website AND w.tenant_id IS NULL)`, [plusDays(toStamp(at), MOVE_DAYS)]);
  for (const r of await rows(`SELECT * FROM verify_website_changes WHERE state = 'waiting' ORDER BY started_at`)) {
    const change = toChange(r);
    counts.waiting++;
    try {
      const step = waitStep(change, at);
      if (step === 'finish' && await finish(change)) counts.finished++;
      if (step === 'week') {
        const lock = await lockOf(change);
        const stamp = toStamp(at);
        const marked: Statement = { sql: 'EXISTS (SELECT 1 FROM verify_website_changes c WHERE c.id = ? AND c.week_told_at = ?)', args: [change.id, stamp] };
        const [done] = await together([
          { sql: `UPDATE verify_website_changes SET week_told_at = ? WHERE id = ? AND state = 'waiting' AND week_told_at IS NULL`, args: [stamp, change.id] },
          ...(lock ? toBoth(lock, { kind: 'week', about: change.kind, changeId: change.id, endsAt: change.endsAt }, marked) : []),
        ]);
        if (done) counts.reminded++;
      }
    } catch (e) {
      counts.errors++;
      console.error('[verify] a website request was not checked:', e instanceof Error ? e.name : e);
    }
  }
  // Complete, but another request was still waiting when it was: it starts now that one is over.
  for (const r of await rows(`SELECT id FROM verify_website_changes c WHERE state = 'open' AND created_at >= ?
                                AND NOT EXISTS (SELECT 1 FROM verify_website_changes w WHERE w.website = c.website AND w.state = 'waiting') ORDER BY created_at`,
    [plusDays(toStamp(at), -OPEN_DAYS)])) {
    try {
      if (await startWhenReady(String(r.id)) === 'started') counts.started++;
    } catch (e) {
      counts.errors++;
      console.error('[verify] a website request was not started:', e instanceof Error ? e.name : e);
    }
  }
  counts.expired = await write(`UPDATE verify_website_changes SET state = 'canceled', updated_at = ? WHERE state = 'open' AND created_at < ?`,
    [toStamp(at), plusDays(toStamp(at), -OPEN_DAYS)]);
  return counts;
}
