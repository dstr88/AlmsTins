import { describe, expect, it } from 'vitest';
import { parseEcbHistory } from '@/lib/fx/ecbRates';
import { coinbaseCurrency, coinbaseTimestamp, coinbaseValue, isForeignRow, parseDollarNumber, readMoney, TOTAL_COLUMN } from '@/lib/import/coinbaseFiat';
import { ecbHistoryXml } from '../helpers/ecbFixture';

/**
 * The currency of a Coinbase file's values, and each row's value.
 *
 * Until December 2026 the import never read the file's currency column: a plain 81.50 in a euro
 * file became $81.50, and €81.50 could not be read at all. Every amount and rate here is invented.
 */

const rates = parseEcbHistory(ecbHistoryXml({
	overrides: { '2024-01-02': { USD: 1.0956, GBP: 0.86645, SGD: 1.4567 }, '2024-01-05': { USD: 1.0921 } },
}));

const row = (currency: string | null, total: string, column = 'Price Currency'): Record<string, string> => ({
	Timestamp: '2024-01-02 10:00:00 UTC',
	'Transaction Type': 'Buy',
	Asset: 'BTC',
	'Quantity Transacted': '0.002',
	...(currency === null ? {} : { [column]: currency }),
	[TOTAL_COLUMN]: total,
});

describe('reading an amount written in any currency', () => {
	it('reads a plain number, a sign in front, a code in front, thousands commas and a code behind', () => {
		expect(readMoney('81.50')).toEqual({ amount: 81.5, sign: '' });
		expect(readMoney('€81.50')).toEqual({ amount: 81.5, sign: '€' });
		expect(readMoney('£1,000.00')).toEqual({ amount: 1000, sign: '£' });
		expect(readMoney('CA$12,345.67')).toEqual({ amount: 12345.67, sign: 'CA$' });
		expect(readMoney('81.50 EUR')).toEqual({ amount: 81.5, sign: 'EUR' });
		expect(readMoney('$40000.00')).toEqual({ amount: 40000, sign: '$' });
	});

	it('reads a negative amount, however the minus is written', () => {
		expect(readMoney('-€5.00')?.amount).toBe(-5);
		expect(readMoney('€-5.00')?.amount).toBe(-5);
		expect(readMoney('(€5.00)')?.amount).toBe(-5);
	});

	it('refuses an amount it cannot be sure of, so nothing wrong is stored', () => {
		expect(readMoney('81,50')).toBeNull(); // a decimal comma: 81.50 or 8,150?
		expect(readMoney('€1.234,56')).toBeNull();
		expect(readMoney('1,00')).toBeNull();
		expect(readMoney('.50')).toBeNull();
		expect(readMoney('kr.100')).toBeNull();
		expect(readMoney('1 000,00 €')).toBeNull();
		expect(readMoney('')).toBeNull();
		expect(readMoney('n/a')).toBeNull();
		expect(readMoney(undefined)).toBeNull();
	});

	it('the dollar reading is the one the import always used', () => {
		expect(parseDollarNumber('$1,000.00')).toBe(1000);
		expect(parseDollarNumber('-$5.00')).toBe(-5);
		expect(parseDollarNumber('')).toBeNull();
		expect(parseDollarNumber('€81.50')).toBeNull();
	});
});

describe('the currency of a row', () => {
	it('is the column, under today\'s name or the older one', () => {
		expect(coinbaseCurrency(row('EUR', '81.50'))).toBe('EUR');
		expect(coinbaseCurrency(row('gbp', '£81.50', 'Spot Price Currency'))).toBe('GBP');
		expect(coinbaseCurrency(row('USD', '$81.50'))).toBe('USD');
	});

	it('without a column, a euro or pound sign names it; a dollar sign or no sign is the dollar, as before', () => {
		expect(coinbaseCurrency(row(null, '€81.50'))).toBe('EUR');
		expect(coinbaseCurrency(row('', '£81.50'))).toBe('GBP');
		expect(coinbaseCurrency(row(null, '$81.50'))).toBe('USD');
		expect(coinbaseCurrency(row(null, '81.50'))).toBe('USD');
		expect(coinbaseCurrency(row(null, ''))).toBe('USD');
	});

	it('a sign it does not know, with no column, is no currency at all', () => {
		expect(coinbaseCurrency(row(null, 'CA$81.50'))).toBeNull();
		expect(coinbaseCurrency(row(null, '¥5000'))).toBeNull();
		expect(isForeignRow(row(null, '¥5000'))).toBe(false);
	});

	it('the column wins over the sign', () => {
		expect(coinbaseCurrency(row('CAD', '$81.50'))).toBe('CAD');
		expect(isForeignRow(row('CAD', '$81.50'))).toBe(true);
		expect(isForeignRow(row('USD', '$81.50'))).toBe(false);
	});
});

describe('the value stored on a row', () => {
	it('a dollar row is exactly as before', () => {
		expect(coinbaseValue(row('USD', '$1,000.00'), '2024-01-02', rates)).toEqual({
			value: { nativeCurrency: 'USD', nativeAmount: 1000, nativeUsd: 1000, priceSource: null }, convertible: false,
		});
		expect(coinbaseValue(row('USD', ''), '2024-01-02', null).value).toEqual({ nativeCurrency: 'USD', nativeAmount: null, nativeUsd: null, priceSource: null });
	});

	it('a plain number in a euro file is euros, valued at the day\'s rate, not dollars', () => {
		const { value, convertible } = coinbaseValue(row('EUR', '81.50'), '2024-01-02', rates);
		expect(convertible).toBe(true);
		expect(value.nativeCurrency).toBe('EUR');
		expect(value.nativeAmount).toBe(81.5);
		expect(value.nativeUsd).toBeCloseTo(81.5 * 1.0956, 6);
		expect(value.priceSource).toBe('ecb:reference-rate');
	});

	it('an amount with a currency sign is read, where before it was dropped', () => {
		const { value } = coinbaseValue(row('GBP', '£1,000.00'), '2024-01-02', rates);
		expect(value.nativeCurrency).toBe('GBP');
		expect(value.nativeAmount).toBe(1000);
		expect(value.nativeUsd).toBeCloseTo(1000 * (1.0956 / 0.86645), 5);
	});

	it('a currency beyond the Kraken list is converted too', () => {
		const { value } = coinbaseValue(row('SGD', 'S$200.00'), '2024-01-02', rates);
		expect(value.nativeCurrency).toBe('SGD');
		expect(value.nativeUsd).toBeCloseTo(200 * (1.0956 / 1.4567), 5);
	});

	it('a currency the bank does not publish keeps its currency and amount, with no dollar value', () => {
		const { value, convertible } = coinbaseValue(row('NGN', '150000.00'), '2024-01-02', rates);
		expect(value).toEqual({ nativeCurrency: 'NGN', nativeAmount: 150000, nativeUsd: null, priceSource: null });
		expect(convertible).toBe(true);
	});

	it('no rates at all: the currency and amount, no dollar value', () => {
		expect(coinbaseValue(row('EUR', '€81.50'), '2024-01-02', null).value).toEqual({
			nativeCurrency: 'EUR', nativeAmount: 81.5, nativeUsd: null, priceSource: null,
		});
	});

	it('an amount it cannot be sure of is stored with no value and is never used to correct a row', () => {
		expect(coinbaseValue(row('EUR', '81,50'), '2024-01-02', rates)).toEqual({
			value: { nativeCurrency: 'EUR', nativeAmount: null, nativeUsd: null, priceSource: null }, convertible: false,
		});
	});

	it('a euro row with no amount in the file has no value, as before', () => {
		expect(coinbaseValue(row('EUR', ''), '2024-01-02', rates)).toEqual({
			value: { nativeCurrency: 'USD', nativeAmount: null, nativeUsd: null, priceSource: null }, convertible: false,
		});
	});

	it('the sign of the amount is kept', () => {
		expect(coinbaseValue(row('EUR', '-€10.00'), '2024-01-02', rates).value.nativeUsd).toBeCloseTo(-10.956, 6);
	});
});

describe('the row\'s day', () => {
	it('a time with "UTC" at the end still starts with its day', () => {
		expect(coinbaseTimestamp('2024-01-02 10:00:00 UTC').slice(0, 10)).toBe('2024-01-02');
		expect(coinbaseTimestamp('2024-01-02T10:00:00Z')).toBe('2024-01-02T10:00:00.000Z');
		expect(coinbaseTimestamp('')).toBe('');
	});
});
