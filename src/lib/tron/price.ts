/**
 * The current USD price of TRX for a balance snapshot: CoinGecko's `tron` coin. null when CoinGecko
 * cannot answer, so a snapshot stores the balance unpriced rather than as zero. USDT on Tron is
 * valued at $1 (only Tether's own contract is read, src/lib/tron/assets.ts). A row's price on
 * its own day comes from the shared day-price path (src/lib/sync/utxoHistoricalPrice.ts), which
 * resolves the symbol TRX to the same coin (src/lib/coingeckoHistorical.ts).
 */

import { getSimplePricesById } from '../prices/coingecko';

export const TRX_COINGECKO_ID = 'tron';

/** USDT's value per coin in a Tron snapshot and on a Tron row. */
export const TRON_USDT_PRICE_USD = 1;

export async function fetchTrxPriceUsd(): Promise<number | null> {
	try {
		const usd = (await getSimplePricesById([TRX_COINGECKO_ID]))[TRX_COINGECKO_ID]?.usd;
		return typeof usd === 'number' && Number.isFinite(usd) && usd > 0 ? usd : null;
	} catch {
		return null;
	}
}
