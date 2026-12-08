import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What costs do to cost basis (rebuildAssetLifecycles in src/lib/lifecycle.ts).
 *
 * A movement's own event keeps the movement's amount and value. A cost reaches cost basis in two
 * ways only: money charged on top of a buy is added to what the buy cost in the asset's average,
 * and a coin charged on top is an event of its own, out, so the quantity the books say is held
 * goes down by it.
 *
 * Hermetic: the database is a stub that hands back the rows below and records what the rebuild
 * writes. Every amount and id is invented.
 */

type Stmt = { sql: string; args: unknown[] };

const state = vi.hoisted(() => ({
	imports: [] as Array<Record<string, unknown>>,
	costs: [] as Array<Record<string, unknown>>,
	batches: [] as Array<Array<{ sql: string; args: unknown[] }>>,
}));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: { sql: string; args?: unknown[] }) => {
			if (/costs:list/.test(stmt.sql)) return { rows: state.costs };
			if (/FROM import_transactions/.test(stmt.sql)) return { rows: state.imports };
			if (/AS orphans/.test(stmt.sql)) return { rows: [{ orphans: 0 }] };
			return { rows: [] };
		},
		batch: async (stmts: Array<{ sql: string; args?: unknown[] }>) => {
			state.batches.push(stmts.map((s) => ({ sql: s.sql, args: s.args ?? [] })));
			return stmts.map(() => ({ rows: [] }));
		},
	},
}));
vi.mock('@/lib/cacheLock', () => ({
	acquireLock: async (key: string) => ({ key, token: 'tok', expiresAt: 0 }),
	releaseLock: async () => {},
	tryAcquireLock: async () => true,
}));

import { rebuildAssetLifecycles } from '@/lib/lifecycle';

const TENANT = 'tenant-costs';

const importRow = (over: Record<string, unknown>) => ({
	id: 'buy', asset_symbol: 'BTC', currency: 'BTC', amount: 0.5, to_currency: null, to_amount: null, native_usd: 30000,
	timestamp_utc: '2024-03-01T10:00:00.000Z', direction: 'in', tx_hash: null, exchange_withdrawal_id: null, description: 'trade', kind: 'trade', category: null, ...over,
});
const costRow = (over: Record<string, unknown>) => ({
	id: 'c1', source: 'kraken', account_id: 'acct', parent_type: 'import', parent_id: 'buy', asset_symbol: 'USD', amount: 78,
	timestamp_utc: '2024-03-01T10:00:00.000Z', usd_value: 78, usd_source: 'usd', charged: 'on_top', reference: 'L1', kind: 'trade', ...over,
});

/** The rows one multi-row INSERT wrote, as objects keyed by its column list. */
function written(table: string, columns: string[], perRow: number): Array<Record<string, unknown>> {
	const out: Array<Record<string, unknown>> = [];
	for (const st of state.batches.flat() as Stmt[]) {
		if (!new RegExp(`INSERT INTO ${table}\\b`).test(st.sql)) continue;
		for (let i = 0; i < st.args.length; i += perRow) {
			out.push(Object.fromEntries(columns.map((c, j) => [c, st.args[i + j]])));
		}
	}
	return out;
}
const groups = () => written('asset_lifecycle_groups', ['id', 'tenant_id', 'asset_symbol', 'total_quantity', 'weighted_avg_cost_usd', 'latest_acquired_at'], 6);
const events = () => written('asset_lifecycle_events', [
	'id', 'tenant_id', 'group_id', 'source_type', 'source_id', 'timestamp_utc', 'direction', 'amount', 'native_usd', 'tx_hash',
	'exchange_withdrawal_id', 'transaction_class', 'linked_transfer', 'confidence', 'contract_address',
], 15);

beforeEach(() => {
	state.imports = [];
	state.costs = [];
	state.batches = [];
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'info').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('money charged on top of a buy', () => {
	it('is in the average cost, and the buy\'s own event keeps the buy\'s value', async () => {
		state.imports = [importRow({})];
		state.costs = [costRow({})];
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });

		const btc = groups().find((g) => g.asset_symbol === 'BTC');
		expect(btc?.total_quantity).toBe(0.5);
		expect(btc?.weighted_avg_cost_usd).toBeCloseTo(30078 / 0.5, 6);

		const all = events();
		expect(all).toHaveLength(1);
		expect(all[0]).toMatchObject({ source_type: 'import', source_id: 'buy', direction: 'in', amount: 0.5, native_usd: 30000 });
	});

	it('without the cost the average is the buy alone', async () => {
		state.imports = [importRow({})];
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });
		expect(groups().find((g) => g.asset_symbol === 'BTC')?.weighted_avg_cost_usd).toBeCloseTo(60000, 6);
	});

	it('a cost included in the price, or with no dollar value, changes nothing', async () => {
		state.imports = [importRow({})];
		state.costs = [costRow({ charged: 'included' }), costRow({ id: 'c2', asset_symbol: 'EUR', usd_value: null })];
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });
		expect(groups().find((g) => g.asset_symbol === 'BTC')?.weighted_avg_cost_usd).toBeCloseTo(60000, 6);
		expect(events()).toHaveLength(1);
	});
});

describe('a coin charged on top', () => {
	it('is an event of its own, out, in that coin\'s group', async () => {
		state.imports = [
			importRow({}),
			importRow({ id: 'out', amount: -0.2, native_usd: null, direction: 'out', description: 'withdrawal', kind: 'withdrawal', timestamp_utc: '2024-03-02T10:00:00.000Z' }),
		];
		state.costs = [costRow({ id: 'fee', parent_id: 'out', asset_symbol: 'BTC', amount: 0.0002, usd_value: null, usd_source: null, timestamp_utc: '2024-03-02T10:00:00.000Z', kind: 'withdrawal' })];
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });

		const btc = groups().find((g) => g.asset_symbol === 'BTC');
		const all = events();
		expect(all).toHaveLength(3);
		const fee = all.find((e) => e.source_type === 'cost');
		expect(fee).toMatchObject({
			source_id: 'fee', group_id: btc?.id, direction: 'out', amount: 0.0002, native_usd: null, transaction_class: 'transaction_cost',
			linked_transfer: 0, timestamp_utc: '2024-03-02T10:00:00.000Z',
		});
		// The movement it was charged for is as the file wrote it.
		expect(all.find((e) => e.source_id === 'out')).toMatchObject({ source_type: 'import', direction: 'out', amount: 0.2 });
		// The average cost is not touched by a coin leaving.
		expect(btc?.weighted_avg_cost_usd).toBeCloseTo(60000, 6);
	});

	it('carries its dollar value when it has one', async () => {
		state.imports = [importRow({})];
		state.costs = [costRow({ id: 'fee', asset_symbol: 'BTC', amount: 0.00002, usd_value: 1.2, usd_source: 'trade:price' })];
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });
		expect(events().find((e) => e.source_type === 'cost')).toMatchObject({ amount: 0.00002, native_usd: 1.2 });
	});

	it('a coin cost included in the price is not an event', async () => {
		state.imports = [importRow({})];
		state.costs = [costRow({ id: 'fee', asset_symbol: 'BTC', amount: 0.01, charged: 'included' })];
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });
		expect(events().some((e) => e.source_type === 'cost')).toBe(false);
	});
});
