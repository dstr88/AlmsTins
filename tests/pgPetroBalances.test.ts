// REAL-POSTGRES TEST, opt-in (RUN_PG_PETRO_BALANCES=1 + a DATABASE_URL on localhost); it WRITES and
// CREATES TABLES. Point it at an EMPTY, THROWAWAY database.
//
// Saves balances and interest through the PetroTins API and reads them back. Invented names and figures.
//
//   RUN_PG_PETRO_BALANCES=1 DB_ENGINE=pg DATABASE_URL=postgres://postgres@127.0.0.1:54331/petro_balances_test \
//     npx vitest run tests/pgPetroBalances.test.ts
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const OPT_IN = process.env.RUN_PG_PETRO_BALANCES === '1';
const URL_HOST = (() => { try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; } })();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
	throw new Error('RUN_PG_PETRO_BALANCES=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows and creates tables.');
}
const d = OPT_IN ? describe : describe.skip;

let account = 'account-a';
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => ({ tenantId: account, userId: 'u', isDemo: account === 'demo' }) }));

d('balances and interest by month, on a real Postgres', () => {
	let api: { tins: any; one: any; entries: any; balances: any };
	let run: (sql: string, args?: (string | number | null)[]) => Promise<any[]>;
	const call = async (handler: any, method: string, body?: unknown, params = {}) => {
		const url = new URL('http://localhost/api/petro-tins');
		const res: Response = await handler({ request: new Request(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), url, params });
		return { status: res.status, ...(await res.json()) };
	};
	const load = async (id: string) => (await call(api.tins.GET, 'GET')).tins.find((t: any) => t.id === id);
	const save = (body: unknown) => call(api.balances.POST, 'POST', body);
	const at = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00Z`));
	const add = async (id: string, name: string, balance: number | null, updated = '2026-12-20 10:00:00') =>
		run(`INSERT INTO petro_tins (id, tenant_id, type, name, balance, apr, credit_limit, created_at, updated_at) VALUES (?, 'account-a', 'debt', ?, ?, 0.24, 1000, '2026-05-01 10:00:00', ?)`, [id, name, balance, updated]);

	beforeAll(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const { db } = await import('../src/lib/db');
		run = async (sql, args = []) => (await db.execute({ sql, args })).rows as any[];
		api = {
			tins: await import('../src/pages/api/petro-tins/index'), one: await import('../src/pages/api/petro-tins/[id]'),
			entries: await import('../src/pages/api/petro-tins/entries'), balances: await import('../src/pages/api/petro-tins/balances'),
		};
		at('2026-12-30');
		await call(api.tins.GET, 'GET');
	});
	afterAll(() => { vi.useRealTimers(); });
	beforeEach(async () => {
		account = 'account-a';
		at('2026-12-30');
		for (const t of ['petro_tin_balances', 'petro_tin_entries', 'petro_tins']) await run(`DELETE FROM ${t}`);
	});

	it('the balance a card has now becomes December, once, with its estimate', async () => {
		await add('card', 'Bluebird', 900.55);
		await Promise.all([load('card'), load('card'), load('card')]);
		expect((await load('card')).months).toEqual([{ month: '2026-12', balance: 900.55, interestCharged: null, interestEstimate: 18.01 }]);
	});

	it('opened for the first time in January, a balance last changed in December is December', async () => {
		await add('card', 'Bluebird', 900);
		await add('old', 'Corner Shop', 300, '2026-08-02 10:00:00');
		at('2027-01-04');
		for (const id of ['card', 'old']) expect((await load(id)).months.map((m: any) => m.month)).toEqual(['2026-12']);
	});

	it('the last balance typed in a month is the one kept, and earlier months stay', async () => {
		await add('card', 'Bluebird', 900);
		await load('card');
		at('2027-01-04');
		expect((await save({ tinId: 'card', month: '2027-01', balance: 850.1 })).status).toBe(200);
		expect((await save({ tinId: 'card', month: '2027-01', balance: 800.25 })).status).toBe(200);
		const card = await load('card');
		expect(card.balance).toBe(800.25);
		expect(card.months.map((m: any) => [m.month, m.balance, m.interestEstimate])).toEqual([['2026-12', 900, 18], ['2027-01', 800.25, 16.01]]);
	});

	it('a payment and a charge are written down and change no balance', async () => {
		await add('card', 'Bluebird', 900);
		await load('card');
		for (const kind of ['payment', 'charge']) {
			expect((await call(api.entries.POST, 'POST', { tinId: 'card', kind, amount: 75, entryDate: '2026-12-30', description: 'Test' })).ok).toBe(true);
		}
		const card = await load('card');
		expect([card.balance, card.months[0].balance, card.entries.length]).toEqual([900, 900, 2]);
	});

	it('interest is saved beside the balance, for a month and for 2026, and can be taken away', async () => {
		await add('card', 'Bluebird', 900);
		await load('card');
		await save({ tinId: 'card', month: '2026-12', interestCharged: 17.4 });
		await save({ tinId: 'card', year: '2026', interestCharged: 210 });
		expect(await load('card')).toMatchObject({ yearInterest: { '2026': 210 }, months: [{ balance: 900, interestCharged: 17.4 }] });
		await save({ tinId: 'card', month: '2026-12', interestCharged: null });
		await save({ tinId: 'card', year: '2026', interestCharged: null });
		expect(await load('card')).toMatchObject({ yearInterest: {}, months: [{ balance: 900, interestCharged: null }] });
	});

	it("a loan takes its past months, and they do not replace what is owed now", async () => {
		await add('loan', 'Hilltop Student Loan', 5000);
		await load('loan');
		expect((await save({ tinId: 'loan', months: { '2026-08': 5400, '2026-10': 5200 } })).status).toBe(200);
		await save({ tinId: 'loan', months: { '2026-08': null } });
		const loan = await load('loan');
		expect(loan.balance).toBe(5000);
		expect(loan.months.map((m: any) => [m.month, m.balance])).toEqual([['2026-08', null], ['2026-10', 5200], ['2026-12', 5000]]);
	});

	it('a new rate or paying in full changes this month\'s estimate and no earlier one', async () => {
		await add('card', 'Bluebird', 900);
		await load('card');
		at('2027-01-04');
		await save({ tinId: 'card', month: '2027-01', balance: 1000 });
		await call(api.one.PATCH, 'PATCH', { apr: 0.12, balance: 1 }, { id: 'card' });
		const estimates = async () => (await load('card')).months.map((m: any) => m.interestEstimate);
		expect(await estimates()).toEqual([18, 10]);
		expect((await load('card')).balance).toBe(1000);
		await call(api.one.PATCH, 'PATCH', { paysInFull: true }, { id: 'card' });
		expect(await estimates()).toEqual([18, 0]);
		expect(await load('card')).toMatchObject({ paysInFull: true, debtKind: 'card' });
	});

	it('a debt that is added starts this month, as the kind that was chosen', async () => {
		const { id } = await call(api.tins.POST, 'POST', { type: 'debt', name: 'Corner Shop', debtKind: 'loan', balance: 0 });
		expect(await load(id)).toMatchObject({ debtKind: 'loan', balance: 0, months: [{ month: '2026-12', balance: 0 }] });
	});

	it('refuses what it should', async () => {
		await add('card', 'Bluebird', 900);
		await load('card');
		at('2027-01-01');
		expect(await save({ tinId: 'card', month: '2026-12', balance: 1 })).toMatchObject({ status: 409, error: 'new_month' });
		for (const body of [{ month: '2027-01' }, { month: '2027-01', balance: -1 }, { month: '2027-01', balance: '5' }, { months: { '2026-11': 5 } }, { year: '2025', interestCharged: 5 }]) {
			expect((await save({ tinId: 'card', ...body })).status, JSON.stringify(body)).toBe(400);
		}
		account = 'account-b';
		expect((await save({ tinId: 'card', month: '2027-01', balance: 1 })).status).toBe(400);
		account = 'demo';
		expect((await save({ tinId: 'card', month: '2027-01', balance: 1 })).status).toBe(403);
		account = 'account-a';
		expect((await load('card')).months).toHaveLength(1);
	});
});
