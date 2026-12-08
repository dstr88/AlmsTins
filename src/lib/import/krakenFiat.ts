/**
 * krakenFiat.ts — what the coin side of a Kraken trade was paid or received in, and its value in
 * US dollars.
 *
 * A Kraken trade is two ledger rows with one refid: the money side and the coin side. The import
 * stores only the coin side, with the money side's amount as its value. Until Dec 8, 2026 that
 * amount was stored as US dollars whatever the currency: 1,000 euros became $1,000, and
 * 150,000 yen became $150,000.
 *
 * Now the row keeps the real currency and amount (native_currency, native_amount, as the
 * Crypto.com import does), and its dollar value is the amount at the European Central Bank's
 * reference rate for the trade's day (src/lib/import/fiatValue.ts). When no rate can be had, the
 * dollar value is left empty, so the row reads as a missing price and never as a wrong one.
 *
 * Pure: no I/O.
 */

import { isForeignLeg, nativeValue, type FiatLeg, type NativeValue } from '@/lib/import/fiatValue';

// The value rules are shared with the Coinbase import (src/lib/import/fiatValue.ts).
export { isForeignLeg, nativeValue, type FiatLeg, type NativeValue };

type LedgerRow = { refid: string; symbol: string; amount: number | null };

/** refid -> the money side of that trade. A later money row with the same refid replaces an earlier one, as before. */
export function fiatLegsByRefid(rows: readonly LedgerRow[], isFiat: (symbol: string) => boolean): Map<string, FiatLeg> {
	const legs = new Map<string, FiatLeg>();
	for (const r of rows) {
		if (r.refid && isFiat(r.symbol) && r.amount !== null) {
			// The money side is negative (spent) for a buy and positive (received) for a sell.
			legs.set(r.refid, { currency: r.symbol, amount: Math.abs(r.amount) });
		}
	}
	return legs;
}
