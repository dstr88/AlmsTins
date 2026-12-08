/**
 * ecbRates.ts — the European Central Bank's euro reference rates, read from its published history
 * file, and the US-dollar value of one unit of another currency on a given day.
 *
 * Why: an exchange file can carry trades paid in euros, pounds, yen and so on. Almstins values
 * every record in US dollars, so the amount paid has to be converted at that day's rate. Storing
 * the foreign amount as if it were dollars was the Kraken import's bug until Dec 8, 2026.
 *
 * The file quotes each currency as units per 1 euro, one set a business day since 1999-01-04,
 * fixed around 16:00 CET. The dollar value of one unit of currency C on a day is
 * (USD per EUR) / (C per EUR); for the euro itself it is USD per EUR.
 *
 * No rate is published on weekends and on the ECB's closing days (the longest closed run is four
 * days, at Easter). A day without a rate uses the last day before it that has one, at most
 * MAX_LOOKBACK_DAYS back; further than that, or before the file starts, there is no rate. A day
 * with no rate is never given another currency's rate or a made-up one: the caller stores no
 * dollar value.
 *
 * Pure: no imports, no I/O. The download lives in src/lib/fx/server/ecbDailyRates.ts.
 */

/** price_source of a row whose dollar value was converted with these rates. */
export const ECB_SOURCE = 'ecb:reference-rate';

/**
 * The currencies the Kraken import reads as money, besides the US dollar. Every one must have a
 * rate here (a test checks it). The table itself keeps every currency the file quotes, about
 * thirty a day, because a Coinbase file can be in any of them.
 */
export const ECB_CONVERTIBLE = ['EUR', 'GBP', 'CAD', 'JPY', 'AUD', 'CHF', 'SEK', 'NOK', 'DKK'] as const;

export const MAX_LOOKBACK_DAYS = 7;

/** A healthy file has thousands of days; fewer means it was cut short or is not the file. */
const MIN_DAYS = 1000;
const DAY_MS = 86_400_000;

/** Units of each currency per 1 euro on one day. */
export type DayRates = Readonly<Record<string, number>>;

export type RateTable = {
	days: ReadonlyMap<string, DayRates>;
	/** First and last day (YYYY-MM-DD) the file holds. */
	first: string;
	last: string;
};

export type UsdRate = {
	/** US dollars for one unit of the currency. */
	rate: number;
	/** The day the rate was published for: the asked day, or the last business day before it. */
	rateDay: string;
};

/**
 * Reads the ECB history file (eurofxref-hist.xml), every currency it quotes. Throws when the text
 * is not that file or holds too few days, so a broken download is never mistaken for "no rates".
 */
export function parseEcbHistory(xml: string): RateTable {
	const days = new Map<string, DayRates>();
	let first = '';
	let last = '';
	const dayRe = /<Cube time="(\d{4}-\d{2}-\d{2})">(.*?)<\/Cube>/gs;
	for (const day of xml.matchAll(dayRe)) {
		const rates: Record<string, number> = {};
		for (const m of day[2].matchAll(/currency="([A-Z]{3})" rate="([0-9.]+)"/g)) {
			const rate = Number(m[2]);
			if (Number.isFinite(rate) && rate > 0) rates[m[1]] = rate;
		}
		if (!(rates.USD > 0)) continue;
		days.set(day[1], rates);
		if (!first || day[1] < first) first = day[1];
		if (!last || day[1] > last) last = day[1];
	}
	if (days.size < MIN_DAYS) throw new Error(`ECB history: ${days.size} days read, expected at least ${MIN_DAYS}`);
	return { days, first, last };
}

/** US dollars for one unit of `currency` from one day's rates; null when that day does not quote it. */
export function usdPerUnit(rates: DayRates, currency: string): number | null {
	const usd = rates.USD;
	if (!(usd > 0)) return null;
	if (currency === 'USD') return 1;
	if (currency === 'EUR') return usd;
	const perEuro = rates[currency];
	return perEuro > 0 ? usd / perEuro : null;
}

function shiftDay(day: string, by: number): string {
	return new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The dollar rate for `currency` on `day` (YYYY-MM-DD, UTC): that day's, or the last published
 * one within MAX_LOOKBACK_DAYS before it. Null for a currency the file does not quote, a day
 * before the file starts, a day too far past its end, or a malformed day.
 */
export function usdRateOn(table: RateTable, currency: string, day: string): UsdRate | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return null;
	if (day < table.first) return null;
	for (let back = 0; back <= MAX_LOOKBACK_DAYS; back++) {
		const rateDay = back === 0 ? day : shiftDay(day, -back);
		const rates = table.days.get(rateDay);
		if (!rates) continue;
		const rate = usdPerUnit(rates, currency);
		return rate === null ? null : { rate, rateDay };
	}
	return null;
}
