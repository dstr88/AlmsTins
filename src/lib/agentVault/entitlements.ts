/**
 * What an account may hold in the Agent Vault: how many agents (bots), and how many registered
 * addresses and own wallets over all of its agents.
 *
 * Today there are two answers. Every account is on the Free plan (./plans.ts: 3 agents, 15
 * registered addresses and 5 own wallets, pooled over those agents). The deployment owner's account
 * has no limits. Nothing is billed here: the paid sizes in ./plans.ts are sold by email, and the plan
 * an account is on is a function of who it is, and of nothing else.
 *
 * The caps are enforced where rows are written (./vault.ts, backed by the capped inserts in
 * ./store.ts), never only in a screen: a refused create answers 409 plan_limit with the cap, its
 * limit and what the account uses now, and a screen only words it.
 *
 * This file and the access gate (src/lib/agenticsAccess.ts) are the only places in the Vault that
 * know who the owner is. The report, delivery and job code, and every page, assume nothing about it.
 */
import { isOwner } from '@/lib/owner';
import { countLiveDestinations, countLiveTins, countLiveWallets } from './store';
import { FREE_LIMITS, FREE_LOGGED_CHECKS_PER_DAY, type PlanLimits } from './plans';

export { FREE_LIMITS, FREE_LOGGED_CHECKS_PER_DAY, type PlanLimits };

export type PlanName = 'free' | 'unlimited';

export interface Entitlements {
  plan: PlanName;
  /** What the plan is called on a screen. */
  label: string;
  limits: PlanLimits;
}

/**
 * Past that limit a check that comes back FLAGGED is still written, up to this many more per agent per
 * UTC day. A flag is the evidence the ledger most needs to keep, and a key that is looped on (or leaked)
 * would otherwise use the whole day's recording on noise and leave the real flags unrecorded. The room is
 * small and its own: a loop on flagged addresses fills it too, and then those are not recorded either.
 */
export const FLAGGED_LOGGED_PAST_LIMIT = 500;

const FREE: Entitlements = { plan: 'free', label: 'Free', limits: FREE_LIMITS };
const UNLIMITED: Entitlements = { plan: 'unlimited', label: 'Unlimited', limits: { bots: null, addresses: null, wallets: null } };

/**
 * The plan an account is on. Async so the paid plans that come later do not change a caller: they
 * look the account up here.
 */
export async function getEntitlements(tenantId: string): Promise<Entitlements> {
  if (isOwner(tenantId)) return UNLIMITED;

  // ── SEAM: paid plans ───────────────────────────────────────────────────────────────────────────
  // When paid Agentics plans exist, look the account up here, in a table of Agentics' own
  // (agentics_subscriptions, with its own billing), and return that plan's limits in place of FREE.
  // It must never be the tracker's `subscriptions` row: a tracker plan unlocks nothing in the Vault
  // and a Vault plan unlocks nothing in the tracker. Until then every account but the owner's is Free.
  return FREE;
}

/**
 * How many keyed checks the plan lets each of the account's agents have recorded per UTC day, or null
 * for no limit (the deployment owner's account). Async for the same reason as getEntitlements: a paid
 * plan will answer from its own row.
 */
export async function getLoggedChecksPerDay(tenantId: string): Promise<number | null> {
  const { plan } = await getEntitlements(tenantId);
  return plan === 'free' ? FREE_LOGGED_CHECKS_PER_DAY : null;
}

/** The slots left under a limit: `null` when there is no limit, never below zero. */
export const slotsLeft = (limit: number | null, used: number): number | null => (limit === null ? null : Math.max(0, limit - used));

export interface PlanUse {
  /** Live agents. */
  bots: number;
  /** Live registered destinations over all the agents. */
  addresses: number;
  /** Live own wallets over all the agents. */
  wallets: number;
}

/** The plan, its limits and what the account uses now: what GET /api/agentics/plan answers and the usage meter shows. */
export interface PlanSummary extends Entitlements {
  use: PlanUse;
}

export async function getPlanSummary(tenantId: string): Promise<PlanSummary> {
  const [entitlements, bots, addresses, wallets] = await Promise.all([
    getEntitlements(tenantId),
    countLiveTins(tenantId),
    countLiveDestinations(tenantId),
    countLiveWallets(tenantId),
  ]);
  return { ...entitlements, use: { bots, addresses, wallets } };
}
