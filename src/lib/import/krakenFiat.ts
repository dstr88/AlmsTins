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
 * reference rate for the trade's day (src/lib/fx/ecbRates.ts). When no rate can be had, the dollar
 * value is left empty, so the row reads as a missing price and never as a wrong one.
 *
 * Pure: no I/O.
 */

import { ECB_SOURCE, usdRateOn, type RateTable } from '@/lib/fx/ecbRates';

/** The money side of a trade: the absolute amount and its currency. */
export type FiatLeg = { currency: string; amount: number };

/** What the import stores on the coin row. */
export type NativeValue = {
	nativeCurrency: string;
	nativeAmount: number | null;
	nativeUsd: number | null;
	/** How the dollar value was derived; null when the file carried it in dollars or there is none. */
	priceSource: string | null;
};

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

/** True when the leg has to be converted: it is in a currency other than the US dollar. */
export function isForeignLeg(leg: FiatLeg | undefined): leg is FiatLeg {
	return !!leg && leg.currency !== 'USD';
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * The value fields of a coin row. `day` is the trade's UTC day (YYYY-MM-DD); `rates` is null when
 * the rate file could not be read.
 * - no money side (a deposit, a withdrawal, a coin-for-coin trade): no value, as before;
 * - dollars: the amount, unchanged from before;
 * - another currency: the real currency and amount, and the dollar value at that day's rate, or
 *   no dollar value when there is no rate.
 */
export function nativeValue(leg: FiatLeg | undefined, day: string, rates: RateTable | null): NativeValue {
	if (!leg) return { nativeCurrency: 'USD', nativeAmount: null, nativeUsd: null, priceSource: null };
	if (leg.currency === 'USD') return { nativeCurrency: 'USD', nativeAmount: leg.amount, nativeUsd: leg.amount, priceSource: null };
	const fx = rates ? usdRateOn(rates, leg.currency, day) : null;
	if (!fx) return { nativeCurrency: leg.currency, nativeAmount: leg.amount, nativeUsd: null, priceSource: null };
	return { nativeCurrency: leg.currency, nativeAmount: leg.amount, nativeUsd: round6(leg.amount * fx.rate), priceSource: ECB_SOURCE };
}
