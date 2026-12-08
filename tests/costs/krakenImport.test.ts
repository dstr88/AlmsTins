import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The Kraken import stores each fee as a transaction cost of its own.
 *
 * Until Dec 8, 2026 the import read the fee column and dropped it. Now each fee is one row of
 * transaction_costs, tied to the movement it was charged for. The movement rows are exactly what
 * they were: the same amount, the same value, nothing folded in. Importing a file again stores no
 * cost twice, and gives the rows of an earlier import the costs they never had.
 *
 * The database is an in-memory fake that applies the same conflict rules as the statements. Every
 * amount and id is invented.
 */

const TENANT = 'tenant-kraken-costs';
const ACCT = 'acct-kraken-costs';

type Row = Record<string, string | number | null>;

const state = vi.hoisted(() => ({
	rows: new Map<string, Record<string, string | number | null>>(),
	raw: new Set<string>(),
	costs: new Map<string, Record<string, string | number | null>>(),
	costStatements: [] as Array<{ sql: string; args: unknown[] }>,
	costsEnabled: true,
	rebuilds: 0,
}));

vi.mock('@/lib/db', () => {
	const run = (sql: string, args: unknown[]) => {
		if (/information_schema/i.test(sql)) return { rows: [{ name: 'import_transactions' }, { name: 'price_source' }], rowsAffected: 0 };
		if (/FROM exchange_accounts/i.test(sql)) return { rows: [{ id: ACCT }], rowsAffected: 0 };
		if (/INSERT INTO import_raw_rows/i.test(sql)) {
			const hash = String(args[6]);
			if (state.raw.has(hash)) return { rows: [], rowsAffected: 0 };
			state.raw.add(hash);
			return { rows: [], rowsAffected: 1 };
		}
		if (/INSERT INTO import_transactions/i.test(sql)) {
			const hash = String(args[23]);
			if (state.rows.has(hash)) return { rows: [], rowsAffected: 0 };
			state.rows.set(hash, {
				id: args[0] as string, tenant_id: args[1] as string, source: args[2] as string, account_id: args[3] as string,
				import_batch_id: args[5] as string, timestamp_utc: args[6] as string, currency: args[8] as string, amount: args[9] as number,
				native_currency: args[12] as string, native_amount: args[13] as number | null, native_usd: args[14] as number | null,
				fee_usd: args[15] as number | null, kind: args[16] as string, direction: args[18] as string, asset_symbol: args[19] as string, row_hash: hash,
			});
			return { rows: [], rowsAffected: 1 };
		}
		if (/costs:kraken-parents/.test(sql)) {
			const [tenant, account, ...hashes] = args as string[];
			const found = hashes.map((h) => state.rows.get(h)).filter((r): r is Row => !!r && r.tenant_id === tenant && r.account_id === account);
			return { rows: found.map((r) => ({ id: r.id, row_hash: r.row_hash, import_batch_id: r.import_batch_id })), rowsAffected: 0 };
		}
		if (/transaction_costs/.test(sql)) {
			if (!state.costsEnabled) throw new Error('relation "transaction_costs" does not exist');
			state.costStatements.push({ sql, args });
			if (/^\s*CREATE/i.test(sql)) return { rows: [], rowsAffected: 0 };
			if (/INSERT INTO transaction_costs/i.test(sql)) {
				const [id, tenant, source, account, batch, parentType, parentId, asset, amount, at, usd, usdSource, charged, reference, kind, fingerprint] = args as Array<string | number | null>;
				const key = `${tenant}|${fingerprint}`;
				if (state.costs.has(key)) return { rows: [], rowsAffected: 0 };
				state.costs.set(key, {
					id, tenant_id: tenant, source, account_id: account, import_batch_id: batch, parent_type: parentType, parent_id: parentId, asset_symbol: asset,
					amount, timestamp_utc: at, usd_value: usd, usd_source: usdSource, charged, reference, kind, fingerprint,
				});
				return { rows: [], rowsAffected: 1 };
			}
		}
		return { rows: [], rowsAffected: 0 };
	};
	return {
		db: {
			execute: async (stmt: string | { sql: string; args?: unknown[] }) =>
				typeof stmt === 'string' ? run(stmt, []) : run(stmt.sql, stmt.args ?? []),
			batch: async (stmts: Array<{ sql: string; args?: unknown[] }>) => stmts.map((s) => run(s.sql, s.args ?? [])),
		},
	};
});
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => ({ tenantId: TENANT, isDemo: false }) }));
vi.mock('@/lib/cexSnapshot', () => ({ snapshotCexAccount: vi.fn(async () => {}) }));
vi.mock('@/lib/transferMatcher', () => ({ runTransferMatching: vi.fn(async () => {}) }));
vi.mock('@/lib/autoClassify', () => ({ autoClassifyOwnWalletTransfers: vi.fn(async () => 0) }));
vi.mock('@/lib/activityLog', () => ({ logActivity: vi.fn() }));
vi.mock('@/lib/lifecycle', () => ({ rebuildAssetLifecycles: vi.fn(async () => { state.rebuilds++; }) }));

const HEADER = '"txid","refid","time","type","subtype","aclass","asset","amount","fee","balance"';
const FILE = [
	HEADER,
	// Paid 500 dollars in; the bank side cost 5 dollars.
	'"L0","R0","2024-01-02 09:00:00","deposit","","currency","ZUSD","500.0000","5.0000","495.0000"',
	// Bought 0.0022 BTC for 100 dollars; the fee is on the money side.
	'"L1","R1","2024-01-03 12:00:00","trade","","currency","ZUSD","-100.0000","0.2600","394.7400"',
	'"L2","R1","2024-01-03 12:00:00","trade","","currency","XXBT","0.0022000000","0.0000000000","0.0022000000"',
	// Bought 0.002 BTC for 100 dollars; the fee is on the coin side.
	'"L3","R2","2024-01-04 12:00:00","trade","","currency","ZUSD","-100.0000","0.0000","294.7400"',
	'"L4","R2","2024-01-04 12:00:00","trade","","currency","XXBT","0.0020000000","0.0000200000","0.0041800000"',
	// Moved 0.004 BTC out; the exchange charged 0.0001 BTC on top.
	'"L5","R3","2024-01-05 12:00:00","withdrawal","","currency","XXBT","-0.0040000000","0.0001000000","0.0000800000"',
	// A rollover: a fee and no amount.
	'"L6","R4","2024-01-06 12:00:00","rollover","","currency","XXBT","0.0000000000","0.0000100000","0.0000700000"',
].join('\n');

async function importFile(content: string) {
	const { POST } = await import('@/pages/api/import/kraken');
	const body = new FormData();
	body.append('file', new File([content], 'kraken-ledgers.csv', { type: 'text/csv' }));
	const res = await POST({ request: new Request('http://localhost/api/import/kraken', { method: 'POST', body }) } as never);
	return { status: res.status, body: await res.json() };
}

const movement = (amount: number): Row => {
	const found = [...state.rows.values()].find((r) => r.amount === amount);
	if (!found) throw new Error(`no stored movement of ${amount}`);
	return found;
};
const costOf = (reference: string): Row => {
	const found = [...state.costs.values()].find((c) => c.reference === reference);
	if (!found) throw new Error(`no stored cost for ${reference}`);
	return found;
};

beforeEach(() => {
	state.rows.clear();
	state.raw.clear();
	state.costs.clear();
	state.costStatements.length = 0;
	state.costsEnabled = true;
	state.rebuilds = 0;
	vi.resetModules();
	vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('no network in this test'); }));
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('each fee becomes a cost, tied to its movement', () => {
	it('stores five costs for the five fees, and says so', async () => {
		const { status, body } = await importFile(FILE);
		expect(status).toBe(200);
		expect(body.insertedNormalized).toBe(3);
		expect(body.costsAdded).toBe(5);
		expect(state.costs.size).toBe(5);
		for (const c of state.costs.values()) {
			expect(c).toMatchObject({ tenant_id: TENANT, source: 'kraken', account_id: ACCT, charged: 'on_top' });
			expect(Number(c.amount)).toBeGreaterThan(0);
		}
	});

	it('a fee on the money side of a buy belongs to the coin row, in dollars', async () => {
		await importFile(FILE);
		const buy = movement(0.0022);
		expect(costOf('L1')).toMatchObject({ parent_type: 'import', parent_id: buy.id, asset_symbol: 'USD', amount: 0.26, usd_value: 0.26, usd_source: 'usd', kind: 'trade' });
	});

	it('a fee on the coin side is in that coin, valued at the trade\'s own price', async () => {
		await importFile(FILE);
		const buy = movement(0.002);
		// 100 dollars for 0.002 BTC is 50,000 a coin; 0.00002 BTC is 1 dollar.
		expect(costOf('L4')).toMatchObject({ parent_id: buy.id, asset_symbol: 'BTC', amount: 0.00002, usd_value: 1, usd_source: 'trade:price' });
	});

	it('a withdrawal fee is in the coin, with no dollar value: the file gives no price', async () => {
		await importFile(FILE);
		expect(costOf('L5')).toMatchObject({ parent_id: movement(-0.004).id, asset_symbol: 'BTC', amount: 0.0001, usd_value: null, usd_source: null, kind: 'withdrawal' });
	});

	it('a fee on a cash deposit and a rollover belong to no movement', async () => {
		await importFile(FILE);
		expect(costOf('L0')).toMatchObject({ parent_type: null, parent_id: null, asset_symbol: 'USD', amount: 5, usd_value: 5, kind: 'deposit' });
		expect(costOf('L6')).toMatchObject({ parent_type: null, parent_id: null, asset_symbol: 'BTC', amount: 0.00001, usd_value: null, kind: 'rollover' });
		// Filed under the batch of the file's movements, so deleting that batch removes them.
		expect(costOf('L6').import_batch_id).toBe(movement(0.0022).import_batch_id);
	});
});

describe('the movement rows are what they were', () => {
	it('keeps every amount and value as the file wrote it, with no fee folded in', async () => {
		await importFile(FILE);
		expect(movement(0.0022)).toMatchObject({ amount: 0.0022, native_usd: 100, native_amount: 100, direction: 'in', fee_usd: null });
		expect(movement(0.002)).toMatchObject({ amount: 0.002, native_usd: 100, direction: 'in', fee_usd: null });
		expect(movement(-0.004)).toMatchObject({ amount: -0.004, native_usd: null, direction: 'out', fee_usd: null });
		expect(state.rows.size).toBe(3);
	});

	it('no statement about costs writes to the movements', async () => {
		await importFile(FILE);
		expect(state.costStatements.length).toBeGreaterThan(0);
		for (const st of state.costStatements) expect(st.sql).not.toMatch(/UPDATE|import_transactions/i);
	});

	it('a file with no fees stores no costs', async () => {
		const { body } = await importFile([HEADER, '"L9","R9","2024-01-04 10:00:00","staking","","currency","DOT.S","0.5000000000","0.0000000000","0.5000000000"'].join('\n'));
		expect(body.costsAdded).toBeUndefined();
		expect(state.costs.size).toBe(0);
		expect(state.rebuilds).toBe(0);
	});
});

describe('importing the same file again', () => {
	it('stores nothing twice, and does not rebuild cost basis for nothing', async () => {
		await importFile(FILE);
		expect(state.rebuilds).toBe(1);
		const before = JSON.stringify([...state.costs.values()]);

		const second = await importFile(FILE);
		expect(second.body.insertedNormalized).toBe(0);
		expect(second.body.costsAdded).toBeUndefined();
		expect(state.costs.size).toBe(5);
		expect(JSON.stringify([...state.costs.values()])).toBe(before);
		expect(state.rebuilds).toBe(1);
	});

	it('gives rows stored before costs existed their costs, without touching the rows', async () => {
		// The first import ran when the table could not be written: movements stored, no costs.
		state.costsEnabled = false;
		const first = await importFile(FILE);
		expect(first.status).toBe(200);
		expect(first.body.insertedNormalized).toBe(3);
		expect(state.costs.size).toBe(0);
		const rowsBefore = JSON.stringify([...state.rows.values()]);

		state.costsEnabled = true;
		const second = await importFile(FILE);
		expect(second.body.insertedNormalized).toBe(0);
		expect(second.body.costsAdded).toBe(5);
		expect(JSON.stringify([...state.rows.values()])).toBe(rowsBefore);
		// Each cost found the movement the first import stored.
		expect(costOf('L1').parent_id).toBe(movement(0.0022).id);
		expect(costOf('L5').parent_id).toBe(movement(-0.004).id);
		expect(costOf('L6').import_batch_id).toBe(movement(0.0022).import_batch_id);
		expect(state.rebuilds).toBe(1);
	});

	it('the import succeeds when the costs cannot be stored', async () => {
		state.costsEnabled = false;
		const { status, body } = await importFile(FILE);
		expect(status).toBe(200);
		expect(body.insertedNormalized).toBe(3);
		expect(body.costsAdded).toBeUndefined();
	});
});
