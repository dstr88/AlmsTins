// REAL-POSTGRES TEST, opt-in (RUN_PG_COSTS=1 + a DATABASE_URL on localhost); it WRITES.
// The unit step of CI skips it (vitest.ci.config.ts excludes tests/pg*.test.ts).
//
// Proves on a real Postgres what the in-memory tests cannot: that the transaction_costs statements
// (src/lib/costs/server/store.ts) run as written, that a cost stored twice is stored once, that an
// empty dollar value stays empty, that the row-level policy file applies, and that the statement
// batch deletion uses to remove a batch's cost events parses.
//
//   RUN_PG_COSTS=1 DATABASE_URL=postgres://postgres@127.0.0.1:54331/costs \
//     npx vitest run tests/pgTransactionCosts.test.ts
//
// Skips without the opt-in. With the opt-in but a DATABASE_URL that is not on this machine it
// throws, so a real database is never written to by mistake. Tenants are invented and unique to
// each run, and their rows are deleted at the end.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const OPT_IN = process.env.RUN_PG_COSTS === '1';
const URL_HOST = (() => {
	try {
		return new URL(process.env.DATABASE_URL ?? '').hostname;
	} catch {
		return '';
	}
})();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
	throw new Error('RUN_PG_COSTS=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows.');
}

const d = OPT_IN ? describe : describe.skip;
const ROOT = path.resolve(__dirname, '..');

d('transaction_costs on a real Postgres', () => {
	const run = randomUUID().slice(0, 8);
	const A = `pg-costs-${run}-a`;
	const B = `pg-costs-${run}-b`;
	let db: typeof import('../src/lib/db').db;
	let store: typeof import('../src/lib/costs/server/store');

	const cost = (parts: string[], over: Record<string, unknown> = {}) => ({
		fingerprintParts: parts, source: 'kraken', accountId: 'acct-1', importBatchId: 'batch-1', parentType: 'import' as const, parentId: 'row-1',
		assetSymbol: 'USD', amount: 0.26, timestampUtc: '2024-01-03T12:00:00.000Z', usdValue: 0.26 as number | null, usdSource: 'usd' as string | null,
		charged: 'on_top' as const, reference: 'L1', kind: 'trade', ...over,
	});
	const three = () => [
		cost(['kraken', 'L1']),
		cost(['kraken', 'L5'], { assetSymbol: 'btc', amount: 0.00002, usdValue: null, usdSource: null, parentId: 'row-2', reference: 'L5', kind: 'withdrawal' }),
		cost(['kraken', 'L6'], { assetSymbol: 'BTC', amount: 0.00001, usdValue: null, usdSource: null, parentType: null, parentId: null, importBatchId: 'batch-2', reference: 'L6', kind: 'rollover' }),
	];
	const count = async (tenant: string) =>
		Number((await db.execute({ sql: `SELECT COUNT(*) AS n FROM transaction_costs WHERE tenant_id = ?`, args: [tenant] })).rows[0].n);

	beforeAll(async () => {
		({ db } = await import('../src/lib/db'));
		store = await import('../src/lib/costs/server/store');
		await store.ensureTransactionCostsTable();
	});

	afterAll(async () => {
		for (const t of [A, B]) await db.execute({ sql: `DELETE FROM transaction_costs WHERE tenant_id = ?`, args: [t] });
	});

	it('the table statements can be run again', async () => {
		for (const sql of store.TRANSACTION_COSTS_DDL) await db.execute({ sql, args: [] });
	});

	it('stores a cost once, however often it is given', async () => {
		expect(await store.insertTransactionCosts(A, three())).toBe(3);
		expect(await store.insertTransactionCosts(A, three())).toBe(0);
		expect(await count(A)).toBe(3);
		// The same fingerprint under another account is that account's own cost.
		expect(await store.insertTransactionCosts(B, [three()[0]])).toBe(1);
		expect(await count(A)).toBe(3);
	});

	it('reads back what was stored: an empty value is empty, a small amount is whole', async () => {
		const costs = await store.loadTransactionCosts(A);
		expect(costs).toHaveLength(3);
		const fee = costs.find((c) => c.reference === 'L5');
		expect(fee).toMatchObject({ assetSymbol: 'BTC', amount: 0.00002, usdValue: null, usdSource: null, parentType: 'import', parentId: 'row-2', charged: 'on_top', kind: 'withdrawal' });
		const alone = costs.find((c) => c.reference === 'L6');
		expect(alone).toMatchObject({ parentType: null, parentId: null, amount: 0.00001 });
		expect(costs.find((c) => c.reference === 'L1')).toMatchObject({ assetSymbol: 'USD', amount: 0.26, usdValue: 0.26, usdSource: 'usd' });
	});

	it('one account never reads another\'s', async () => {
		expect((await store.loadTransactionCosts(B)).map((c) => c.reference)).toEqual(['L1']);
		expect(await store.loadTransactionCosts(A, { accountId: 'acct-1' })).toHaveLength(3);
		expect(await store.loadTransactionCosts(A, { accountId: 'someone-else' })).toEqual([]);
	});

	it('deleting a batch removes its costs and the costs of its movements, in that account only', async () => {
		await store.deleteBatchCosts(A, 'batch-2', ['row-2']);
		expect((await store.loadTransactionCosts(A)).map((c) => c.reference)).toEqual(['L1']);
		expect(await count(B)).toBe(1);
	});

	it('deleting an exchange account removes its costs, in that account only', async () => {
		await store.deleteAccountCosts(A, 'acct-1');
		expect(await count(A)).toBe(0);
		expect(await count(B)).toBe(1);
	});

	it('the row-level policy file applies', async () => {
		await db.execute({ sql: `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'almstins_web') THEN CREATE ROLE almstins_web; END IF; END $$`, args: [] });
		const statements = readFileSync(path.join(ROOT, 'src/scripts/sql/20261208_transaction_costs.sql'), 'utf8')
			.replace(/--[^\n]*/g, '').split(';').map((s) => s.trim()).filter(Boolean);
		expect(statements).toHaveLength(4);
		for (const sql of statements) await db.execute({ sql, args: [] });
		const res = await db.execute({ sql: `SELECT relrowsecurity FROM pg_class WHERE relname = 'transaction_costs'`, args: [] });
		expect(res.rows[0].relrowsecurity).toBe(true);
	});

	it('the statement batch deletion uses for cost events parses and runs', async () => {
		await db.execute({ sql: `CREATE TABLE IF NOT EXISTS asset_lifecycle_events (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, source_type TEXT, source_id TEXT)`, args: [] });
		await db.execute({ sql: `CREATE TABLE IF NOT EXISTS import_transactions (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, import_batch_id TEXT, source TEXT)`, args: [] });
		const route = readFileSync(path.join(ROOT, 'src/pages/api/import/batches.ts'), 'utf8');
		const sql = /sql: `(DELETE FROM asset_lifecycle_events WHERE tenant_id = \? AND source_type = 'cost'[^`]+)`/.exec(route)?.[1];
		expect(sql).toBeTruthy();
		await db.execute({ sql: sql as string, args: [A, A, 'batch-1', 'batch-1', A, 'kraken'] });
	});
});
