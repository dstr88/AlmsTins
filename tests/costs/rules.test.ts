import { describe, expect, it } from 'vitest';
import {
	coinCostsOut, costWithMoneyCosts, feeByParent, holdingRowsWithCosts, isMoneyCost, moneyCostUsdByParent,
	proceedsAfterMoneyCosts, type HoldingRowLike, type TransactionCost,
} from '@/lib/costs/rules';
import { computeHoldings } from '@/lib/exchangeHoldings';

/**
 * What a transaction cost does (src/lib/costs/rules.ts). The movement is never changed: a cost
 * charged on top in a coin is that coin leaving, a cost charged on top in money makes a buy cost
 * more and a sale bring in less, and a cost included in the price changes nothing. Every amount
 * and id here is invented.
 */

const cost = (over: Partial<TransactionCost>): TransactionCost => ({
	id: 'c1', source: 'kraken', accountId: 'acct', parentType: 'import', parentId: 'row-buy', assetSymbol: 'USD', amount: 0.26,
	timestampUtc: '2024-03-01T10:00:00.000Z', usdValue: 0.26, usdSource: 'usd', charged: 'on_top', reference: 'L1', kind: 'trade', ...over,
});

const row = (over: Partial<HoldingRowLike>): HoldingRowLike => ({
	id: 'row-buy', timestamp_utc: '2024-03-01T10:00:00.000Z', asset_symbol: 'BTC', direction: 'in', currency: 'BTC', amount: 0.5,
	to_currency: null, to_amount: null, native_usd: 30000, kind: 'trade', description: 'trade', ...over,
});

describe('which costs count, and how', () => {
	it('tells a currency from a coin', () => {
		expect(isMoneyCost({ assetSymbol: 'usd' })).toBe(true);
		expect(isMoneyCost({ assetSymbol: 'EUR' })).toBe(true);
		expect(isMoneyCost({ assetSymbol: 'BTC' })).toBe(false);
		expect(isMoneyCost({ assetSymbol: 'USDC' })).toBe(false);
	});

	it('a coin charged on top leaves; money and included costs do not', () => {
		const costs = [
			cost({ id: 'a', assetSymbol: 'BTC', amount: 0.0002, usdValue: null }),
			cost({ id: 'b', assetSymbol: 'USD' }),
			cost({ id: 'c', assetSymbol: 'ETH', amount: 0.01, charged: 'included' }),
		];
		expect(coinCostsOut(costs).map((c) => c.id)).toEqual(['a']);
	});

	it('adds up the money charged on top of each movement, and nothing else', () => {
		const costs = [
			cost({ id: 'a', usdValue: 0.26 }),
			cost({ id: 'b', usdValue: 0.1 }),
			cost({ id: 'c', parentId: 'row-sell', usdValue: 1.5 }),
			cost({ id: 'd', assetSymbol: 'EUR', usdValue: null }), // no rate: no value, so nothing to add
			cost({ id: 'e', assetSymbol: 'BTC', usdValue: 12 }), // a coin: its own amount out, not money on the buy
			cost({ id: 'f', charged: 'included', usdValue: 9 }), // already in the price
			cost({ id: 'g', parentId: null, parentType: null, usdValue: 4 }), // belongs to no movement
		];
		const byParent = moneyCostUsdByParent(costs);
		expect(byParent.get('row-buy')).toBeCloseTo(0.36, 10);
		expect(byParent.get('row-sell')).toBe(1.5);
		expect(byParent.size).toBe(2);
	});

	it('a buy costs more, a sale brings in less, and a missing value stays missing', () => {
		expect(costWithMoneyCosts(100, 0.26)).toBeCloseTo(100.26, 10);
		expect(proceedsAfterMoneyCosts(100, 0.26)).toBeCloseTo(99.74, 10);
		expect(proceedsAfterMoneyCosts(0.1, 0.26)).toBe(0);
		expect(costWithMoneyCosts(null, 0.26)).toBeNull();
		expect(proceedsAfterMoneyCosts(null, 0.26)).toBeNull();
	});
});

describe('the exchange balance', () => {
	it('subtracts a fee paid in a coin and leaves the stored rows as they were', () => {
		const rows = [
			row({}),
			row({ id: 'row-out', timestamp_utc: '2024-03-02T10:00:00.000Z', direction: 'out', amount: -0.2, native_usd: null, kind: 'withdrawal' }),
		];
		const before = JSON.stringify(rows);
		const costs = [cost({ id: 'fee', parentId: 'row-out', assetSymbol: 'BTC', amount: 0.0002, usdValue: null, timestampUtc: '2024-03-02T10:00:00.000Z' })];

		const without = computeHoldings(rows as never).find((h) => h.symbol === 'BTC');
		const withCosts = computeHoldings(holdingRowsWithCosts(rows, costs) as never).find((h) => h.symbol === 'BTC');
		expect(without?.balance).toBeCloseTo(0.3, 10);
		expect(withCosts?.balance).toBeCloseTo(0.2998, 10);
		expect(JSON.stringify(rows)).toBe(before);
	});

	it('adds the money charged on top of a buy to what the buy cost', () => {
		const rows = [row({})];
		const held = computeHoldings(holdingRowsWithCosts(rows, [cost({ usdValue: 78 })]) as never).find((h) => h.symbol === 'BTC');
		expect(held?.balance).toBe(0.5);
		expect(held?.costBasis).toBeCloseTo(30078, 6);
		expect(rows[0].native_usd).toBe(30000);
	});

	it('changes nothing for a cost included in the price, or when there are no costs', () => {
		const rows = [row({})];
		expect(holdingRowsWithCosts(rows, [])).toEqual(rows);
		const included = [cost({ charged: 'included', usdValue: 78 }), cost({ id: 'x', charged: 'included', assetSymbol: 'BTC', amount: 0.1 })];
		expect(holdingRowsWithCosts(rows, included)).toEqual(rows);
	});

	it('puts a cost after the movement of the same moment', () => {
		const rows = [row({ timestamp_utc: '2024-03-02T10:00:00.000Z' })];
		const out = holdingRowsWithCosts(rows, [cost({ assetSymbol: 'BTC', amount: 0.0001, timestampUtc: '2024-03-02T10:00:00.000Z' })]);
		expect(out.map((r) => r.direction)).toEqual(['in', 'out']);
		expect(out[1].amount).toBe(-0.0001);
	});
});

describe('the Fee column', () => {
	it('shows the cost in its own coin or currency, adding two of the same', () => {
		const fees = feeByParent([
			cost({ id: 'a', amount: 0.26 }),
			cost({ id: 'b', amount: 0.1 }),
			cost({ id: 'c', parentId: 'row-out', assetSymbol: 'BTC', amount: 0.0002 }),
			cost({ id: 'd', parentId: null, parentType: null }),
		]);
		expect(fees.get('row-buy')).toEqual({ amount: expect.closeTo(0.36, 10), asset: 'USD' });
		expect(fees.get('row-out')).toEqual({ amount: 0.0002, asset: 'BTC' });
		expect(fees.size).toBe(2);
	});

	it('keeps the first when one movement has costs in two different ones', () => {
		const fees = feeByParent([
			cost({ id: 'late', assetSymbol: 'BTC', amount: 0.0001, timestampUtc: '2024-03-01T10:00:05.000Z' }),
			cost({ id: 'early', assetSymbol: 'USD', amount: 0.26, timestampUtc: '2024-03-01T10:00:00.000Z' }),
		]);
		expect(fees.get('row-buy')).toEqual({ amount: 0.26, asset: 'USD' });
	});
});
