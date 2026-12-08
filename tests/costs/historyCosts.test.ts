import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [] }), batch: async () => [] } }));
import { COST_ROW_CATEGORY, mapImportRow, withCosts, type HistoryRow } from '@/lib/historyRows';
import type { TransactionCost } from '@/lib/costs/rules';

/**
 * Where History shows a cost (withCosts in src/lib/historyRows.ts): in the Fee column of the
 * movement it was charged for, or as a row of its own when it belongs to none. Every amount and id
 * here is invented.
 */

const cost = (over: Partial<TransactionCost>): TransactionCost => ({
	id: 'c1', source: 'kraken', accountId: 'acct', parentType: 'import', parentId: 'row-buy', assetSymbol: 'USD', amount: 0.26,
	timestampUtc: '2024-01-03T12:00:00.000Z', usdValue: 0.26, usdSource: 'usd', charged: 'on_top', reference: 'L1', kind: 'trade', ...over,
});

const imported = (over: Record<string, unknown>): HistoryRow => mapImportRow({
	id: 'row-buy', source: 'kraken', account_id: 'acct', timestamp_utc: '2024-01-03T12:00:00.000Z', asset_symbol: 'BTC', currency: 'BTC',
	amount: 0.0022, direction: 'in', native_usd: 100, kind: 'trade', ...over,
});

describe('a cost charged for a movement', () => {
	it('fills that row\'s Fee and Fee asset, and changes nothing else on it', () => {
		const row = imported({});
		const [shown] = withCosts([row], [cost({})]);
		expect(shown).toEqual({ ...row, fee: '0.26', feeAsset: 'USD' });
		expect(shown.amount).toBe('0.0022');
		expect(shown.usdValue).toBe('100');
	});

	it('shows a coin fee in the coin', () => {
		const row = imported({ id: 'row-out', amount: -0.004, direction: 'out', native_usd: null, kind: 'withdrawal' });
		const [shown] = withCosts([row], [cost({ parentId: 'row-out', assetSymbol: 'BTC', amount: 0.0001, usdValue: null })]);
		expect(shown).toMatchObject({ fee: '0.0001', feeAsset: 'BTC', amount: '0.004', direction: 'out' });
	});

	it('leaves a row that carries its own fee as it is', () => {
		const row = imported({ fee_usd: 1.5 });
		expect(withCosts([row], [cost({})])[0]).toMatchObject({ fee: '1.5', feeAsset: 'USD' });
	});

	it('does not touch an on-chain row with the same id', () => {
		const onchain: HistoryRow = { ...imported({}), origin: 'onchain' };
		expect(withCosts([onchain], [cost({})])[0]).toEqual(onchain);
	});
});

describe('a cost that belongs to no movement', () => {
	const alone = cost({ id: 'roll', parentId: null, parentType: null, assetSymbol: 'BTC', amount: 0.00001, usdValue: null, timestampUtc: '2024-01-06T12:00:00.000Z', kind: 'rollover' });

	it('is a row of its own: out, its amount and coin, category fee', () => {
		const rows = withCosts([], [alone]);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			origin: 'import', id: 'cost:roll', source: 'kraken', direction: 'out', asset: 'BTC', amount: '0.00001', usdValue: '',
			fee: '', feeAsset: '', category: COST_ROW_CATEGORY, notes: 'rollover', date: '2024-01-06 12:00:00', failed: false,
		});
		expect(rows[0].ref).toEqual({ kind: 'account', source: 'kraken', accountId: 'acct' });
	});

	it('follows the year and the exchange account asked for', () => {
		expect(withCosts([], [alone], { year: 2024 })).toHaveLength(1);
		expect(withCosts([], [alone], { year: 2023 })).toHaveLength(0);
		expect(withCosts([], [alone], { wallet: { id: 'w1', address: 'cex:kraken:acct' } })).toHaveLength(1);
		expect(withCosts([], [alone], { wallet: { id: 'w2', address: 'cex:kraken:other' } })).toHaveLength(0);
	});

	it('is not shown for one on-chain wallet or one counterparty', () => {
		expect(withCosts([], [alone], { wallet: { id: 'w3', address: '0x' + 'a'.repeat(40) } })).toHaveLength(0);
		expect(withCosts([], [alone], { counterparty: '0x' + 'b'.repeat(40) })).toHaveLength(0);
	});

	it('a cost with a movement is never a row of its own', () => {
		expect(withCosts([], [cost({})])).toEqual([]);
	});
});
