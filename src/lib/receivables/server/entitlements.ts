/**
 * What a receivables account may hold open: its contracts (tier T1; plan file
 * receivables-tier-and-close.claude.md, decisions D9 to D17).
 *
 * A CONTRACT is one open record on either paper: an active financing claim
 * (receivable_claims.status = 'active', a lapsed claim included, because lapse is an aging state
 * and not a status) or a sealed project on the work paper, not yet closed. The Free plan holds one
 * contract at a time, across both papers. Standard is sold in blocks (owner decision, Dec 5, 2026):
 * each block holds twelve, ten paid for and two free, and an account may hold any number of
 * blocks, so three blocks hold thirty-six. The deployment owner's account has no limit.
 *
 * Only a release frees a slot: dischargeClaim on the loan paper, a signed close on the work paper
 * (T5). A lapse never does (D10): it frees the invoice's headroom for the client, not the slot for
 * the banker. Test records (is_test) are neither counted nor limited.
 *
 * The limit is enforced where the record is written (addClaim, sealProject), never only in a
 * screen: a refused write answers 409 plan_limit with the limit and what the account holds now,
 * and a screen only words it. Release and close are never gated, so an account that holds more
 * than its limit on the day this ships keeps every record and is refused only new ones (D15).
 *
 * The plan comes from receivables_subscriptions, a table of this product's own; no row is the
 * Free plan. free_locked_at set (D11, written by the aging cron in T2 when two of the account's
 * claims lapse within a trailing year) means Free records no new contracts until the account
 * moves to Standard. The lock is account state: this module and the desk's plan line read it,
 * and no record or public response ever carries it.
 *
 * Imports neither registry (both import this), so the project count reads the work paper's table
 * directly and answers zero while that table does not exist yet.
 */
import { db } from '@/lib/db';
import { isOwner } from '@/lib/owner';
import { ADD_SUBSCRIPTION_BLOCKS, CREATE_RECEIVABLES_SUBSCRIPTIONS } from '../schema';
import { acquireContractLease } from './contractLease';
import {
  CONTRACT_BUSY, FREE_PLAN_LOCKED, PLAN_FREE_LABEL, PLAN_LIMIT_FREE, PLAN_LIMIT_STANDARD,
  PLAN_STANDARD_LABEL, PLAN_UNLIMITED_LABEL,
} from '../copy/plan';

export type ReceivablesPlan = 'free' | 'standard';

/** What a plan allows. `null` is no limit. */
export interface ReceivablesLimits {
  /** Open contracts: active claims plus sealed, unclosed projects, over both papers. */
  contracts: number | null;
}

/** Why the free plan was locked: the two lapses, as the aging cron recorded them (T2). */
export interface LockReason {
  claimIds: string[];
  lapsedAts: string[];
}

export interface ReceivablesEntitlements {
  /** 'unlimited' is the deployment owner's account only. */
  plan: ReceivablesPlan | 'unlimited';
  /** What the plan is called on a screen. */
  label: string;
  limits: ReceivablesLimits;
  /** D11: when two lapses in a trailing year locked the free plan. Null when not locked, and
   *  always null on Standard and the owner. */
  freeLockedAt: string | null;
  freeLockedReason: LockReason | null;
}

export const FREE_LIMITS: ReceivablesLimits = { contracts: 1 };

/** A Standard block: ten contracts paid for at $95 a month, plus two free. */
export const PAID_PER_BLOCK = 10;
export const FREE_PER_BLOCK = 2;
export const CONTRACTS_PER_BLOCK = PAID_PER_BLOCK + FREE_PER_BLOCK;

/** The blocks a Standard row holds: a missing, non-numeric, zero or negative value is one block. */
export const blocksOf = (raw: unknown): number => {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 1 ? n : 1;
};

/** Standard's limit for a number of blocks: twelve a block, no ceiling on blocks. */
export const standardLimits = (blocks: number): ReceivablesLimits => ({ contracts: CONTRACTS_PER_BLOCK * blocksOf(blocks) });

const FREE: ReceivablesEntitlements = { plan: 'free', label: PLAN_FREE_LABEL, limits: FREE_LIMITS, freeLockedAt: null, freeLockedReason: null };
const standard = (blocks: number): ReceivablesEntitlements => ({ plan: 'standard', label: PLAN_STANDARD_LABEL, limits: standardLimits(blocks), freeLockedAt: null, freeLockedReason: null });
const UNLIMITED: ReceivablesEntitlements = { plan: 'unlimited', label: PLAN_UNLIMITED_LABEL, limits: { contracts: null }, freeLockedAt: null, freeLockedReason: null };

/** A subscription in one of these Stripe states is a live Standard plan. Anything else reads as Free. */
const LIVE_STATUSES = new Set(['active', 'trialing']);

// Single-flight, like the registry's ensure: the table is also in the registry's own table list
// (schema.ts RECEIVABLE_TABLE_CREATES), so whichever runs first creates it and the other is a no-op.
// The blocks column is added here; a failed add is logged, not thrown, and the read below then
// treats every Standard row as one block, which is never more than the account bought.
let ensurePromise: Promise<void> | null = null;
export function ensureSubscriptionsTable(): Promise<void> {
  if (!ensurePromise) {
    const run = db.execute({ sql: CREATE_RECEIVABLES_SUBSCRIPTIONS, args: [] })
      .then(() => db.execute({ sql: ADD_SUBSCRIPTION_BLOCKS, args: [] })
        .catch((e) => { console.error('[receivables] blocks column not applied:', e); }))
      .then(() => undefined);
    ensurePromise = run;
    run.catch(() => { if (ensurePromise === run) ensurePromise = null; });
  }
  return ensurePromise;
}

function parseLockReason(raw: unknown): LockReason | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const v = JSON.parse(raw) as { claimIds?: unknown; lapsedAts?: unknown };
    const strings = (xs: unknown): string[] => (Array.isArray(xs) ? xs.map(String) : []);
    return { claimIds: strings(v?.claimIds), lapsedAts: strings(v?.lapsedAts) };
  } catch {
    return null;
  }
}

/**
 * The plan an account is on. Owner first (no row needed); then the account's own row; no row,
 * or a Standard row whose Stripe status is not live, is Free.
 */
export async function getReceivablesEntitlements(tenantId: string): Promise<ReceivablesEntitlements> {
  if (isOwner(tenantId)) return UNLIMITED;
  await ensureSubscriptionsTable();
  let r;
  try {
    r = await db.execute({
      sql: `SELECT plan, status, blocks, free_locked_at, free_locked_reason_json
              FROM receivables_subscriptions WHERE tenant_id = ? LIMIT 1`,
      args: [tenantId],
    });
  } catch (e) {
    if (!isMissingColumn(e)) throw e;
    // The blocks column is not there yet: every Standard row reads as one block.
    r = await db.execute({
      sql: `SELECT plan, status, free_locked_at, free_locked_reason_json
              FROM receivables_subscriptions WHERE tenant_id = ? LIMIT 1`,
      args: [tenantId],
    });
  }
  const row = r.rows[0] as Record<string, unknown> | undefined;
  if (!row) return FREE;
  const live = LIVE_STATUSES.has(String(row.status ?? 'active'));
  if (String(row.plan) === 'standard' && live) return standard(blocksOf(row.blocks));
  const lockedAt = typeof row.free_locked_at === 'string' && row.free_locked_at ? row.free_locked_at : null;
  if (!lockedAt) return FREE;
  return { ...FREE, freeLockedAt: lockedAt, freeLockedReason: parseLockReason(row.free_locked_reason_json) };
}

export interface ContractUse {
  /** Active claims by this account on real (non-test) receivables, lapsed ones included. */
  claims: number;
  /** Sealed, unclosed, non-test projects of this account on the work paper. */
  projects: number;
  total: number;
}

/** Postgres undefined_table, or the test double's wording for the same: the work paper creates
 *  its tables lazily through its own registry, so an account that never opened a project may
 *  ask before they exist. That is zero projects, not a failure. A missing COLUMN is not this. */
const isMissingRelation = (e: unknown): boolean => {
  const err = e as { code?: unknown; message?: unknown } | null;
  const msg = String(err?.message ?? '');
  return err?.code === '42P01' || (/does not exist/i.test(msg) && !/column/i.test(msg));
};

/** Postgres undefined_column, or the test double's wording: the work paper's close column
 *  (closed_at) is added by its own registry's ensure, which may not have run in this process yet.
 *  Then every sealed project counts as open, as it did before the close existed. */
const isMissingColumn = (e: unknown): boolean => {
  const err = e as { code?: unknown; message?: unknown } | null;
  return err?.code === '42703' || /column .* does not exist/i.test(String(err?.message ?? ''));
};

export async function countContracts(tenantId: string): Promise<ContractUse> {
  // The registry creates its tables (this module cannot import it: it imports this). Before they
  // exist the account holds no claims, so a read that comes first (the plan page on a new
  // database) answers zero rather than failing. The pages call ensureReceivablesTables first too.
  let claims = 0;
  try {
    const claimRows = await db.execute({
      sql: `SELECT c.id AS id
              FROM receivable_claims c
              JOIN receivables r ON r.id = c.receivable_id
             WHERE c.tenant_id = ? AND c.status = 'active'
               AND (r.is_test IS NULL OR r.is_test = ?)`,
      args: [tenantId, false],
    });
    claims = claimRows.rows.length;
  } catch (e) {
    if (!isMissingRelation(e)) throw e;
  }
  let projects = 0;
  try {
    // A sealed project that has not been closed (T5). A draft (signed_at NULL) is not a contract
    // yet: nothing relies on it, and sealing is where the gate sits. A close frees the slot.
    const projectRows = await db.execute({
      sql: `SELECT id FROM cairn_projects WHERE tenant_id = ? AND signed_at IS NOT NULL AND closed_at IS NULL AND (is_test IS NULL OR is_test = ?)`,
      args: [tenantId, false],
    });
    projects = projectRows.rows.length;
  } catch (e) {
    if (isMissingColumn(e)) {
      // The close column is not there yet in this database: every sealed project is open.
      const projectRows = await db.execute({
        sql: `SELECT id FROM cairn_projects WHERE tenant_id = ? AND signed_at IS NOT NULL AND (is_test IS NULL OR is_test = ?)`,
        args: [tenantId, false],
      });
      projects = projectRows.rows.length;
    } else if (!isMissingRelation(e)) {
      throw e;
    }
  }
  return { claims, projects, total: claims + projects };
}

export type ContractGateRefusal =
  | { ok: false; error: 'plan_limit'; message: string; use: ContractUse; limit: number; plan: ReceivablesPlan }
  | { ok: false; error: 'free_plan_locked'; message: string; use: ContractUse; lockedAt: string; reason: LockReason | null };

export type ContractGate =
  | { ok: true; use: ContractUse; limit: number | null }
  | ContractGateRefusal;

const lockedMessage = (reason: LockReason | null): string => {
  const dates = reason?.lapsedAts.map((s) => s.slice(0, 10)).filter(Boolean) ?? [];
  return FREE_PLAN_LOCKED.replace('{dates}', dates.length ? ` (${dates.join(', ')})` : '');
};

/**
 * Whether this account may open one more contract now. Owner: always. Locked Free plan: no,
 * whatever it holds. Otherwise: yes while it holds fewer than its limit.
 */
export async function gateNewContract(tenantId: string): Promise<ContractGate> {
  const ent = await getReceivablesEntitlements(tenantId);
  const use = await countContracts(tenantId);
  if (ent.limits.contracts === null) return { ok: true, use, limit: null };
  if (ent.plan === 'free' && ent.freeLockedAt) {
    return { ok: false, error: 'free_plan_locked', message: lockedMessage(ent.freeLockedReason), use, lockedAt: ent.freeLockedAt, reason: ent.freeLockedReason };
  }
  const limit = ent.limits.contracts;
  if (use.total >= limit) {
    return {
      ok: false, error: 'plan_limit',
      message: ent.plan === 'standard' ? PLAN_LIMIT_STANDARD.replace('{limit}', String(limit)) : PLAN_LIMIT_FREE,
      use, limit, plan: ent.plan as ReceivablesPlan,
    };
  }
  return { ok: true, use, limit };
}

/** The answer when the account's turn did not come (contractLease.ts): nothing was written. */
export type ContractBusy = { ok: false; error: 'contract_busy'; message: string };

/**
 * Run a write that may open a contract on its account's turn (contractLease.ts): the plan check
 * and the write happen with no other request of that account in between, so two requests sent
 * together can never both pass the limit. `write` decides whether to call the gate (a test record
 * doesn't) and must finish its contract-opening write before returning; anything slow that can
 * come after (a Bitcoin stamp) belongs outside it.
 */
export async function onContractTurn<T>(tenantId: string, write: () => Promise<T>): Promise<T | ContractBusy> {
  const lease = await acquireContractLease(tenantId);
  if (!lease) return { ok: false, error: 'contract_busy', message: CONTRACT_BUSY };
  try {
    return await write();
  } finally {
    await lease.release();
  }
}

/** The slots left under a limit: `null` when there is no limit, never below zero. */
export const slotsLeft = (limit: number | null, used: number): number | null => (limit === null ? null : Math.max(0, limit - used));

/** The plan, its limit and what the account holds now: what GET /api/verify/receivables/plan answers. */
export interface PlanSummary extends ReceivablesEntitlements {
  use: ContractUse;
}

export async function getPlanSummary(tenantId: string): Promise<PlanSummary> {
  const [entitlements, use] = await Promise.all([getReceivablesEntitlements(tenantId), countContracts(tenantId)]);
  return { ...entitlements, use };
}

// ── The free plan's lock (D11), written by the daily aging cron ──────────────────────────────────

/** Two lapses within this many days lock the free plan. Keyed to the cron's own `lapsed` events, so
 *  only conduct the registry can see and that is the banker's own (a record not maintained) ever
 *  counts; a default is the banker's loss, never his abuse, and never counts. */
export const LOCK_LAPSES = 2;
export const LOCK_WINDOW_DAYS = 365;

const DAY_MS = 86_400_000;
const stamp = (d: Date): string => d.toISOString().replace('T', ' ').slice(0, 19);

/** This account's `lapsed` events on real receivables inside the trailing window, oldest first. */
async function recentLapses(tenantId: string, now: Date): Promise<LockReason> {
  const since = stamp(new Date(now.getTime() - LOCK_WINDOW_DAYS * DAY_MS));
  const r = await db.execute({
    sql: `SELECT e.claim_id AS claim_id, e.created_at AS created_at
            FROM receivable_status_events e
            JOIN receivables r ON r.id = e.receivable_id
           WHERE e.tenant_id = ? AND e.kind = ? AND (r.is_test IS NULL OR r.is_test = ?)
           ORDER BY e.created_at ASC, e.id ASC`,
    args: [tenantId, 'lapsed', false],
  });
  const rows = (r.rows as Array<Record<string, unknown>>)
    .map((x) => ({ claimId: String(x.claim_id), at: String(x.created_at) }))
    .filter((x) => x.at >= since);
  return { claimIds: rows.map((x) => x.claimId), lapsedAts: rows.map((x) => x.at) };
}

export interface LockOutcome {
  /** The free plan is locked after this call (whether by it or before it). */
  locked: boolean;
  /** This call set the lock. */
  justLocked: boolean;
  reason: LockReason | null;
}

/**
 * Lock the free plan when LOCK_LAPSES of this account's claims lapsed within LOCK_WINDOW_DAYS
 * (D11). Idempotent: a locked plan stays as it was locked, with its original reason. The owner's
 * account and a live Standard plan are never locked; nothing here touches any record, and the lock
 * is cleared only by a Standard activation (T4). The reason keeps the two most recent lapses, the
 * ones the sentence names.
 */
export async function lockFreePlanAfterLapses(tenantId: string, now: Date = new Date()): Promise<LockOutcome> {
  if (isOwner(tenantId)) return { locked: false, justLocked: false, reason: null };
  const ent = await getReceivablesEntitlements(tenantId);
  if (ent.plan !== 'free') return { locked: false, justLocked: false, reason: null };
  if (ent.freeLockedAt) return { locked: true, justLocked: false, reason: ent.freeLockedReason };

  const recent = await recentLapses(tenantId, now);
  if (recent.claimIds.length < LOCK_LAPSES) return { locked: false, justLocked: false, reason: null };
  const reason: LockReason = {
    claimIds: recent.claimIds.slice(-LOCK_LAPSES),
    lapsedAts: recent.lapsedAts.slice(-LOCK_LAPSES),
  };
  const at = stamp(now);
  const existing = await db.execute({
    sql: `SELECT tenant_id FROM receivables_subscriptions WHERE tenant_id = ? LIMIT 1`,
    args: [tenantId],
  });
  if (existing.rows.length) {
    await db.execute({
      sql: `UPDATE receivables_subscriptions SET free_locked_at = ?, free_locked_reason_json = ?, updated_at = ?
             WHERE tenant_id = ? AND free_locked_at IS NULL`,
      args: [at, JSON.stringify(reason), at, tenantId],
    });
  } else {
    await db.execute({
      sql: `INSERT INTO receivables_subscriptions (tenant_id, plan, status, free_locked_at, free_locked_reason_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [tenantId, 'free', 'active', at, JSON.stringify(reason), at, at],
    });
  }
  return { locked: true, justLocked: true, reason };
}
