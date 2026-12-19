/**
 * The satoshi test of a control wallet: the same test a wallet takes to be Claimed (verifyDeposit.ts),
 * kept apart from it. A control wallet is never shown in public, isn't a destination, and may control
 * several websites, so no claim is made or checked here.
 *
 * The amounts come from the same pool, history and limits as the other tests: no amount is pending
 * twice on one address, so one send passes one test.
 *
 * Someone asking for a website types its control wallet's address. Whether it IS that wallet is only
 * told after the test is passed, so nobody can try addresses to find out.
 */
import { randomUUID } from 'node:crypto';
import { verifyAddressFit } from '@/lib/verifyAddressFit';
import { VERIFY_RECEIVER_RAILS } from '@/lib/chains';
import { captureSelfSendBaseline, detectBoundSelfSend, parseSelfSendBaseline, railNeedsBaseline } from '@/lib/verifyDeposit';
import {
  allocateTestAmount, canonicalAddress, planIssue, recentPerTenant, testAmountSpec, type OwnDraw,
} from '@/lib/verifyTestAmount';
import { stampMs, toStamp, walletPrint } from '../rules';
import { rows, text, together, write } from './store';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const REUSE_MS = 7 * DAY;
const GRACE_MS = 2 * HOUR;
const RECHECK_MS = 10_000;

/**
 * What the test is for. 'setup': the wallet will control the website. 'current': it controls it now,
 * shown to ask for a change. 'new': it will control it once the change is done. 'cancel': it controls
 * it now, shown to stop a change.
 */
export type TestPurpose = 'setup' | 'current' | 'new' | 'cancel';

export interface ControlTest {
  id: string; tenantId: string; website: string; changeId: string; purpose: TestPurpose; slot: 1 | 2;
  rail: string; address: string; canonical: string; print: string;
  status: 'new' | 'pending' | 'expired' | 'passed';
  amount: string | null; unit: string | null; issuedAt: string | null; expiresAt: string | null;
  baseline: string | null; receiver: string | null; lastOutcome: string | null; lastCheckedAt: string | null; passedAt: string | null;
}

const toTest = (r: any): ControlTest => ({
  id: String(r.id), tenantId: String(r.tenant_id), website: String(r.website), changeId: String(r.change_id ?? ''),
  purpose: String(r.purpose) as TestPurpose, slot: Number(r.slot) === 2 ? 2 : 1, rail: String(r.rail), address: String(r.address),
  canonical: String(r.canonical_address), print: String(r.wallet_print), status: String(r.status) as ControlTest['status'],
  amount: text(r.expected_amount), unit: text(r.unit), issuedAt: text(r.issued_at), expiresAt: text(r.expires_at),
  baseline: text(r.baseline), receiver: text(r.receiver), lastOutcome: text(r.last_outcome), lastCheckedAt: text(r.last_checked_at),
  passedAt: text(r.passed_at),
});

export const testsOf = async (tenantId: string): Promise<ControlTest[]> =>
  (await rows('SELECT * FROM verify_control_tests WHERE tenant_id = ? ORDER BY created_at, slot', [tenantId])).map(toTest);

async function testOf(tenantId: string, id: string): Promise<ControlTest | null> {
  const [r] = await rows('SELECT * FROM verify_control_tests WHERE id = ? AND tenant_id = ?', [id, tenantId]);
  return r ? toTest(r) : null;
}

/** The wallets this account has shown for one request. */
export async function shownPrints(tenantId: string, changeId: string, purpose: TestPurpose): Promise<string[]> {
  return (await rows(
    `SELECT wallet_print FROM verify_control_tests WHERE tenant_id = ? AND change_id = ? AND purpose = ? AND status = 'passed'`,
    [tenantId, changeId, purpose])).map((r) => String(r.wallet_print));
}

export type NameWalletResult = { ok: true; id: string } | { ok: false; error: 'invalid_address' | 'wrong_network' | 'unsupported_rail' };

/**
 * Names the wallet a test is for. Another address in the same place replaces the test; the same one
 * keeps it. Issues nothing.
 */
export async function nameWallet(w: {
  tenantId: string; website: string; changeId: string; purpose: TestPurpose; slot: 1 | 2; rail: string; address: string;
}): Promise<NameWalletResult> {
  if (!testAmountSpec(w.rail)) return { ok: false, error: 'unsupported_rail' };
  const address = w.address.trim();
  const fit = verifyAddressFit(w.rail, address);
  if (!fit.ok) return { ok: false, error: fit.why === 'network' ? 'wrong_network' : 'invalid_address' };
  const canonical = canonicalAddress(w.rail, address);
  await write(
    `INSERT INTO verify_control_tests (id, tenant_id, website, change_id, purpose, slot, rail, address, canonical_address, wallet_print, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)
     ON CONFLICT (tenant_id, website, change_id, purpose, slot) DO UPDATE SET
       rail = EXCLUDED.rail, address = EXCLUDED.address, canonical_address = EXCLUDED.canonical_address, wallet_print = EXCLUDED.wallet_print,
       status = 'new', expected_amount = NULL, unit = NULL, issued_at = NULL, expires_at = NULL, baseline = NULL, receiver = NULL,
       last_outcome = NULL, last_checked_at = NULL, passed_at = NULL
     WHERE verify_control_tests.rail <> EXCLUDED.rail OR verify_control_tests.canonical_address <> EXCLUDED.canonical_address`,
    [randomUUID(), w.tenantId, w.website, w.changeId, w.purpose, w.slot, w.rail, address, canonical, walletPrint(w.website, w.rail, address), toStamp(Date.now())]);
  const [r] = await rows(
    'SELECT id FROM verify_control_tests WHERE tenant_id = ? AND website = ? AND change_id = ? AND purpose = ? AND slot = ?',
    [w.tenantId, w.website, w.changeId, w.purpose, w.slot]);
  return { ok: true, id: String(r.id) };
}

// ── The amount ────────────────────────────────────────────────────────────────

/** The same fields the dashboard's satoshi test shows (DepositChallengeView in verifyRegistry.ts). */
type View = import('@/lib/verifyRegistry').DepositChallengeView;

async function viewOf(t: ControlTest): Promise<View | null> {
  if (!t.amount || !t.issuedAt || !t.expiresAt || t.status === 'new' || t.status === 'passed') return null;
  const { challengeView } = await import('@/lib/verifyRegistry');
  return challengeView(t.rail, {
    status: t.status, expectedAmount: t.amount, unit: t.unit, issuedAt: t.issuedAt, expiresAt: t.expiresAt, receiver: t.receiver,
  }, Date.now());
}

export async function getControlChallenge(tenantId: string, id: string): Promise<{ ok: true; challenge: View | null } | { ok: false; error: 'not_found' }> {
  const test = await testOf(tenantId, id);
  return test ? { ok: true, challenge: await viewOf(test) } : { ok: false, error: 'not_found' };
}

export type IssueResult =
  | { ok: true; challenge: View }
  | { ok: false; error: 'not_found' | 'unavailable' | 'busy' | 'receiver_required' | 'invalid_receiver' | 'receiver_is_self' }
  | { ok: false; error: 'rate_limited'; retryAt: string };

const taken = (e: unknown): boolean => (e as { code?: string } | null)?.code === '23505';

/** Draws the exact amount, or gives back the one already drawn. Only on the user's "I'm ready to send". */
export async function issueControlChallenge(tenantId: string, id: string, receiverRaw: unknown): Promise<IssueResult> {
  const test = await testOf(tenantId, id);
  if (!test || test.status === 'passed') return { ok: false, error: 'not_found' };
  const now = Date.now();
  if (test.status === 'pending' && now <= stampMs(test.expiresAt)) {
    const view = await viewOf(test);
    if (view) return { ok: true, challenge: view };
  }
  let receiver: string | null = null;
  if (VERIFY_RECEIVER_RAILS.has(test.rail)) {
    const { checkReceiver } = await import('@/lib/verifyRegistry');
    const checked = checkReceiver(test.rail, test.address, receiverRaw);
    if (!checked.ok) return { ok: false, error: checked.error };
    receiver = checked.receiver;
  }

  const since = toStamp(now - REUSE_MS);
  const [history, today, held] = await Promise.all([
    rows('SELECT tenant_id, expected_amount, issued_at FROM verify_deposit_amount_log WHERE canonical_address = ? AND issued_at >= ?', [test.canonical, since]),
    rows('SELECT issued_at FROM verify_deposit_amount_log WHERE tenant_id = ? AND issued_at >= ?', [tenantId, toStamp(now - DAY)]),
    pendingAmounts(test.canonical),
  ]);
  const mine = history.filter((r) => String(r.tenant_id) === tenantId);
  // Never reused: each request gets an amount of its own, so a send passes only what it was sent for.
  const own: OwnDraw[] = mine.map((r) => ({
    amount: String(r.expected_amount), issuedAtMs: stampMs(String(r.issued_at)), expiresAtMs: 0, reusable: false,
  }));
  const plan = planIssue({ own, tenantDraws: today.map((r) => stampMs(String(r.issued_at))), held, nowMs: now });
  if (!plan.canDraw) {
    return { ok: false, error: 'rate_limited', retryAt: new Date(plan.retryAtMs ?? now + DAY).toISOString() };
  }
  const baseline = await captureSelfSendBaseline(test.rail, test.address);
  if (baseline === 'unavailable') return { ok: false, error: 'unavailable' };

  const used = own.map((d) => d.amount);
  const others = recentPerTenant(history.filter((r) => String(r.tenant_id) !== tenantId)
    .map((r) => ({ tenantId: String(r.tenant_id), amount: String(r.expected_amount), issuedAtMs: stampMs(String(r.issued_at)) })));
  const issuedAt = toStamp(now);
  const expiresAt = toStamp(now + DAY);
  const json = baseline ? JSON.stringify(baseline) : null;
  const claim = async (amount: { base: string; unit: string }): Promise<boolean> => {
    try {
      await together([
        {
          sql: `UPDATE verify_control_tests SET status = 'pending', expected_amount = ?, unit = ?, issued_at = ?, expires_at = ?,
                  baseline = ?, receiver = ?, last_outcome = NULL, last_checked_at = NULL
                WHERE id = ? AND tenant_id = ? AND status <> 'passed' AND (status <> 'pending' OR expires_at < ?)`,
          args: [amount.base, amount.unit, issuedAt, expiresAt, json, receiver, id, tenantId, issuedAt],
        },
        // expires_at in the past: the other tests never hand this amount out again (planIssue).
        {
          sql: `INSERT INTO verify_deposit_amount_log (id, tenant_id, canonical_address, expected_amount, issued_at, expires_at)
                SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM verify_control_tests WHERE id = ? AND expected_amount = ? AND status = 'pending')`,
          args: [randomUUID(), tenantId, test.canonical, amount.base, issuedAt, toStamp(now - 1000), id, amount.base],
        },
      ]);
      return true;
    } catch (e) {
      if (taken(e)) return false;
      throw e;
    }
  };
  const drawn = (await allocateTestAmount(test.rail, [...held, ...used, ...others], claim))
    ?? (await allocateTestAmount(test.rail, [...held, ...used], claim));
  if (!drawn) return { ok: false, error: 'busy' };
  // Read back: of two taps at once, one drew the amount that counts.
  const after = await testOf(tenantId, id);
  const view = after && (await viewOf(after));
  return view ? { ok: true, challenge: view } : { ok: false, error: 'unavailable' };
}

/** Every amount pending on an address, in either kind of test, whoever took it. */
async function pendingAmounts(canonical: string): Promise<Set<string>> {
  const found = await rows(
    `SELECT expected_amount FROM verify_control_tests WHERE canonical_address = ? AND status = 'pending'
     UNION SELECT expected_amount FROM verify_deposit_challenges WHERE canonical_address = ? AND status = 'pending' AND expected_amount IS NOT NULL`,
    [canonical, canonical]);
  return new Set(found.map((r) => String(r.expected_amount)));
}

// ── The check ─────────────────────────────────────────────────────────────────

const REPLAYED = new Set(['not_yet', 'unavailable', 'checking_late', 'wrong_amount', 'wrong_recipient', 'sent_to_not_from']);

/** Reads the chain for the test. The outcomes are the satoshi test's own (MicroDepositOutcome). */
export async function checkControlTest(tenantId: string, id: string): Promise<{ outcome: string; test: ControlTest | null }> {
  const test = await testOf(tenantId, id);
  if (!test) return { outcome: 'not_found', test: null };
  if (test.status === 'passed') return { outcome: 'already_proven', test };
  if (test.status === 'expired') return { outcome: 'expired', test };
  const baseline = parseSelfSendBaseline(test.baseline);
  const bound = test.status === 'pending' && test.amount && test.issuedAt && test.expiresAt
    && (!railNeedsBaseline(test.rail) || baseline) && (!VERIFY_RECEIVER_RAILS.has(test.rail) || test.receiver);
  if (!bound) return { outcome: 'no_challenge', test };
  const now = Date.now();
  const expires = stampMs(test.expiresAt);
  const record = (outcome: string, status: 'pending' | 'expired' = 'pending') =>
    write(`UPDATE verify_control_tests SET status = ?, last_outcome = ?, last_checked_at = ? WHERE id = ? AND status = 'pending'`,
      [status, outcome, toStamp(now), id]);
  if (now > expires + GRACE_MS) { await record('expired', 'expired'); return { outcome: 'expired', test }; }
  if (test.lastOutcome && REPLAYED.has(test.lastOutcome) && now - stampMs(test.lastCheckedAt) < RECHECK_MS) {
    return { outcome: test.lastOutcome, test };
  }
  const found = await detectBoundSelfSend({
    rail: test.rail, address: test.address, expected: BigInt(test.amount!), baseline, receiver: test.receiver,
    issuedAt: Math.floor(stampMs(test.issuedAt) / 1000), expiresAt: Math.floor(expires / 1000),
  }, Math.floor(now / 1000));
  if (!found.found) {
    const outcome = now > expires && found.reason !== 'unavailable' ? 'checking_late' : found.reason;
    await record(outcome);
    return { outcome, test };
  }
  // The amount is part of the condition: the test may have been replaced while the chain was read.
  const passed = await write(
    `UPDATE verify_control_tests SET status = 'passed', passed_at = ?, last_outcome = 'proven', last_checked_at = ?
     WHERE id = ? AND status = 'pending' AND expected_amount = ?`, [toStamp(now), toStamp(now), id, test.amount]);
  return passed ? { outcome: 'proven', test: { ...test, status: 'passed', passedAt: toStamp(now) } } : { outcome: 'no_challenge', test };
}
