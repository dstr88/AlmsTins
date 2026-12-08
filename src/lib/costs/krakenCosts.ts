/**
 * The costs in a Kraken ledger file.
 *
 * Kraken's ledger gives every row an amount and a fee, and its rule is: new balance = old balance
 * + amount - fee. So the fee is always charged on top of the row's amount, and always in the row's
 * own coin or currency. The import keeps each movement's amount as the file wrote it; this module
 * turns each fee into a cost of its own (src/lib/costs/rules.ts).
 *
 * Which movement a cost belongs to:
 *   - the row itself, when the import stores that row (a coin row with an amount);
 *   - for a trade whose fee is on the money side (the money row is not stored), the coin side of
 *     the same trade, found by the refid they share;
 *   - nothing, for a fee on a row the import does not store and that is not part of a trade: a
 *     fee on a cash deposit or withdrawal, or a row with a fee and no amount (a margin rollover).
 *
 * Its dollar value:
 *   - a fee in US dollars is its own amount;
 *   - a fee in another currency is converted at the European Central Bank's reference rate for the
 *     day, as the trade's own value is (src/lib/import/fiatValue.ts); no rate, no value;
 *   - a fee in a coin on a trade paid in money takes the trade's own price (the money paid divided
 *     by the coins traded); on anything else it has no price in the file, and none is made up.
 *
 * A fee written as a negative number is not a cost and is left out (counted, so the import can
 * say so). Pure: no database, no network.
 */

import { nativeValue, type FiatLeg } from '@/lib/import/fiatValue';
import { ECB_SOURCE, type RateTable } from '@/lib/fx/ecbRates';

export interface KrakenLedgerRow {
	txid: string;
	refid: string;
	/** ISO, UTC. */
	time: string;
	type: string;
	/** The asset as Kraken writes it (XXBT, ZUSD). */
	asset: string;
	/** Normalized (BTC, USD). */
	symbol: string;
	amount: number | null;
	fee: number | null;
}

export interface KrakenCostDraft<R extends KrakenLedgerRow = KrakenLedgerRow> {
	/** What makes this cost itself: importing the same file again yields the same parts. */
	fingerprintParts: string[];
	/** The ledger row the fee was written on. */
	row: R;
	/** The stored movement it was charged for, or null. */
	parent: R | null;
	assetSymbol: string;
	amount: number;
	timestampUtc: string;
	usdValue: number | null;
	usdSource: string | null;
	charged: 'on_top';
	reference: string | null;
	kind: string | null;
}

export interface KrakenCostResult<R extends KrakenLedgerRow = KrakenLedgerRow> {
	costs: KrakenCostDraft<R>[];
	/** Rows whose fee is below zero: not stored. */
	negativeFees: number;
}

export const USD_SOURCE = 'usd';
export const TRADE_PRICE_SOURCE = 'trade:price';

const round8 = (n: number) => Math.round(n * 1e8) / 1e8;
const isTrade = (r: KrakenLedgerRow) => r.type.trim().toLowerCase() === 'trade';

/** The rows the Kraken import stores as movements: a coin row with an amount. */
export function isStoredKrakenRow(r: KrakenLedgerRow, isFiat: (symbol: string) => boolean): boolean {
	return !isFiat(r.symbol) && r.amount !== null && r.amount !== 0;
}

/** True when a fee in the file needs an exchange rate: it is in a currency other than the US dollar. */
export function hasForeignFee(rows: readonly KrakenLedgerRow[], isFiat: (symbol: string) => boolean): boolean {
	return rows.some((r) => r.fee !== null && r.fee > 0 && isFiat(r.symbol) && r.symbol !== 'USD');
}

export function krakenCosts<R extends KrakenLedgerRow>(
	rows: readonly R[],
	opts: {
		isFiat: (symbol: string) => boolean;
		/** refid -> the money side of the trade (krakenFiat.ts). */
		fiatLegs: ReadonlyMap<string, FiatLeg>;
		/** Null when the rate file could not be read. */
		rates: RateTable | null;
	},
): KrakenCostResult<R> {
	const { isFiat, fiatLegs, rates } = opts;

	// refid -> the stored coin rows of a trade.
	const tradeRows = new Map<string, R[]>();
	for (const r of rows) {
		if (!r.refid || !isTrade(r) || !isStoredKrakenRow(r, isFiat)) continue;
		const list = tradeRows.get(r.refid) ?? [];
		list.push(r);
		tradeRows.set(r.refid, list);
	}

	const costs: KrakenCostDraft<R>[] = [];
	let negativeFees = 0;

	for (const r of rows) {
		if (r.fee === null || r.fee === 0 || !Number.isFinite(r.fee)) continue;
		if (r.fee < 0) {
			negativeFees += 1;
			continue;
		}
		if (!r.symbol || !r.time) continue;

		let parent: R | null = null;
		if (isStoredKrakenRow(r, isFiat)) parent = r;
		else if (isTrade(r) && r.refid) {
			const sides = tradeRows.get(r.refid) ?? [];
			if (sides.length === 1) parent = sides[0];
		}

		const day = r.time.slice(0, 10);
		let usdValue: number | null = null;
		let usdSource: string | null = null;
		if (isFiat(r.symbol)) {
			const value = nativeValue({ currency: r.symbol, amount: r.fee }, day, rates);
			usdValue = value.nativeUsd;
			usdSource = usdValue === null ? null : r.symbol === 'USD' ? USD_SOURCE : ECB_SOURCE;
		} else if (isTrade(r) && r.refid) {
			// The trade's own price, when it was paid in money and this coin is the one traded.
			const sides = tradeRows.get(r.refid) ?? [];
			const coinSide = sides.length === 1 && sides[0].symbol === r.symbol ? sides[0] : null;
			const paid = nativeValue(fiatLegs.get(r.refid), day, rates).nativeUsd;
			const traded = coinSide?.amount ? Math.abs(coinSide.amount) : 0;
			if (paid !== null && paid > 0 && traded > 0) {
				usdValue = round8((paid / traded) * r.fee);
				usdSource = TRADE_PRICE_SOURCE;
			}
		}

		costs.push({
			fingerprintParts: ['kraken', r.txid, r.refid, r.time, r.asset, String(r.fee)],
			row: r,
			parent,
			assetSymbol: r.symbol,
			amount: r.fee,
			timestampUtc: r.time,
			usdValue,
			usdSource,
			charged: 'on_top',
			reference: r.txid || r.refid || null,
			kind: r.type.trim().toLowerCase() || null,
		});
	}

	return { costs, negativeFees };
}
