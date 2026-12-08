/**
 * Balance check for a wallet whose history is stored as imported rows (Bitcoin, Litecoin, Tron,
 * XPR): the sum of the history per asset against the balance the chain reports. It confirms the
 * read on the wallet card; it never moves the Bookkeeping bar (src/lib/sync/readProgress.ts).
 *
 * Only assets in both the history and the latest balance are compared. Amounts are rounded the way
 * the chains store them, so a difference under BALANCE_TOLERANCE is a match (Tether's 6 decimals:
 * 168.096001 against 168.096).
 *
 * A Tron wallet's TRX never matches yet: network fees (TRX burned for bandwidth and energy) are not
 * read, so its gap is flagged as known rather than unexplained.
 *
 * Pure: no database or server imports.
 */

import { ON_CHAIN_IMPORT_SOURCES } from '@/lib/chains';

/** Differences smaller than this (in coins) are rounding, not a gap. */
export const BALANCE_TOLERANCE = 0.00001;

/** The chains whose history is stored per wallet in import_transactions. */
export const BALANCE_CHECK_SOURCES: readonly string[] = [...ON_CHAIN_IMPORT_SOURCES];

export interface BalanceDiff {
	symbol: string;
	/** What the history adds up to. */
	history: number;
	/** What the chain reports. */
	balance: number;
	/** balance − history: positive means the chain holds more than the history explains. */
	diff: number;
	/** A gap with a known cause: Tron network fees are not read yet. */
	knownGap: 'tron_fees' | null;
}

export interface BalanceCheck {
	/** Assets compared. Zero means there was nothing to compare. */
	checked: number;
	diffs: BalanceDiff[];
	matches: boolean;
}

export function compareBalances(
	chain: string,
	history: ReadonlyMap<string, number>,
	snapshot: ReadonlyArray<{ symbol: string; amount: number }>,
): BalanceCheck {
	const diffs: BalanceDiff[] = [];
	let checked = 0;
	for (const t of snapshot) {
		const h = history.get(t.symbol);
		if (h === undefined || !Number.isFinite(t.amount)) continue;
		checked += 1;
		const diff = t.amount - h;
		if (Math.abs(diff) < BALANCE_TOLERANCE) continue;
		diffs.push({ symbol: t.symbol, history: h, balance: t.amount, diff, knownGap: chain === 'tron' && t.symbol === 'TRX' ? 'tron_fees' : null });
	}
	return { checked, diffs, matches: checked > 0 && diffs.length === 0 };
}

/** The snapshot's token list (wallet_snapshots.payload_json), as symbol and amount; [] when unreadable. */
export function snapshotAmounts(payloadJson: unknown): Array<{ symbol: string; amount: number }> {
	let parsed: unknown;
	try {
		parsed = typeof payloadJson === 'string' ? JSON.parse(payloadJson) : payloadJson;
	} catch {
		return [];
	}
	if (!Array.isArray(parsed)) return [];
	const out: Array<{ symbol: string; amount: number }> = [];
	for (const t of parsed) {
		if (!t || typeof t !== 'object') continue;
		const { symbol, amount } = t as { symbol?: unknown; amount?: unknown };
		const n = typeof amount === 'number' ? amount : Number(amount);
		if (typeof symbol === 'string' && symbol && Number.isFinite(n)) out.push({ symbol, amount: n });
	}
	return out;
}
