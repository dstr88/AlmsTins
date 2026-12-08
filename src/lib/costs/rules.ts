/**
 * Transaction costs: what an exchange or a network charged for a movement, kept as its own record
 * (table transaction_costs, src/lib/costs/server/store.ts) and never folded into the movement.
 * A movement row keeps the amount and the value the file gave; the cost says what was charged for
 * it, in which coin or currency, and how.
 *
 * Pure: no database, no network. Every reader of costs takes its rule from here, so cost basis,
 * the exchange balance, the lot ledger and History cannot disagree about what a cost does:
 *
 *   charged on top, in a coin        that coin left the account: an extra amount out.
 *   charged on top, in money         a buy cost that much more; a sale brought in that much less.
 *   included in the price            the movement's own amount and value already hold it. It is
 *                                    shown, and never counted a second time.
 *
 * A cost with no dollar value has no price: it is stored without one, never with a guess. A coin
 * cost still leaves the account; a money cost with no value changes no cost basis.
 */

/** How the cost was charged: on top of the movement's amount, or already inside its price. */
export type CostCharged = 'on_top' | 'included';

/** What the cost belongs to: an imported row, an on-chain row, or nothing (a fee on its own). */
export type CostParentType = 'import' | 'onchain';

export interface TransactionCost {
	id: string;
	/** Where it was read from: 'kraken', … */
	source: string;
	/** exchange_accounts.id, when the cost came from an exchange file. */
	accountId: string | null;
	parentType: CostParentType | null;
	/** The id of the movement it was charged for. Null: a cost on its own (a margin rollover). */
	parentId: string | null;
	/** The coin or currency it was paid in, as the importer normalizes symbols. */
	assetSymbol: string;
	/** Always positive. */
	amount: number;
	timestampUtc: string;
	/** Null: no price. */
	usdValue: number | null;
	/** Where the dollar figure came from: 'usd', 'ecb:reference-rate', 'trade:price'. */
	usdSource: string | null;
	charged: CostCharged;
	/** The exchange's own reference or the transaction hash. */
	reference: string | null;
	/** What the source called the row: trade, withdrawal, rollover, … */
	kind: string | null;
}

/** Currencies a cost can be paid in. Anything else is a coin. */
export const COST_MONEY_SYMBOLS: ReadonlySet<string> = new Set(['USD', 'EUR', 'GBP', 'CAD', 'JPY', 'AUD', 'CHF', 'SEK', 'NOK', 'DKK']);

const upper = (v: unknown): string => String(v ?? '').trim().toUpperCase();

export const isMoneyCost = (cost: Pick<TransactionCost, 'assetSymbol'>): boolean => COST_MONEY_SYMBOLS.has(upper(cost.assetSymbol));

/** A cost changes a balance or a cost basis only when it was charged on top. */
export const countsOnTop = (cost: Pick<TransactionCost, 'charged'>): boolean => cost.charged === 'on_top';

/** Costs paid in a coin, on top: each one is that coin leaving. */
export function coinCostsOut<T extends TransactionCost>(costs: readonly T[]): T[] {
	return costs.filter((c) => countsOnTop(c) && !isMoneyCost(c) && Number.isFinite(c.amount) && c.amount > 0);
}

/**
 * The dollars charged on top of each movement, by the movement's id: only money costs with a
 * dollar value. (A coin cost is its own amount out, so it is not in here.)
 */
export function moneyCostUsdByParent(costs: readonly TransactionCost[], parentType: CostParentType = 'import'): Map<string, number> {
	const out = new Map<string, number>();
	for (const c of costs) {
		if (!countsOnTop(c) || !isMoneyCost(c) || c.parentType !== parentType || !c.parentId) continue;
		if (c.usdValue === null || !Number.isFinite(c.usdValue) || c.usdValue <= 0) continue;
		out.set(c.parentId, (out.get(c.parentId) ?? 0) + c.usdValue);
	}
	return out;
}

/** What a buy cost with its money costs. A buy with no value stays without one. */
export function costWithMoneyCosts(valueUsd: number | null, costUsd: number): number | null {
	if (valueUsd === null || !Number.isFinite(valueUsd)) return null;
	return valueUsd + costUsd;
}

/** What a sale brought in after its money costs, never below zero. A sale with no value stays without one. */
export function proceedsAfterMoneyCosts(valueUsd: number | null, costUsd: number): number | null {
	if (valueUsd === null || !Number.isFinite(valueUsd)) return null;
	return Math.max(0, valueUsd - costUsd);
}

// ── The exchange balance (exchangeHoldings.ts) ───────────────────────────────

/** The shape computeHoldings reads, with the row's id so a cost can find its movement. */
export interface HoldingRowLike {
	id?: string | null;
	timestamp_utc: string;
	asset_symbol: string | null;
	direction: string | null;
	currency: string | null;
	amount: number | null;
	to_currency: string | null;
	to_amount: number | null;
	native_usd: number | null;
	kind: string | null;
	description: string | null;
}

export const COST_ROW_KIND = 'transaction cost';

/**
 * The rows computeHoldings should read for an account: the account's own rows, each buy carrying
 * its money costs in its cost, plus one row out for every cost paid in a coin. The stored rows are
 * not changed; these are copies for the calculation. Sorted by time, movements before the costs of
 * the same moment.
 */
export function holdingRowsWithCosts<R extends HoldingRowLike>(rows: readonly R[], costs: readonly TransactionCost[]): HoldingRowLike[] {
	if (!costs.length) return [...rows];
	const money = moneyCostUsdByParent(costs);
	const out: Array<{ row: HoldingRowLike; order: number }> = rows.map((r) => {
		const extra = r.id ? money.get(String(r.id)) : undefined;
		const isIn = (r.direction ?? 'in') === 'in';
		if (!extra || !isIn || r.native_usd === null || !(r.native_usd > 0)) return { row: r, order: 0 };
		return { row: { ...r, native_usd: r.native_usd + extra }, order: 0 };
	});
	for (const c of coinCostsOut(costs)) {
		out.push({
			order: 1,
			row: {
				id: null, timestamp_utc: c.timestampUtc, asset_symbol: c.assetSymbol, direction: 'out', currency: c.assetSymbol,
				amount: -c.amount, to_currency: null, to_amount: null, native_usd: null, kind: COST_ROW_KIND, description: null,
			},
		});
	}
	const time = (r: HoldingRowLike) => Date.parse(r.timestamp_utc) || 0;
	return out
		.map((x, index) => ({ ...x, index }))
		.sort((a, b) => time(a.row) - time(b.row) || a.order - b.order || a.index - b.index)
		.map((x) => x.row);
}

// ── History ──────────────────────────────────────────────────────────────────

/**
 * What History shows in a movement's Fee column: the cost's own amount and coin or currency. Two
 * costs in the same one are added; when a movement has costs in different ones, the first by time
 * is shown.
 */
export function feeByParent(costs: readonly TransactionCost[], parentType: CostParentType = 'import'): Map<string, { amount: number; asset: string }> {
	const out = new Map<string, { amount: number; asset: string }>();
	const ordered = [...costs].sort((a, b) => (Date.parse(a.timestampUtc) || 0) - (Date.parse(b.timestampUtc) || 0));
	for (const c of ordered) {
		if (c.parentType !== parentType || !c.parentId || !(c.amount > 0)) continue;
		const asset = upper(c.assetSymbol);
		const have = out.get(c.parentId);
		if (!have) out.set(c.parentId, { amount: c.amount, asset });
		else if (have.asset === asset) have.amount += c.amount;
	}
	return out;
}
