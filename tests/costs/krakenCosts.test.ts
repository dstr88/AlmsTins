import { describe, expect, it } from 'vitest';
import { hasForeignFee, isStoredKrakenRow, krakenCosts, TRADE_PRICE_SOURCE, USD_SOURCE, type KrakenLedgerRow } from '@/lib/costs/krakenCosts';
import { fiatLegsByRefid } from '@/lib/import/krakenFiat';
import { ECB_SOURCE, parseEcbHistory } from '@/lib/fx/ecbRates';
import { ecbHistoryXml } from '../helpers/ecbFixture';

/**
 * The costs in a Kraken ledger file (src/lib/costs/krakenCosts.ts). Kraken's rule is new balance =
 * old balance + amount - fee, so a fee is always on top of the row's amount and in the row's own
 * coin or currency. Every row, amount and rate here is invented.
 */

const FIAT = new Set(['USD', 'EUR', 'GBP']);
const isFiat = (s: string) => FIAT.has(s);

const row = (txid: string, refid: string, type: string, symbol: string, amount: number | null, fee: number | null, time = '2024-01-02T10:00:00.000Z'): KrakenLedgerRow => ({
	txid, refid, time, type, asset: symbol === 'BTC' ? 'XXBT' : symbol === 'USD' ? 'ZUSD' : symbol === 'EUR' ? 'ZEUR' : symbol, symbol, amount, fee,
});

const run = (rows: KrakenLedgerRow[], rates: ReturnType<typeof parseEcbHistory> | null = null) =>
	krakenCosts(rows, { isFiat, fiatLegs: fiatLegsByRefid(rows, isFiat), rates });

describe('which movement a Kraken fee belongs to', () => {
	it('a fee on the money side of a trade belongs to the coin side', () => {
		const money = row('L1', 'R1', 'trade', 'USD', -100, 0.26);
		const coin = row('L2', 'R1', 'trade', 'BTC', 0.0022, 0);
		const { costs } = run([money, coin]);
		expect(costs).toHaveLength(1);
		expect(costs[0].row).toBe(money);
		expect(costs[0].parent).toBe(coin);
		expect(costs[0]).toMatchObject({ assetSymbol: 'USD', amount: 0.26, usdValue: 0.26, usdSource: USD_SOURCE, charged: 'on_top', kind: 'trade', reference: 'L1' });
	});

	it('a fee on a stored coin row belongs to that row', () => {
		const out = row('L3', 'R2', 'withdrawal', 'BTC', -0.5, 0.0002);
		const { costs } = run([out]);
		expect(costs[0].parent).toBe(out);
		// The file gives a withdrawal no price, so the fee has none either.
		expect(costs[0]).toMatchObject({ assetSymbol: 'BTC', amount: 0.0002, usdValue: null, usdSource: null });
	});

	it('a fee on a cash row that is not a trade belongs to no movement', () => {
		const { costs } = run([row('L4', 'R3', 'withdrawal', 'USD', -500, 5)]);
		expect(costs[0].parent).toBeNull();
		expect(costs[0]).toMatchObject({ assetSymbol: 'USD', amount: 5, usdValue: 5, usdSource: USD_SOURCE });
	});

	it('a row with a fee and no amount is a cost on its own', () => {
		const { costs } = run([row('L5', 'R4', 'rollover', 'BTC', 0, 0.00001), row('L6', 'R5', 'rollover', 'USD', null, 0.12)]);
		expect(costs.map((c) => c.parent)).toEqual([null, null]);
		expect(costs.map((c) => c.assetSymbol)).toEqual(['BTC', 'USD']);
	});

	it('a trade with two coin sides and a money row names no movement for the money fee', () => {
		const rows = [row('L1', 'R1', 'trade', 'USD', -100, 0.26), row('L2', 'R1', 'trade', 'BTC', 0.001, 0), row('L3', 'R1', 'trade', 'ETH', 0.01, 0)];
		expect(run(rows).costs[0].parent).toBeNull();
	});

	it('each side of a coin-for-coin trade carries its own fee', () => {
		const sold = row('L1', 'R1', 'trade', 'ETH', -1, 0);
		const bought = row('L2', 'R1', 'trade', 'BTC', 0.05, 0.0001);
		const { costs } = run([sold, bought]);
		expect(costs).toHaveLength(1);
		expect(costs[0].parent).toBe(bought);
		expect(costs[0].usdValue).toBeNull(); // no money side: no price in the file
	});
});

describe('what a Kraken fee is worth in dollars', () => {
	it('a coin fee on a trade paid in money takes the trade\'s own price', () => {
		const rows = [row('L1', 'R1', 'trade', 'USD', -100, 0), row('L2', 'R1', 'trade', 'BTC', 0.002, 0.00002)];
		const { costs } = run(rows);
		// 100 dollars for 0.002 BTC is 50,000 a coin; 0.00002 BTC is 1 dollar.
		expect(costs[0]).toMatchObject({ assetSymbol: 'BTC', amount: 0.00002, usdValue: 1, usdSource: TRADE_PRICE_SOURCE });
	});

	it('a fee in another currency is converted at the day\'s rate, and has no value without one', () => {
		const rates = parseEcbHistory(ecbHistoryXml({ overrides: { '2024-01-02': { USD: 1.1 } } }));
		const rows = [row('L1', 'R1', 'trade', 'EUR', -1000, 1.6), row('L2', 'R1', 'trade', 'BTC', 0.025, 0)];
		expect(hasForeignFee(rows, isFiat)).toBe(true);
		const withRate = run(rows, rates).costs[0];
		expect(withRate).toMatchObject({ assetSymbol: 'EUR', amount: 1.6, usdSource: ECB_SOURCE });
		expect(withRate.usdValue).toBeCloseTo(1.76, 6);
		expect(run(rows, null).costs[0]).toMatchObject({ assetSymbol: 'EUR', amount: 1.6, usdValue: null, usdSource: null });
	});

	it('a dollar fee needs no rate', () => {
		expect(hasForeignFee([row('L1', 'R1', 'trade', 'USD', -100, 0.26)], isFiat)).toBe(false);
	});
});

describe('what is left out', () => {
	it('a zero or missing fee is no cost; a fee below zero is counted and left out', () => {
		const { costs, negativeFees } = run([
			row('L1', 'R1', 'deposit', 'BTC', 1, 0),
			row('L2', 'R2', 'deposit', 'BTC', 1, null),
			row('L3', 'R3', 'trade', 'BTC', 1, -0.0001),
		]);
		expect(costs).toEqual([]);
		expect(negativeFees).toBe(1);
	});

	it('names the same cost the same way every time', () => {
		const rows = [row('L1', 'R1', 'trade', 'USD', -100, 0.26), row('L2', 'R1', 'trade', 'BTC', 0.0022, 0)];
		expect(run(rows).costs[0].fingerprintParts).toEqual(run([...rows].reverse()).costs[0].fingerprintParts);
		expect(run(rows).costs[0].fingerprintParts).toEqual(['kraken', 'L1', 'R1', '2024-01-02T10:00:00.000Z', 'ZUSD', '0.26']);
	});

	it('agrees with the import on which rows are movements', () => {
		expect(isStoredKrakenRow(row('a', 'r', 'trade', 'BTC', 0.1, 0), isFiat)).toBe(true);
		expect(isStoredKrakenRow(row('a', 'r', 'trade', 'USD', -100, 0), isFiat)).toBe(false);
		expect(isStoredKrakenRow(row('a', 'r', 'rollover', 'BTC', 0, 0.1), isFiat)).toBe(false);
		expect(isStoredKrakenRow(row('a', 'r', 'rollover', 'BTC', null, 0.1), isFiat)).toBe(false);
	});
});
