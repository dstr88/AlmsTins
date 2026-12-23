/**
 * The one door to the website guard for a signed-in account (POST /api/verify/website-guard). Every
 * action checks that what it names is this account's own before it does anything.
 */
import { ensureVerifyTables, issueChallenge } from '@/lib/verifyRegistry';
import { normalizeProofDomain } from '@/lib/verifyProof';
import { runWithoutDbContext } from '@/lib/dbContext';
import type { Lang } from '@/lib/i18n/locale';
import { isChangeKind, toStamp, websiteOf, type WebsiteClaim } from '../rules';
import { cancelWithWallets, confirmBySite, dropChange, openChange, sendConfirmLinks, startMoveOf, startWhenReady } from './changes';
import { checkControlTest, getControlChallenge, issueControlChallenge, nameWallet, type ControlTest, type TestPurpose } from './controlTest';
import { askSecondEmail } from './secondEmail';
import { checkAndRecord } from './siteCheck';
import { beginSetup, changeById, codesOf, lockFor, rows, setupOf, write, type WebsiteChange } from './store';

/** Websites one account can be setting up at once. */
const MAX_SETUPS = 20;

export type ActionResult = { ok: boolean; error?: string; [extra: string]: unknown };
const no = (error: string, extra: Record<string, unknown> = {}): ActionResult => ({ ok: false, error, ...extra });
const str = (v: unknown, max = 256): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const slotOf = (v: unknown): 1 | 2 => (v === 2 ? 2 : 1);

async function ownChange(tenantId: string, id: unknown): Promise<WebsiteChange | null> {
  const change = await changeById(str(id, 64));
  return change?.askedBy === tenantId ? change : null;
}

/** Starts setting up a website. One that somebody has says so; asking for it is its own action. */
async function begin(tenantId: string, rawDomain: unknown): Promise<ActionResult> {
  const domain = normalizeProofDomain(str(rawDomain, 300));
  if (!domain) return no('invalid_domain');
  const lock = await lockFor(domain);
  if (lock) return lock.tenantId === tenantId ? { ok: true, website: lock.website } : no('website_taken', { website: lock.website });
  const website = websiteOf(domain);
  const [count] = await rows('SELECT COUNT(*) AS n FROM verify_website_setups WHERE tenant_id = ? AND website <> ?', [tenantId, website]);
  if (Number(count?.n ?? 0) >= MAX_SETUPS) return no('too_many');
  await beginSetup(tenantId, website);
  // Their code for the website, unless they have one already (issueChallenge keeps it).
  if (!(await codesOf(tenantId, website)).length) await issueChallenge(tenantId, website);
  return { ok: true, website };
}

/** Which wallet is tested, and what for; null when this account may not do that here. */
async function testPlace(tenantId: string, body: any): Promise<{ website: string; changeId: string; purpose: TestPurpose; slot: 1 | 2 } | null> {
  const slot = slotOf(body.slot);
  if (!body.changeId) {
    const website = str(body.website);
    return website && await setupOf(tenantId, website) ? { website, changeId: '', purpose: 'setup', slot } : null;
  }
  const change = await changeById(str(body.changeId, 64));
  if (!change) return null;
  const place = { website: change.website, changeId: change.id, slot };
  if (body.purpose === 'cancel') {
    const lock = await lockFor(change.website);
    return change.state === 'waiting' && lock?.website === change.website && lock.tenantId === tenantId ? { ...place, purpose: 'cancel' } : null;
  }
  if (change.askedBy !== tenantId || change.state !== 'open') return null;
  if (body.purpose === 'current') return { ...place, purpose: 'current' };
  return body.purpose === 'new' && change.kind === 'wallet' ? { ...place, purpose: 'new', slot: change.slot } : null;
}

/** What a passed test is for happens here, once, right after it passed. */
async function afterPass(test: ControlTest): Promise<ActionResult> {
  const at = toStamp(Date.now());
  const wallet = [test.rail, test.address, test.print];
  if (test.purpose === 'setup') {
    const other = (await setupOf(test.tenantId, test.website))?.wallets.find((w) => w.slot !== test.slot);
    if (other?.print === test.print) return no('same_wallet');
    await write(`UPDATE verify_website_setups SET wallet_${test.slot}_rail = ?, wallet_${test.slot}_address = ?, wallet_${test.slot}_print = ?, updated_at = ?
                 WHERE tenant_id = ? AND website = ?`, [...wallet, at, test.tenantId, test.website]);
    await startMoveOf(test.tenantId, test.website);
    return { ok: true };
  }
  const change = await changeById(test.changeId);
  const lock = await lockFor(test.website);
  if (!change || !lock || lock.website !== test.website) return no('not_found');
  if (test.purpose === 'new') {
    if (lock.wallets.some((w) => w.print === test.print)) return no('same_wallet');
    await write(`UPDATE verify_website_changes SET new_wallet_rail = ?, new_wallet_address = ?, new_wallet_print = ?, updated_at = ? WHERE id = ? AND state = 'open'`,
      [...wallet, at, change.id]);
  } else if (!lock.wallets.some((w) => w.print === test.print)) {
    return no('not_control_wallet');
  } else if (test.purpose === 'cancel') {
    return { ok: true, canceled: await cancelWithWallets(test.tenantId, change) };
  }
  return { ok: true, started: await startWhenReady(change.id) };
}

/** One action. What it changed is read again by the caller (websiteGuardView). */
async function act(tenantId: string, body: any, lang: Lang): Promise<ActionResult> {
  switch (body?.action) {
    case 'begin': return begin(tenantId, body.domain);
    case 'forget': {
      // Nothing was proven with it, so leaving a setup needs nothing. An open request goes with it.
      const website = str(body.website);
      const open = (await rows(`SELECT id FROM verify_website_changes WHERE website = ? AND asked_by = ? AND kind = 'move' AND state IN ('open', 'waiting')`, [website, tenantId]))[0];
      if (open) { const change = await changeById(String(open.id)); if (change) await dropChange(tenantId, change); }
      await write(`DELETE FROM verify_control_tests WHERE tenant_id = ? AND website = ? AND purpose = 'setup'`, [tenantId, website]);
      await write('DELETE FROM verify_website_setups WHERE tenant_id = ? AND website = ?', [tenantId, website]);
      return { ok: true };
    }
    case 'check': {
      // The same reading as the dashboard's "Verify now", for every name the account has a code for.
      const website = str(body.website);
      if (!await setupOf(tenantId, website)) return no('not_found');
      let claim: WebsiteClaim | null = null;
      for (const { domain } of await codesOf(tenantId, website)) {
        claim = await checkAndRecord(tenantId, domain);
        if (claim === 'proven') return { ok: true, website };
      }
      return no(claim === null ? 'not_seen' : claim === 'taken' ? 'website_taken' : claim === 'setup' ? 'not_ready' : 'failed');
    }
    case 'change': {
      if (!isChangeKind(body.kind)) return no('invalid');
      const domain = normalizeProofDomain(str(body.website, 300));
      if (!domain) return no('invalid_domain');
      const opened = await openChange(tenantId, domain, body.kind, slotOf(body.slot));
      if (!opened.ok) return no(opened.error);
      // Their code for the website, which is one way to confirm, and how its name shows afterwards.
      if (body.kind === 'move') await issueChallenge(tenantId, (await changeById(opened.id))!.website);
      return { ok: true, changeId: opened.id };
    }
    case 'drop': {
      const change = await ownChange(tenantId, body.changeId);
      return change && await dropChange(tenantId, change) ? { ok: true } : no('not_found');
    }
    case 'wallet': {
      const place = await testPlace(tenantId, body);
      if (!place) return no('not_found');
      const named = await nameWallet({ tenantId, ...place, rail: str(body.rail, 32), address: str(body.address) });
      return named.ok ? { ok: true, testId: named.id } : no(named.error);
    }
    case 'testRead': {
      const read = await getControlChallenge(tenantId, str(body.testId, 64));
      return read.ok ? { ok: true, challenge: read.challenge } : no(read.error);
    }
    case 'testAmount': {
      const issued = await issueControlChallenge(tenantId, str(body.testId, 64), body.receiver);
      return issued.ok ? { ok: true, challenge: issued.challenge } : no(issued.error, 'retryAt' in issued ? { retryAt: issued.retryAt } : {});
    }
    case 'testCheck': {
      const { outcome, test } = await checkControlTest(tenantId, str(body.testId, 64));
      if (!test) return no('not_found');
      const after = outcome === 'proven' || outcome === 'already_proven' ? await afterPass(test) : null;
      // The test is passed either way; `after` says what it was not good for.
      return { ok: true, outcome: after && !after.ok ? after.error : outcome };
    }
    case 'email': {
      const change = body.changeId ? await ownChange(tenantId, body.changeId) : undefined;
      if (change === null) return no('not_found');
      const asked = await askSecondEmail(tenantId, { website: change?.website ?? str(body.website), change }, body.email, lang);
      return asked.ok ? { ok: true } : no(asked.error);
    }
    case 'confirmEmail': {
      const change = await ownChange(tenantId, body.changeId);
      const sent = change ? await sendConfirmLinks(change) : null;
      return !sent ? no('not_found') : sent.ok ? { ok: true } : no(sent.error);
    }
    case 'confirmSite': {
      const change = await ownChange(tenantId, body.changeId);
      const seen = change ? await confirmBySite(change) : 'not_found';
      return seen === 'confirmed' ? { ok: true } : no(seen);
    }
    default: return no('invalid');
  }
}

export async function websiteGuardAction(tenantId: string, body: unknown, lang: Lang): Promise<ActionResult> {
  await ensureVerifyTables();
  return runWithoutDbContext(() => act(tenantId, body, lang));
}
