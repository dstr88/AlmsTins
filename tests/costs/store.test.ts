import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [] }), batch: async () => [] } }));
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { costFingerprint, toTransactionCost, TRANSACTION_COSTS_DDL } from '@/lib/costs/server/store';
import { TENANT_TABLES } from '@/lib/accountDeleteTables';

/**
 * transaction_costs is created lazily at runtime and mirrored in migrations-pg/0086; the two must
 * stay identical. It holds per-account data, so it is deleted with the account, has a row-level
 * policy, and goes whenever the rows it was charged for go.
 */

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const squash = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();

describe('transaction_costs', () => {
	it('migrations-pg/0086 holds exactly the statements the code runs, in order', () => {
		const file = squash(read('migrations-pg/0086_transaction_costs.sql')).split(';').map((x) => x.trim()).filter(Boolean);
		expect(file).toEqual(TRANSACTION_COSTS_DDL.map(squash));
	});

	it('has the fields agreed for a cost', () => {
		const ddl = TRANSACTION_COSTS_DDL[0];
		for (const column of ['asset_symbol', 'amount', 'timestamp_utc', 'parent_type', 'parent_id', 'usd_value', 'usd_source', 'charged', 'reference', 'fingerprint']) {
			expect(ddl, column).toMatch(new RegExp(`\\b${column}\\b`));
		}
		// No price is stored as no value, so the dollar figure can be empty; the movement can be too.
		expect(ddl).toMatch(/usd_value\s+DOUBLE PRECISION,/);
		expect(ddl).toMatch(/parent_id\s+TEXT,/);
		expect(ddl).toMatch(/UNIQUE \(tenant_id, fingerprint\)/);
	});

	it('is deleted with the account and has a row-level policy', () => {
		expect(TENANT_TABLES).toContain('transaction_costs');
		expect(read('src/scripts/genRlsPolicies.mjs')).toContain("'transaction_costs'");
		const sql = 'src/scripts/sql/20261208_transaction_costs.sql';
		expect(existsSync(path.join(ROOT, sql))).toBe(true);
		expect(read(sql)).toMatch(/ENABLE ROW LEVEL SECURITY/i);
		expect(read(sql)).toMatch(/tenant_id = current_setting\('app\.tenant_id', true\)/);
	});

	it('every statement in the store names the tenant', () => {
		const source = read('src/lib/costs/server/store.ts');
		const statements = source.match(/(?:INSERT INTO|DELETE FROM|FROM) transaction_costs[^`]*/g) ?? [];
		expect(statements.length).toBeGreaterThanOrEqual(4);
		for (const st of statements) expect(st, st).toMatch(/tenant_id/);
	});

	it('goes with the rows it was charged for, on every route that deletes an account\'s rows', () => {
		const dir = path.join(ROOT, 'src/pages/api/exchanges');
		const routes = readdirSync(dir).map((name) => `src/pages/api/exchanges/${name}/accounts/delete.ts`).filter((p) => existsSync(path.join(ROOT, p)));
		routes.push('src/pages/api/exchange-accounts/[id].ts');
		expect(routes.length).toBeGreaterThanOrEqual(10);
		for (const route of routes) {
			const source = read(route);
			if (!/DELETE FROM import_transactions WHERE account_id = \?/.test(source)) continue;
			expect(source, route).toMatch(/await deleteAccountCosts\(tenantId, accountId\)/);
		}
		expect(read('src/pages/api/import/batches.ts')).toMatch(/await deleteBatchCosts\(tenantId, batchId, txIds\)/);
	});

	it('gives the same cost the same fingerprint, and a different one another', () => {
		const parts = ['kraken', 'L1', 'R1', '2024-01-02T10:00:00.000Z', 'ZUSD', '0.26'];
		expect(costFingerprint(parts)).toBe(costFingerprint([...parts]));
		expect(costFingerprint(parts)).toMatch(/^[0-9a-f]{64}$/);
		expect(costFingerprint(parts)).not.toBe(costFingerprint([...parts.slice(0, 5), '0.27']));
	});

	it('reads a stored row: an empty value stays empty, the amount is positive', () => {
		const cost = toTransactionCost({
			id: 'c1', source: 'kraken', account_id: 'acct', parent_type: 'import', parent_id: 'row', asset_symbol: 'btc', amount: '0.0002',
			timestamp_utc: '2024-01-02T10:00:00.000Z', usd_value: null, usd_source: null, charged: 'on_top', reference: 'L1', kind: 'withdrawal',
		});
		expect(cost).toMatchObject({ assetSymbol: 'BTC', amount: 0.0002, usdValue: null, usdSource: null, parentType: 'import', parentId: 'row', charged: 'on_top' });
		expect(toTransactionCost({ id: 'c2', asset_symbol: 'USD', amount: 1, charged: 'included', parent_type: 'other' })).toMatchObject({ charged: 'included', parentType: null });
	});
});
