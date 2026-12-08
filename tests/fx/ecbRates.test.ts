import { describe, expect, it } from 'vitest';
import { ECB_CONVERTIBLE, MAX_LOOKBACK_DAYS, parseEcbHistory, usdPerUnit, usdRateOn } from '@/lib/fx/ecbRates';
import { ecbHistoryXml } from '../helpers/ecbFixture';

/**
 * The European Central Bank's reference rates: reading the history file and turning a day's
 * rates into US dollars per unit of another currency. Every rate here is invented.
 */

const XML = ecbHistoryXml({
	businessDays: 1150,
	overrides: {
		'2024-01-02': { USD: 1.0956, GBP: 0.86645, JPY: 155.68 },
		'2024-01-05': { USD: 1.0921, GBP: 0.8621 },
	},
	closed: ['2024-03-29', '2024-04-01'], // Good Friday and Easter Monday: four closed days in a row
});
const table = parseEcbHistory(XML);

describe('reading the ECB history file', () => {
	it('reads every business day, with the first and the last', () => {
		expect(table.first).toBe('2020-01-01');
		expect(table.days.size).toBe(1148); // 1150 business days, two of them closed
		expect(table.last > '2024-03-01').toBe(true);
		expect(table.days.has('2024-01-06')).toBe(false); // a Saturday
	});

	it('keeps every currency the file quotes, since a Coinbase file can be in any of them', () => {
		const day = table.days.get('2024-01-02')!;
		expect(Object.keys(day).sort()).toEqual(['AUD', 'CAD', 'CHF', 'CZK', 'DKK', 'GBP', 'JPY', 'NOK', 'SEK', 'USD']);
		expect(day.CZK).toBe(25);
	});

	it('refuses a text that is not the file, or a file cut short, so it is never read as "no rates"', () => {
		expect(() => parseEcbHistory('<html>We are experiencing some problems</html>')).toThrow(/0 days/);
		expect(() => parseEcbHistory(ecbHistoryXml({ businessDays: 30 }))).toThrow(/30 days/);
	});

	it('skips a day that has no dollar rate, and a rate that is not a positive number', () => {
		const xml = ecbHistoryXml().replace('<Cube time="2020-01-01"><Cube currency="USD" rate="1.1"/>', '<Cube time="2020-01-01"><Cube currency="USD" rate="0"/>');
		const t = parseEcbHistory(xml);
		expect(t.days.has('2020-01-01')).toBe(false);
		expect(t.first).toBe('2020-01-02');
	});
});

describe('US dollars for one unit of a currency', () => {
	const day = table.days.get('2024-01-02')!;

	it('the euro is the dollar rate itself; another currency goes through the euro', () => {
		expect(usdPerUnit(day, 'EUR')).toBe(1.0956);
		expect(usdPerUnit(day, 'GBP')).toBeCloseTo(1.0956 / 0.86645, 12);
		expect(usdPerUnit(day, 'JPY')).toBeCloseTo(1.0956 / 155.68, 12);
		expect(usdPerUnit(day, 'USD')).toBe(1);
	});

	it('a currency the day does not quote has no rate; one it does quote always has', () => {
		expect(usdPerUnit(day, 'CZK')).toBeCloseTo(1.0956 / 25, 12); // beyond the Kraken list, still kept
		expect(usdPerUnit(day, 'XXX')).toBeNull();
		expect(usdPerUnit({ GBP: 0.85 }, 'GBP')).toBeNull(); // no dollar rate that day
	});

	it('covers every currency the importers treat as money', () => {
		for (const c of ECB_CONVERTIBLE) expect(usdPerUnit(day, c)).toBeGreaterThan(0);
	});
});

describe('the rate for a day', () => {
	it('a business day uses its own rate', () => {
		expect(usdRateOn(table, 'EUR', '2024-01-02')).toEqual({ rate: 1.0956, rateDay: '2024-01-02' });
	});

	it('a weekend uses the Friday before it', () => {
		expect(usdRateOn(table, 'EUR', '2024-01-06')).toEqual({ rate: 1.0921, rateDay: '2024-01-05' });
		expect(usdRateOn(table, 'EUR', '2024-01-07')).toEqual({ rate: 1.0921, rateDay: '2024-01-05' });
	});

	it('Easter, four closed days in a row, uses the Thursday before', () => {
		expect(usdRateOn(table, 'GBP', '2024-04-01')?.rateDay).toBe('2024-03-28');
	});

	it('a day just past the end of the file (today, before the rate is published) uses the last one', () => {
		const next = new Date(Date.parse(`${table.last}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
		expect(usdRateOn(table, 'EUR', next)?.rateDay).toBe(table.last);
	});

	it('no rate: before the file starts, too far past its end, an unknown currency, a malformed day', () => {
		expect(usdRateOn(table, 'EUR', '2019-12-31')).toBeNull();
		const far = new Date(Date.parse(`${table.last}T00:00:00Z`) + (MAX_LOOKBACK_DAYS + 1) * 86_400_000).toISOString().slice(0, 10);
		expect(usdRateOn(table, 'EUR', far)).toBeNull();
		expect(usdRateOn(table, 'XXX', '2024-01-02')).toBeNull();
		expect(usdRateOn(table, 'EUR', '2024-13-45')).toBeNull();
		expect(usdRateOn(table, 'EUR', 'yesterday')).toBeNull();
	});
});
