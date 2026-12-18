/**
 * Which wallets the hourly risk check reads next (owner decision, Dec 17, 2026): whether a wallet
 * runs a contract's code about once a day, its approvals about once a week, because an approvals
 * check can take dozens of lookups on each network. An account not used in 30 days has both checked
 * about once a week. "Check approvals" on the wallet's card still checks at once, and counts.
 *
 * The same shape as the wallet updates (src/lib/sync/dueWallets.ts): longest wait first, a few an
 * hour. Pure.
 */

import { DAY_MS } from '@/lib/sync/readProgress';
import { accountInUse, ACTIVE_DUE_AFTER_MS, IDLE_DUE_AFTER_MS, RUNS_PER_ROUND, MIN_BATCH } from '@/lib/sync/dueWallets';

/** A week, less half a day so the hourly batch reaches every wallet inside it. */
export const APPROVALS_DUE_AFTER_MS = 6.5 * DAY_MS;
/** Every wallet's approvals fit in this many hourly runs, about four days. */
export const APPROVAL_RUNS_PER_ROUND = 96;

export interface RiskCheckTimes {
	id: string;
	delegationsAt: string | null;
	approvalsAt: string | null;
	/** The last approvals check got no answer from some network. */
	approvalsUnread?: boolean;
	/** The stored check counted approvals to cancel but didn't keep which ones (stored before Dec 17, 2026). */
	approvalNamesMissing?: boolean;
	/** The account's last active UTC day, or null when none is recorded. */
	lastActiveDay: string | null;
}

const since = (iso: string | null, nowMs: number): number => {
	const at = iso ? Date.parse(iso) : NaN;
	return Number.isFinite(at) ? nowMs - at : Infinity;
};

const oldestFirst = <T extends RiskCheckTimes>(list: T[], at: (w: T) => string | null): T[] =>
	[...list].sort((a, b) => (at(a) ?? '').localeCompare(at(b) ?? '') || a.id.localeCompare(b.id));

/** How long a check that still can't name its approvals waits before it is asked again. */
export const NAMES_RETRY_MS = 6 * 60 * 60_000;

/**
 * A check some network didn't answer is tried again after a day, not a week. One that counted
 * approvals to cancel without keeping which ones (stored before Dec 17, 2026) is due after six
 * hours, so the warning can name them; a network that keeps failing then takes a turn only that often.
 */
export const approvalsDue = (w: RiskCheckTimes, nowMs: number): boolean =>
	since(w.approvalsAt, nowMs) >= (w.approvalNamesMissing ? NAMES_RETRY_MS : w.approvalsUnread ? DAY_MS : APPROVALS_DUE_AFTER_MS);

export function delegationsDue(w: RiskCheckTimes, nowMs: number): boolean {
	return since(w.delegationsAt, nowMs) >= (accountInUse(w.lastActiveDay, nowMs) ? ACTIVE_DUE_AFTER_MS : IDLE_DUE_AFTER_MS);
}

/** This hour's wallets. An approvals check reads the delegation too, so no wallet is in both lists. */
export function pickRiskChecks<T extends RiskCheckTimes>(wallets: readonly T[], nowMs: number): { approvals: T[]; delegations: T[] } {
	const due = oldestFirst(wallets.filter((w) => approvalsDue(w, nowMs)), (w) => w.approvalsAt);
	// A warning that can't yet say which approvals goes first: the person is looking at it.
	const approvals = [...due.filter((w) => w.approvalNamesMissing), ...due.filter((w) => !w.approvalNamesMissing)]
		.slice(0, Math.max(1, Math.ceil(wallets.length / APPROVAL_RUNS_PER_ROUND)));
	const taken = new Set(approvals.map((w) => w.id));
	const delegations = oldestFirst(wallets.filter((w) => !taken.has(w.id) && delegationsDue(w, nowMs)), (w) => w.delegationsAt)
		.slice(0, Math.max(MIN_BATCH, Math.ceil(wallets.length / RUNS_PER_ROUND)));
	return { approvals, delegations };
}
