/**
 * coinbaseFiat.ts — the currency a Coinbase file's values are in, and each row's value.
 *
 * Every row of a Coinbase transaction file carries a value in the account's own currency: a
 * purchase, a sale, a reward, a transfer. The file names that currency in a column ("Price
 * Currency"; "Spot Price Currency" in older files). Until December 2026 the import never read the
 * column and stored the value as US dollars:
 * - an amount written as a plain number (81.50 with the column saying EUR) became $81.50;
 * - an amount written with a currency sign (€81.50) could not be read, because only a dollar
 *   sign was stripped, and the row was stored with no value at all.
 *
 * Now the row keeps the real currency and amount, and its dollar value is the amount at the
 * European Central Bank's reference rate for the row's day (src/lib/import/fiatValue.ts). An
 * amount that cannot be read with certainty (a decimal comma, for one) is stored with no value:
 * a missing price, never a wrong one. A dollar row is read exactly as before.
 *
 * Pure: no I/O.
 */

import type { RateTable } from '@/lib/fx/ecbRates';
import { nativeValue, type NativeValue } from '@/lib/import/fiatValue';

type CsvRow = Record<string, string>;

export const TOTAL_COLUMN = 'Total (inclusive of fees and/or spread)';
/** The column naming the currency of the row's values: today's name, then the older one. */
export const CURRENCY_COLUMNS = ['Price Currency', 'Spot Price Currency'] as const;

/** The file's "Timestamp" as an ISO time in UTC; the text itself when it is not a date, '' when empty. */
export function coinbaseTimestamp(value: string): string {
	if (!value) return '';
	const hasTimezone = /z$|[+-]\d{2}:?\d{2}$/i.test(value);
	const normalized = hasTimezone ? value : `${value.replace(' ', 'T')}Z`;
	const date = new Date(normalized);
	if (Number.isNaN(date.getTime())) return value;
	return date.toISOString();
}

/** Signs that name one currency. A bare "$" is read as the US dollar, as it always was. */
const SIGN_CURRENCY: Readonly<Record<string, string>> = { '€': 'EUR', '£': 'GBP' };

/** The number reading the import has always used for dollar rows: "$1,000.00" is 1000. */
export function parseDollarNumber(value: string | null | undefined): number | null {
	if (!value) return null;
	const num = Number(value.replace(/[$,]/g, ''));
	return Number.isFinite(num) ? num : null;
}

export type Money = {
	amount: number;
	/** What stood around the number besides a minus sign and brackets: "€", "CA$", "EUR", or "". */
	sign: string;
};

/**
 * Reads an amount written in any currency: "81.50", "€81.50", "CA$1,000.00", "-£5", "(€5.00)",
 * "81.50 EUR". Null when the text is empty or the number is not certain: a decimal comma
 * ("81,50", "1.234,56"), a dot or comma among the signs, or anything else unexpected.
 */
export function readMoney(text: string | null | undefined): Money | null {
	const t = (text ?? '').trim();
	const first = t.search(/\d/);
	if (first < 0) return null;
	let last = t.length - 1;
	while (!/\d/.test(t[last])) last--;
	const before = t.slice(0, first);
	const after = t.slice(last + 1);
	const body = t.slice(first, last + 1);
	if (/[.,]/.test(before) || /[.,]/.test(after)) return null;
	if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(body)) return null;
	const amount = Number(body.replace(/,/g, ''));
	if (!Number.isFinite(amount)) return null;
	const negative = before.includes('-') || (before.includes('(') && after.includes(')'));
	const sign = (before + after).replace(/[-()\s]/g, '');
	return { amount: negative ? -amount : amount, sign };
}

/**
 * The currency of a row's values: the column when it holds a three-letter code; without one, the
 * currency an amount's sign names. 'USD' when nothing says otherwise, as before. Null when the
 * amount carries a sign this does not know and no column names the currency.
 */
export function coinbaseCurrency(row: CsvRow): string | null {
	for (const column of CURRENCY_COLUMNS) {
		const code = (row[column] ?? '').trim().toUpperCase();
		if (/^[A-Z]{3}$/.test(code)) return code;
	}
	const sign = readMoney(row[TOTAL_COLUMN])?.sign ?? '';
	if (sign === '' || sign === '$') return 'USD';
	return SIGN_CURRENCY[sign] ?? null;
}

/** True when the row's values are in a currency other than the US dollar. */
export function isForeignRow(row: CsvRow): boolean {
	const currency = coinbaseCurrency(row);
	return currency !== null && currency !== 'USD';
}

export type CoinbaseValue = {
	value: NativeValue;
	/** The row is in another currency and its amount was read: a stored copy of it can be corrected. */
	convertible: boolean;
};

/**
 * The value fields of a row. `day` is the row's UTC day (YYYY-MM-DD); `rates` is null when the
 * rate file could not be read.
 * - dollars, or no currency that can be told: read as before;
 * - another currency, no amount in the file: no value, as before;
 * - another currency, an amount that cannot be read with certainty: the currency, no value;
 * - another currency and a readable amount: the currency and amount, and the dollar value at that
 *   day's rate, or none when there is no rate.
 */
export function coinbaseValue(row: CsvRow, day: string, rates: RateTable | null): CoinbaseValue {
	const currency = coinbaseCurrency(row);
	const text = row[TOTAL_COLUMN];
	if (currency === null || currency === 'USD') {
		const total = parseDollarNumber(text);
		return { value: { nativeCurrency: 'USD', nativeAmount: total, nativeUsd: total, priceSource: null }, convertible: false };
	}
	if (!(text ?? '').trim()) return { value: nativeValue(undefined, day, rates), convertible: false };
	const money = readMoney(text);
	if (!money) {
		return { value: { nativeCurrency: currency, nativeAmount: null, nativeUsd: null, priceSource: null }, convertible: false };
	}
	return { value: nativeValue({ currency, amount: money.amount }, day, rates), convertible: true };
}
