/**
 * computeLedger with transaction costs: a fee reaches the yearly figures once.
 *
 * A fee paid in a coin has a lifecycle event of its own (source_type 'cost'), which the cost-basis
 * tables need for the quantity held. The lot ledger must not read that event AND apply the cost
 * itself, or the coin would leave twice. The database is mocked; every amount and id is invented.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { computeLedger, ledgerMemo } from '../../src/lib/tax/computeLedger';
import { db } from '../../src/lib/db';

vi.mock('../../src/lib/db', () => ({ db: { execute: vi.fn() } }));
const mockExecute = db.execute as ReturnType<typeof vi.fn>;

const TENANT = 'tenant-ledger-costs';
const WALLET = 'cex:kraken:acct-1';

const base = { asset_symbol: 'BTC', group_id: 'g', tx_hash: null, source_type: 'import', import_source: 'kraken', import_account_id: 'acct-1' };
const lifecycleRows = [
	{ ...base, direction: 'in', amount: 1, native_usd: 20_000, timestamp_utc: '2023-01-10T10:00:00Z', transaction_class: 'owned_acquisition', source_id: 'buy', import_kind: 'trade' },
	{ ...base, direction: 'out', amount: 0.5, native_usd: 30_000, timestamp_utc: '2024-06-01T10:00:00Z', transaction_class: 'other', source_id: 'sell', import_kind: 'trade' },
	// The coin fee's own lifecycle event, as the rebuild writes it.
	{ asset_symbol: 'BTC', group_id: 'g', tx_hash: null, source_type: 'cost', direction: 'out', amount: 0.01, native_usd: 600, timestamp_utc: '2024-06-01T10:00:00Z', transaction_class: 'transaction_cost', source_id: 'fee-coin' },
];
const costRows = [
	{ id: 'fee-buy', source: 'kraken', account_id: 'acct-1', parent_type: 'import', parent_id: 'buy', asset_symbol: 'USD', amount: 30, timestamp_utc: '2023-01-10T10:00:00Z', usd_value: 30, usd_source: 'usd', charged: 'on_top', reference: 'L1', kind: 'trade' },
	{ id: 'fee-sell', source: 'kraken', account_id: 'acct-1', parent_type: 'import', parent_id: 'sell', asset_symbol: 'USD', amount: 45, timestamp_utc: '2024-06-01T10:00:00Z', usd_value: 45, usd_source: 'usd', charged: 'on_top', reference: 'L3', kind: 'trade' },
	{ id: 'fee-coin', source: 'kraken', account_id: 'acct-1', parent_type: 'import', parent_id: 'sell', asset_symbol: 'BTC', amount: 0.01, timestamp_utc: '2024-06-01T10:00:00Z', usd_value: 600, usd_source: 'trade:price', charged: 'on_top', reference: 'L4', kind: 'trade' },
];

function setup(costs: object[]) {
	mockExecute.mockImplementation((arg: { sql?: string } | string) => {
		const sql = typeof arg === 'string' ? arg : arg.sql ?? '';
		if (sql.includes('LEFT JOIN asset_lifecycle_groups')) return Promise.resolve({ rows: lifecycleRows });
		if (sql.includes('/* costs:list */')) return Promise.resolve({ rows: costs });
		return Promise.resolve({ rows: [] });
	});
}

beforeEach(() => {
	vi.resetAllMocks();
	ledgerMemo.enabled = false;
});
afterEach(() => {
	ledgerMemo.enabled = process.env.NODE_ENV !== 'test';
});

describe('computeLedger applies each cost once', () => {
	it('the coin fee leaves the lots once, not once as an event and again as a cost', async () => {
		setup(costRows);
		const { result, refs } = await computeLedger(TENANT, 'lifecycle');
		const feeSlices = result.slices.filter((s) => s.sourceRef === 'cost:fee-coin');
		expect(feeSlices).toHaveLength(1);
		expect(feeSlices[0]).toMatchObject({ qty: 0.01, proceeds: 600, wallet: WALLET });
		expect(refs.get('cost:fee-coin')).toMatchObject({ sourceType: 'cost', sourceId: 'fee-coin' });
		// 1 bought, 0.5 sold, 0.01 paid as a fee: 0.49 left.
		const last = result.snapshots[result.snapshots.length - 1];
		expect(last.lots.reduce((a, l) => a + l.qty, 0)).toBeCloseTo(0.49, 10);
		expect(result.unmatched).toEqual([]);
	});

	it('the money fees are in the buy\'s cost and off the sale\'s proceeds', async () => {
		setup(costRows);
		const { result } = await computeLedger(TENANT, 'lifecycle');
		const sale = result.slices.find((s) => s.sourceRef === 'sell');
		// Half of a buy that cost 20,030, sold for 30,000 less 45.
		expect(sale).toMatchObject({ qty: 0.5, cost: 10_015, proceeds: 29_955, gain: 19_940 });
	});

	it('reads the costs of this tenant only', async () => {
		setup(costRows);
		await computeLedger(TENANT, 'lifecycle');
		const q = mockExecute.mock.calls.map(([a]) => a as { sql: string; args?: unknown[] }).find((a) => a.sql?.includes('/* costs:list */'));
		expect(q?.sql).toMatch(/WHERE tenant_id = \?/);
		expect(q?.args).toEqual([TENANT]);
	});

	it('with no costs stored, a leftover cost event is still not read as a sale', async () => {
		setup([]);
		const { result } = await computeLedger(TENANT, 'lifecycle');
		expect(result.slices.map((s) => s.sourceRef)).toEqual(['sell']);
		expect(result.slices[0]).toMatchObject({ cost: 10_000, proceeds: 30_000, gain: 20_000 });
	});
});
