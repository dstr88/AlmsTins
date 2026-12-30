// REAL-POSTGRES TEST, opt-in (RUN_PG_PETRO_DELETED=1 + a DATABASE_URL on localhost); it WRITES and
// CREATES TABLES. Point it at an EMPTY, THROWAWAY database.
//
// Deletes one of every kind of thing in PetroTins, brings it back, and compares every row of every
// table with what was there before. Invented names and figures.
//
//   RUN_PG_PETRO_DELETED=1 DATABASE_URL=postgres://postgres@127.0.0.1:54329/petro_deleted_test \
//     npx vitest run tests/pgPetroDeleted.test.ts
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

const OPT_IN = process.env.RUN_PG_PETRO_DELETED === '1';
const URL_HOST = (() => { try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; } })();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
	throw new Error('RUN_PG_PETRO_DELETED=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows and creates tables.');
}
const d = OPT_IN ? describe : describe.skip;

const A = 'account-a';
const B = 'account-b';
const KEYS: Record<string, string> = {
	petro_tins: 'id', petro_tin_entries: 'id', petro_tin_balances: 'id', petro_receipts: 'id', petro_shared_cc: 'id', petro_splits: 'id', petro_splits_people: 'id',
	petro_splits_bills: 'id', petro_splits_assignments: 'id', petro_splits_payments: 'id', petro_splits_carried: 'id',
};
const PHOTO = Buffer.from(Array.from({ length: 300_000 }, (_, i) => (i * 7) % 256)).toString('base64');

d('deleting in PetroTins, and bringing back, on a real Postgres', () => {
	let lib: typeof import('../src/lib/petro-tins/server/deleted');
	let run: (sql: string, args?: (string | number | null)[]) => Promise<any[]>;
	const everything = async () => {
		const out: Record<string, unknown[]> = {};
		for (const [t, k] of Object.entries(KEYS)) out[t] = await run(`SELECT * FROM ${t} ORDER BY ${k}`);
		return out;
	};
	const kept = async () => Number((await run('SELECT COUNT(*) AS n FROM petro_deleted'))[0].n);

	beforeAll(async () => {
		const { db } = await import('../src/lib/db');
		run = async (sql, args = []) => (await db.execute({ sql, args })).rows as any[];
		const ts = "TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))";
		for (const sql of [
			`CREATE TABLE IF NOT EXISTS petro_tins (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, type TEXT NOT NULL, name TEXT NOT NULL, balance REAL, credit_limit REAL, apr REAL, min_payment REAL, goal_revenue REAL, notes TEXT, sort_order INTEGER NOT NULL DEFAULT 0, created_at ${ts}, updated_at ${ts}, surplus_mode TEXT NOT NULL DEFAULT 'none', is_slush INTEGER NOT NULL DEFAULT 0)`,
			`CREATE TABLE IF NOT EXISTS petro_tin_entries (id TEXT PRIMARY KEY, tin_id TEXT NOT NULL, tenant_id TEXT NOT NULL, entry_date TEXT NOT NULL, kind TEXT NOT NULL, amount REAL NOT NULL, description TEXT, splits_json TEXT, created_at ${ts}, checked INTEGER NOT NULL DEFAULT 0, is_default INTEGER NOT NULL DEFAULT 1, url TEXT, paid_on TEXT, paid_at TEXT)`,
			`CREATE TABLE IF NOT EXISTS petro_receipts (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, receipt_date TEXT NOT NULL, amount DOUBLE PRECISION NOT NULL DEFAULT 0, description TEXT, category TEXT, filename TEXT, mime_type TEXT, data TEXT, file_size INTEGER, created_at ${ts})`,
			`CREATE TABLE IF NOT EXISTS petro_shared_cc (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, tin_id TEXT NOT NULL, description TEXT NOT NULL, amount REAL NOT NULL, created_at ${ts})`,
			`CREATE TABLE IF NOT EXISTS petro_splits (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL, interest_rate REAL NOT NULL DEFAULT 0, budget_tin_id TEXT, created_at ${ts}, updated_at ${ts})`,
			`CREATE TABLE IF NOT EXISTS petro_splits_people (id TEXT PRIMARY KEY, splits_id TEXT NOT NULL, tenant_id TEXT NOT NULL, name TEXT NOT NULL, is_owner INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, created_at ${ts})`,
			`CREATE TABLE IF NOT EXISTS petro_splits_bills (id TEXT PRIMARY KEY, splits_id TEXT NOT NULL, tenant_id TEXT NOT NULL, name TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0, is_default INTEGER NOT NULL DEFAULT 1, no_budget INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, created_at ${ts})`,
			`CREATE TABLE IF NOT EXISTS petro_splits_assignments (id TEXT PRIMARY KEY, bill_id TEXT NOT NULL, person_id TEXT NOT NULL, tenant_id TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'flat', value REAL NOT NULL DEFAULT 0, breakdown TEXT, UNIQUE(bill_id, person_id))`,
			`CREATE TABLE IF NOT EXISTS petro_splits_payments (id TEXT PRIMARY KEY, splits_id TEXT NOT NULL, person_id TEXT NOT NULL, bill_id TEXT NOT NULL, tenant_id TEXT NOT NULL, month TEXT NOT NULL, amount REAL NOT NULL, paid_date TEXT NOT NULL, budget_entry_id TEXT, created_at ${ts})`,
			`CREATE TABLE IF NOT EXISTS petro_splits_carried (id TEXT PRIMARY KEY, splits_id TEXT NOT NULL, person_id TEXT NOT NULL, tenant_id TEXT NOT NULL, month TEXT NOT NULL, balance REAL NOT NULL DEFAULT 0, UNIQUE(splits_id, person_id, month))`,
		]) await run(sql);
		await (await import('../src/lib/petro-tins/server/balancesTable')).ensureBalances();
		lib = await import('../src/lib/petro-tins/server/deleted');
		await lib.listDeleted(A);
	});

	beforeEach(async () => {
		for (const t of [...Object.keys(KEYS), 'petro_deleted']) await run(`DELETE FROM ${t}`);
		for (const t of [A, B]) {
			const id = (x: string) => `${t}:${x}`;
			for (const [x, type, name, bal, slush] of [['home', 'budget', "Donna's \"Home\" ?", null, 0], ['card', 'debt', 'Store card', 931.17, 0], ['slush', 'budget', 'Slush Fund', null, 1]] as const) {
				await run(`INSERT INTO petro_tins (id, tenant_id, type, name, balance, apr, is_slush, notes) VALUES (?, ?, ?, ?, ?, 0.2199, ?, NULL)`, [id(x), t, type, name, bal, slush]);
			}
			for (const [x, tin, date, kind, amount, desc, checked, def] of [
				['rent', 'home', '2026-12-01', 'expense', 1400, 'Rent', 1, 1], ['power', 'home', '2026-12-01', 'expense', 291.91, 'Électric ☕', 0, 1], ['pay', 'home', '2026-12-18', 'income', 1500.1, 'Paycheck', 1, 0],
				['cardpay', 'card', '2026-12-05', 'payment', 40.05, null, 0, 1], ['fund', 'slush', '2026-12-05', 'income', 9.99, 'Extra', 1, 0],
			] as const) {
				await run(`INSERT INTO petro_tin_entries (id, tin_id, tenant_id, entry_date, kind, amount, description, checked, is_default, created_at, url, paid_on, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-11-30 23:59:58', ?, ?, ?)`,
					[id(x), id(tin), t, date, kind, amount, desc, checked, def, x === 'rent' ? 'https://example.com/pay?a=1&b=2' : null, checked ? '2026-12-18' : null, checked ? '2026-12-18 15:00:00.123' : null]);
			}
			for (const [period, balance, charged] of [['2026', null, 88.4], ['2026-12', 931.17, null], ['2027-01', 880.02, 17.06]] as const) {
				await run(`INSERT INTO petro_tin_balances (id, tenant_id, tin_id, period, balance, interest_charged, interest_estimate, updated_at) VALUES (?, ?, ?, ?, ?, ?, 16.13, '2027-01-04 10:00:00.000')`, [`${id('card')}:${period}`, t, id('card'), period, balance, charged]);
			}
			await run(`INSERT INTO petro_receipts (id, tenant_id, receipt_date, amount, description, mime_type, data, file_size) VALUES (?, ?, '2026-12-02', 262144.37, 'Desk', 'image/png', ?, 300000)`, [id('receipt'), t, PHOTO]);
			await run(`INSERT INTO petro_shared_cc (id, tenant_id, tin_id, description, amount) VALUES (?, ?, ?, 'Groceries', 63.2)`, [id('shared'), t, id('card')]);
			await run(`INSERT INTO petro_splits (id, tenant_id, name) VALUES (?, ?, 'House')`, [id('house'), t]);
			for (const p of ['ann', 'ben']) {
				await run(`INSERT INTO petro_splits_people (id, splits_id, tenant_id, name, sort_order) VALUES (?, ?, ?, ?, ?)`, [id(p), id('house'), t, p === 'ann' ? 'Ann' : 'Ben', p === 'ann' ? 0 : 1]);
				await run(`INSERT INTO petro_splits_bills (id, splits_id, tenant_id, name, amount, is_default) VALUES (?, ?, ?, 'rent', 350, 0)`, [id(`${p}-rent`), id('house'), t]);
				await run(`INSERT INTO petro_splits_assignments (id, bill_id, person_id, tenant_id, value, breakdown) VALUES (?, ?, ?, ?, 350.35, ?)`, [id(`${p}-a`), id(`${p}-rent`), id(p), t, JSON.stringify([{ label: '=[Rent]/4', value: 350.35 }])]);
				await run(`INSERT INTO petro_splits_payments (id, splits_id, person_id, bill_id, tenant_id, month, amount, paid_date) VALUES (?, ?, ?, ?, ?, '2026-12', 100, '2026-12-03')`, [id(`${p}-p`), id('house'), id(p), id(`${p}-rent`), t]);
				await run(`INSERT INTO petro_splits_carried (id, splits_id, person_id, tenant_id, month, balance) VALUES (?, ?, ?, ?, '2026-11', 12.34)`, [id(`${p}-c`), id('house'), id(p), t]);
			}
		}
	});

	const kinds: [string, (l: typeof lib) => Promise<{ id: string; name: string } | null>, Record<string, number>, string, string][] = [
		['a register with its entries', (l) => l.removeTin(A, `${A}:home`), { petro_tins: 1, petro_tin_entries: 3 }, 'Donna\'s "Home" ?', 'Bills and register: 3 entries'],
		['a card with its saved months', (l) => l.removeTin(A, `${A}:card`), { petro_tins: 1, petro_tin_entries: 1, petro_tin_balances: 3 }, 'Store card', 'Card or loan: $931.17 balance, 1 entry'],
		['the slush fund', (l) => l.removeTin(A, `${A}:slush`), { petro_tins: 1, petro_tin_entries: 1 }, 'Slush Fund', 'Slush fund: 1 entry'],
		['a paid bill', (l) => l.removeEntry(A, `${A}:rent`), { petro_tin_entries: 1 }, 'Rent, $1,400.00', 'Bill for December 2026, paid'],
		['a deposit', (l) => l.removeEntry(A, `${A}:pay`), { petro_tin_entries: 1 }, 'Paycheck, $1,500.10', 'Deposit, Dec 18, 2026'],
		['a card payment', (l) => l.removeEntry(A, `${A}:cardpay`), { petro_tin_entries: 1 }, 'No description, $40.05', 'Payment on Store card, Dec 5, 2026'],
		['a shared sheet', (l) => l.removeSheet(A, `${A}:house`), { petro_splits: 1, petro_splits_people: 2, petro_splits_bills: 2, petro_splits_assignments: 2, petro_splits_payments: 2, petro_splits_carried: 2 }, 'House', 'Shared sheet: Ann, Ben, 2 rows'],
		['a person', (l) => l.removePerson(A, `${A}:ann`), { petro_splits_people: 1, petro_splits_assignments: 1, petro_splits_payments: 1, petro_splits_carried: 1 }, 'Ann', 'On House: 1 row'],
		['a row on a sheet', (l) => l.removeSheetRow(A, `${A}:ben-rent`), { petro_splits_bills: 1, petro_splits_assignments: 1, petro_splits_payments: 1 }, 'rent, $350.35', "Ben's row on House"],
		['a shared card expense', (l) => l.removeSharedCard(A, `${A}:shared`), { petro_shared_cc: 1 }, 'Groceries, $63.20', 'Shared card expense'],
		['a receipt with its photo', (l) => l.removeReceipt(A, `${A}:receipt`), { petro_receipts: 1 }, 'Desk, $262,144.37', 'Receipt, Dec 2, 2026, with its photo'],
	];

	it.each(kinds)('%s: goes, is listed, and comes back exactly as it was', async (_what, remove, gone, name, detail) => {
		const before = await everything();
		const ref = (await remove(lib))!;
		const after = await everything();
		for (const t of Object.keys(KEYS)) expect(before[t].length - after[t].length, t).toBe(gone[t] ?? 0);
		expect(await lib.listDeleted(A)).toEqual([expect.objectContaining({ id: ref.id, name, detail, needs: null })]);
		expect(await lib.bringBack(A, ref.id)).toEqual({ ok: true });
		expect(await everything()).toEqual(before);
		expect(await lib.listDeleted(A)).toEqual([]);
	});

	it('only Delete forever removes the copy, and then it cannot come back', async () => {
		const ref = (await lib.removeSheet(A, `${A}:house`))!;
		const other = (await lib.removeEntry(A, `${A}:rent`))!;
		await lib.listDeleted(A);
		expect(await kept()).toBe(2);
		expect(await lib.deleteForever(A, ref.id)).toBe(true);
		expect((await lib.listDeleted(A)).map((i) => i.id)).toEqual([other.id]);
		expect(await lib.bringBack(A, ref.id)).toEqual({ ok: false, error: 'not_found' });
	});

	it('another account can see nothing, delete nothing, bring back nothing', async () => {
		const before = await everything();
		for (const remove of [lib.removeTin, lib.removeEntry, lib.removeSheet, lib.removePerson, lib.removeSheetRow, lib.removeSharedCard, lib.removeReceipt]) {
			for (const x of ['home', 'rent', 'house', 'ann', 'ann-rent', 'shared', 'receipt']) expect(await remove(B, `${A}:${x}`)).toBeNull();
		}
		expect(await everything()).toEqual(before);
		const ref = (await lib.removeTin(A, `${A}:home`))!;
		expect(await lib.listDeleted(B)).toEqual([]);
		expect(await lib.bringBack(B, ref.id)).toEqual({ ok: false, error: 'not_found' });
		expect(await lib.deleteForever(B, ref.id)).toBe(false);
		expect(await lib.bringBack(A, ref.id)).toEqual({ ok: true });
		expect(await everything()).toEqual(before);
	});

	it('a person, row or bill waits for what it belongs to', async () => {
		const before = await everything();
		const row = (await lib.removeSheetRow(A, `${A}:ben-rent`))!;
		const ben = (await lib.removePerson(A, `${A}:ben`))!;
		const house = (await lib.removeSheet(A, `${A}:house`))!;
		const bill = (await lib.removeEntry(A, `${A}:rent`))!;
		const home = (await lib.removeTin(A, `${A}:home`))!;
		const needs = Object.fromEntries((await lib.listDeleted(A)).map((i) => [i.id, i.needs]));
		expect(needs).toEqual({ [row.id]: 'House', [ben.id]: 'House', [house.id]: null, [bill.id]: 'Donna\'s "Home" ?', [home.id]: null });
		expect(await lib.bringBack(A, ben.id)).toEqual({ ok: false, error: 'needs', name: 'House' });
		for (const id of [house.id]) expect(await lib.bringBack(A, id)).toEqual({ ok: true });
		expect(await lib.bringBack(A, row.id)).toEqual({ ok: false, error: 'needs', name: 'Ben' });
		for (const id of [ben.id, row.id, home.id, bill.id]) expect(await lib.bringBack(A, id)).toEqual({ ok: true });
		expect(await everything()).toEqual(before);
	});

	it('says when a register is already there', async () => {
		const home = (await lib.removeTin(A, `${A}:home`))!;
		expect((await lib.listDeleted(A))[0].already).toBeNull();
		await run(`INSERT INTO petro_tins (id, tenant_id, type, name) VALUES ('new', ?, 'budget', 'New Home')`, [A]);
		expect((await lib.listDeleted(A)).find((i) => i.id === home.id)!.already).toBe('New Home');
	});

	it('two tabs bring the same thing back: once, with nothing doubled', async () => {
		const before = await everything();
		const ref = (await lib.removeTin(A, `${A}:home`))!;
		const results = await Promise.all([lib.bringBack(A, ref.id), lib.bringBack(A, ref.id), lib.bringBack(A, ref.id)]);
		expect(results.filter((r) => r.ok)).toHaveLength(1);
		expect(await everything()).toEqual(before);
	});

	it('when the same thing is there again, the copy stays and nothing is written over', async () => {
		const ref = (await lib.removeEntry(A, `${A}:rent`))!;
		await run(`INSERT INTO petro_tin_entries (id, tin_id, tenant_id, entry_date, kind, amount) VALUES (?, ?, ?, '2026-12-01', 'expense', 1)`, [`${A}:rent`, `${A}:home`, A]);
		expect(await lib.bringBack(A, ref.id)).toEqual({ ok: false, error: 'already_there' });
		expect(Number((await run(`SELECT amount FROM petro_tin_entries WHERE id = ?`, [`${A}:rent`]))[0].amount)).toBe(1);
		expect(await kept()).toBe(1);
	});

	it('if the copy cannot be saved, nothing is deleted', async () => {
		const before = await everything();
		await run(`ALTER TABLE petro_deleted ADD CONSTRAINT no_house CHECK (name <> 'House')`);
		await expect(lib.removeSheet(A, `${A}:house`)).rejects.toThrow();
		await run(`ALTER TABLE petro_deleted DROP CONSTRAINT no_house`);
		expect(await everything()).toEqual(before);
	});

	it('a column added after the delete takes its default when the thing comes back', async () => {
		const ref = (await lib.removeEntry(A, `${A}:rent`))!;
		await run(`ALTER TABLE petro_tin_entries ADD COLUMN later INTEGER NOT NULL DEFAULT 7`);
		expect(await lib.bringBack(A, ref.id)).toEqual({ ok: true });
		expect((await run(`SELECT later, amount FROM petro_tin_entries WHERE id = ?`, [`${A}:rent`]))[0]).toEqual({ later: 7, amount: 1400 });
		await run(`ALTER TABLE petro_tin_entries DROP COLUMN later`);
	});
});
