/**
 * The Agentics plans in one file: what the Free plan holds and what the paid sizes cost. The
 * limits code (./entitlements.ts), the Agentics screens, the learn page and the pricing page all
 * read this file, so a number cannot differ between them.
 *
 * Free: 3 agents, 15 registered addresses and 5 of the agents' own wallets, each pooled over all of
 * the account's agents. The paid sizes are counted in wallets, the wallets the agents pay from,
 * because chain reads run once per wallet: 20 wallets for $99 a month or $990 a year, 100 for $299
 * a month or $2,990 a year (owner decisions, Dec 9, 2026). A paid size limits only wallets: no limit
 * on agents or registered addresses, and the daily recorded checks stay as on Free. Billing:
 * ./billing.ts and src/lib/billing/server/agentics.ts.
 *
 * Pure and import-free, so a browser component or a page's copy can read it.
 */

/** What a plan allows. `null` is no limit. */
export interface PlanLimits {
  /** Live agents (tins) for the account. */
  bots: number | null;
  /** Live registered destinations, pooled over all the account's agents. */
  addresses: number | null;
  /** Live own wallets, pooled over all the account's agents. */
  wallets: number | null;
}

/**
 * The Free plan. 3 agents and 15 pooled addresses as decided at launch; 5 own wallets in all as
 * decided Dec 9, 2026 (it was 5 for each agent). The watcher reads every wallet, so the wallets are
 * what a plan's cost grows with.
 */
export const FREE_LIMITS: PlanLimits = { bots: 3, addresses: 15, wallets: 5 };

/**
 * Keyed checks an agent may have written to its ledger in one UTC day on the Free plan. The check
 * itself always answers; past this number a call is answered and not recorded (`vault.logged` is
 * false, with the reason `log_limit`), so an account cannot fill its ledger by looping on a key. 5,000
 * is about 3.5 a minute around the clock for each agent, far more than an agent that pays invoices or
 * runs a payout asks. It is a guard on volume, not something an account lists or buys.
 */
export const FREE_LOGGED_CHECKS_PER_DAY = 5_000;

export type AgenticsPaidSizeId = 'wallets20' | 'wallets100';

/** A paid size: how many of the agents' own wallets it holds, and what it costs. */
export interface AgenticsPaidSize {
  id: AgenticsPaidSizeId;
  /** Own wallets, pooled over all the account's agents. */
  wallets: number;
  /** US dollars a month, billed monthly. */
  monthlyUsd: number;
  /** US dollars a year, billed yearly. */
  yearlyUsd: number;
}

export const AGENTICS_PAID_SIZES: Record<AgenticsPaidSizeId, AgenticsPaidSize> = {
  wallets20: { id: 'wallets20', wallets: 20, monthlyUsd: 99, yearlyUsd: 990 },
  wallets100: { id: 'wallets100', wallets: 100, monthlyUsd: 299, yearlyUsd: 2990 },
};

/** Smallest first: the order a price table lists them. */
export const AGENTICS_PAID_ORDER: readonly AgenticsPaidSizeId[] = ['wallets20', 'wallets100'];
