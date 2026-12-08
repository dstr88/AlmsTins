/**
 * fiatValue.ts — the value fields an import stores on a row (native_currency, native_amount,
 * native_usd) when the file gives that value in a currency that may not be the US dollar.
 *
 * Almstins values every record in US dollars. A file can carry the value in euros, pounds, yen
 * and so on. The row keeps the real currency and amount, and its dollar value is the amount at
 * the European Central Bank's reference rate for the row's day (src/lib/fx/ecbRates.ts). When no
 * rate can be had, the dollar value is left empty, so the row reads as a missing price and never
 * as a wrong one. Used by the Kraken import (krakenFiat.ts) and the Coinbase import
 * (coinbaseFiat.ts).
 *
 * Pure: no I/O.
 */

import { ECB_SOURCE, usdRateOn, type RateTable } from '@/lib/fx/ecbRates';

/** An amount of money and its currency. The amount keeps the sign the caller gives it. */
export type FiatLeg = { currency: string; amount: number };

/** What the import stores on the row. */
export type NativeValue = {
	nativeCurrency: string;
	nativeAmount: number | null;
	nativeUsd: number | null;
	/** How the dollar value was derived; null when the file carried it in dollars or there is none. */
	priceSource: string | null;
};

/** One stored row's new value, found by its row_hash. */
export type StoredValue = { rowHash: string; value: NativeValue };

/** True when the leg has to be converted: it is in a currency other than the US dollar. */
export function isForeignLeg(leg: FiatLeg | undefined): leg is FiatLeg {
	return !!leg && leg.currency !== 'USD';
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * The value fields of a row. `day` is the row's UTC day (YYYY-MM-DD); `rates` is null when the
 * rate file could not be read.
 * - no value in the file: none stored, as before;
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
