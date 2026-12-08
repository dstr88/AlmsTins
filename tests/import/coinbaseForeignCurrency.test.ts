import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ecbHistoryXml } from '../helpers/ecbFixture';

/**
 * Coinbase files in a currency other than the US dollar: the import, the correction when a file
 * is imported again, and the one-time pass over rows that are already stored.
 *
 * Until December 2026 the import never read the file's currency column. A plain 1,014.90 in a
 * euro file was stored as $1,014.90, and an amount written as £355.20 could not be read, so the
 * row was stored with no value. Now the row keeps the real currency and amount, and its dollar
 * value is converted at the European Central Bank's rate for the row's day.
 *
 * The database is an in-memory fake that applies the same conditions as the statements (the
 * statements themselves were also run against a real Postgres). The rate file is a fake. Every
 * amount, rate and id is invented.
 */

type Cell = string | number | null;
type Row = Record<string, Cell>;

const state = vi.hoisted(() => ({
	tenant: 'tenant-euro',
	account: 'acct-euro' as string,
	rows: new Map<string, Record<string, string | number | null>>(),
	raw: new Map<string, { tenant: string; account: string | null; row_json: string; row_hash: string }>(),
	updates: [] as Array<{ sql: string; args: unknown[] }>,
	priceSourceColumn: true,
	rebuilds: [] as string[],
}));

vi.mock('@/lib/db', () => {
	const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.005, Math.abs(b) * 0.00001);
	const key = (tenant: string, account: string | null, hash: string) => `${tenant}|${account ?? ''}|${hash}`;
	const maybeForeign = (json: string) =>
		(json.includes('Price Currency"') && !json.includes('Price Currency":"USD"') && !json.includes('Price Currency": "USD"'))
		|| json.includes('€') || json.includes('£');
	const run = (sql: string, args: unknown[]) => {
		if (/information_schema/i.test(sql)) {
			if (/price_source/.test(sql)) return { rows: state.priceSourceColumn ? [{ name: 'price_source' }] : [], rowsAffected: 0 };
			return { rows: [{ name: 'import_transactions' }, { name: 'sui_transactions' }], rowsAffected: 0 };
		}
		if (/ALTER TABLE/i.test(sql)) throw new Error('no ALTER in this test');
		if (/FROM exchange_accounts/i.test(sql)) return { rows: [{ id: state.account }], rowsAffected: 0 };
		if (/INSERT INTO import_raw_rows/i.test(sql)) {
			const k = key(args[1] as string, args[2] as string, String(args[6]));
			if (state.raw.has(k)) return { rows: [], rowsAffected: 0 };
			state.raw.set(k, { tenant: args[1] as string, account: args[2] as string, row_json: String(args[5]), row_hash: String(args[6]) });
			return { rows: [], rowsAffected: 1 };
		}
		if (/INSERT INTO import_transactions/i.test(sql)) {
			const k = key(args[1] as string, args[3] as string, String(args[23]));
			if (state.rows.has(k)) return { rows: [], rowsAffected: 0 };
			state.rows.set(k, {
				tenant_id: args[1] as string, source: args[2] as string, account_id: args[3] as string,
				timestamp_utc: args[6] as string, amount: args[9] as number,
				native_currency: args[12] as string, native_amount: args[13] as number | null, native_usd: args[14] as number | null,
				kind: args[16] as string, direction: args[18] as string, asset_symbol: args[19] as string,
				category: null, notes: null, price_source: null, row_hash: String(args[23]),
			});
			return { rows: [], rowsAffected: 1 };
		}
		if (/UPDATE import_transactions SET price_source = \?/i.test(sql)) {
			state.updates.push({ sql, args });
			const [source, tenant, account, hash] = args as string[];
			const row = state.rows.get(key(tenant, account, hash));
			if (!row || row.price_source !== null) return { rows: [], rowsAffected: 0 };
			row.price_source = source;
			return { rows: [], rowsAffected: 1 };
		}
		if (/UPDATE import_transactions SET native_currency = \?/i.test(sql)) {
			state.updates.push({ sql, args });
			if (!/source = 'coinbase'/.test(sql)) throw new Error('the correction must name its source');
			const withSource = /price_source = \?/.test(sql);
			const noAccount = /account_id IS NULL/.test(sql);
			const a = [...args];
			const currency = a.shift() as string;
			const nativeAmount = a.shift() as number | null;
			const nativeUsd = a.shift() as number | null;
			const source = withSource ? (a.shift() as string | null) : undefined;
			const tenant = a.shift() as string;
			const account = noAccount ? null : (a.shift() as string);
			const [hash, amount, , waitingCurrency] = a as [string, number, number, string | undefined];
			const row = state.rows.get(key(tenant, account, hash));
			if (!row) return { rows: [], rowsAffected: 0 };
			const oldFault = row.native_currency === 'USD' && row.native_usd !== null && near(row.native_usd as number, amount);
			const waiting = /OR \(native_currency = \? AND native_usd IS NULL\)/.test(sql)
				&& row.native_currency === waitingCurrency && row.native_usd === null;
			const empty = /OR \(native_currency = 'USD' AND native_usd IS NULL AND native_amount IS NULL\)/.test(sql)
				&& row.native_currency === 'USD' && row.native_usd === null && row.native_amount === null;
			if (!oldFault && !waiting && !empty) return { rows: [], rowsAffected: 0 };
			row.native_currency = currency;
			row.native_amount = nativeAmount;
			row.native_usd = nativeUsd;
			if (withSource) row.price_source = source ?? null;
			return { rows: [], rowsAffected: 1 };
		}
		if (/SELECT DISTINCT tenant_id, account_id FROM import_raw_rows/i.test(sql)) {
			const seen = new Map<string, { tenant_id: string; account_id: string | null }>();
			for (const r of state.raw.values()) {
				if (maybeForeign(r.row_json)) seen.set(`${r.tenant}|${r.account ?? '~'}`, { tenant_id: r.tenant, account_id: r.account });
			}
			const rows = [...seen.entries()].sort(([x], [y]) => (x < y ? -1 : 1)).map(([, v]) => v);
			return { rows, rowsAffected: 0 };
		}
		if (/SELECT row_json, row_hash FROM import_raw_rows/i.test(sql)) {
			const noAccount = /account_id IS NULL/.test(sql);
			const tenant = args[0] as string;
			const account = noAccount ? null : (args[1] as string);
			const rows = [...state.raw.values()]
				.filter((r) => r.tenant === tenant && r.account === account && maybeForeign(r.row_json))
				.map((r) => ({ row_json: r.row_json, row_hash: r.row_hash }));
			return { rows, rowsAffected: 0 };
		}
		if (/SELECT row_hash, native_currency, native_amount, native_usd FROM import_transactions/i.test(sql)) {
			const noAccount = /account_id IS NULL/.test(sql);
			const tenant = args[0] as string;
			const account = noAccount ? null : (args[1] as string);
			const hashes = (args.slice(noAccount ? 1 : 2) as string[]);
			const rows = hashes.map((h) => state.rows.get(key(tenant, account, h))).filter(Boolean)
				.map((r) => ({ row_hash: r!.row_hash, native_currency: r!.native_currency, native_amount: r!.native_amount, native_usd: r!.native_usd }));
			return { rows, rowsAffected: 0 };
		}
		if (/^\s*SELECT/i.test(sql)) return { rows: [], rowsAffected: 0 };
		return { rows: [], rowsAffected: 0 }; // the orphan-row UPDATEs
	};
	return {
		db: {
			execute: async (stmt: string | { sql: string; args?: unknown[] }) =>
				typeof stmt === 'string' ? run(stmt, []) : run(stmt.sql, stmt.args ?? []),
			batch: async (stmts: Array<{ sql: string; args?: unknown[] }>) => stmts.map((s) => run(s.sql, s.args ?? [])),
		},
	};
});
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => ({ tenantId: state.tenant, isDemo: false }) }));
vi.mock('@/lib/cexSnapshot', () => ({ snapshotCexAccount: vi.fn(async () => {}) }));
vi.mock('@/lib/transferMatcher', () => ({ runTransferMatching: vi.fn(async () => {}) }));
vi.mock('@/lib/autoClassify', () => ({ autoClassifyOwnWalletTransfers: vi.fn(async () => 0) }));
vi.mock('@/lib/activityLog', () => ({ logActivity: vi.fn() }));
vi.mock('@/lib/lifecycle', () => ({ rebuildAssetLifecycles: vi.fn(async (tenantId: string) => { state.rebuilds.push(tenantId); }) }));

// Invented rates. 2024-01-06 is a Saturday: no rate, so Friday's is used.
const RATES = ecbHistoryXml({
	overrides: {
		'2024-01-02': { USD: 1.0956, GBP: 0.86645 },
		'2024-01-03': { USD: 1.0919 },
		'2024-01-05': { USD: 1.0921, GBP: 0.8621 },
	},
});

// An older file from a euro account: the currency in its own column, the amounts as plain numbers.
const EURO_FILE = [
	'Timestamp,Transaction Type,Asset,Quantity Transacted,Spot Price Currency,Spot Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes',
	'2024-01-02T10:00:00Z,Buy,BTC,0.025,EUR,40000.00,1000.00,1014.90,14.90,Bought 0.025 BTC',
	'2024-01-06T09:00:00Z,Sell,ETH,0.5,EUR,2000.00,1000.00,985.10,14.90,Sold 0.5 ETH',
	'2024-01-03T09:00:00Z,Rewards Income,SOL,0.1,EUR,90.00,9.00,9.00,0.00,',
].join('\n');

// A newer file from a pound account: the amounts carry the pound sign.
const POUND_FILE = [
	'Transactions',
	'User,tester',
	'ID,Timestamp,Transaction Type,Asset,Quantity Transacted,Price Currency,Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes',
	'p1,2024-01-02 10:00:00 UTC,Buy,BTC,0.01,GBP,£35000.00,£350.00,"£1,355.20",£5.20,Bought 0.01 BTC',
	'p2,2024-01-05 11:00:00 UTC,Receive,ETH,0.2,GBP,£1800.00,£360.00,£360.00,£0.00,',
	'p3,2024-01-05 12:00:00 UTC,Retail Staking Transfer,SOL,-3,GBP,£80.00,£240.00,£240.00,£0.00,',
	'p4,2024-01-05 12:00:00 UTC,Retail Staking Transfer,SOL,3,GBP,£80.00,£240.00,£240.00,£0.00,',
].join('\n');

const DOLLAR_FILE = [
	'ID,Timestamp,Transaction Type,Asset,Quantity Transacted,Price Currency,Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes',
	'a1,2025-01-02 03:04:05 UTC,Buy,BTC,0.002,USD,$40000.00,$80.00,$81.50,$1.50,Bought 0.002 BTC',
	'a2,2025-02-03 04:05:06 UTC,Sell,ETH,0.5,USD,$2000.00,"$1,000.00","$990.00",$10.00,Sold 0.5 ETH',
].join('\n');

// A file whose amounts use a decimal comma: 81,50 could be 81.50 or 8,150.
const COMMA_FILE = [
	'Timestamp,Transaction Type,Asset,Quantity Transacted,Spot Price Currency,Spot Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes',
	'2024-01-02T10:00:00Z,Buy,BTC,0.002,EUR,"40000,00","80,00","81,50","1,50",Bought 0.002 BTC',
].join('\n');

let fetchMock: ReturnType<typeof vi.fn>;
let ratesAnswer: () => Response;

function as(tenant: string, account: string) {
	state.tenant = tenant;
	state.account = account;
}

async function importFile(content: string) {
	const { POST } = await import('@/pages/api/import/coinbase');
	const body = new FormData();
	body.append('file', new File([content], 'coinbase.csv', { type: 'text/csv' }));
	const res = await POST({ request: new Request('http://localhost/api/import/coinbase', { method: 'POST', body }) } as never);
	return { status: res.status, body: await res.json() };
}

async function pass(opts: { apply?: boolean; from?: number; budgetMs?: number } = {}) {
	const { runCoinbaseStoredPass } = await import('@/lib/import/server/coinbaseStoredPass');
	return runCoinbaseStoredPass(opts);
}

/** A stored row, by coin and signed amount, for the account in use. */
const row = (symbol: string, amount: number, tenant = state.tenant): Row => {
	const found = [...state.rows.values()].find((r) => r.tenant_id === tenant && r.asset_symbol === symbol && r.amount === amount);
	if (!found) throw new Error(`no stored row for ${amount} ${symbol}`);
	return found;
};

/**
 * Puts every stored row back to what the import wrote before the fix: the Total read with only
 * "$" and "," stripped, stored as dollars. So 1014.90 becomes $1,014.90 and £355.20 becomes nothing.
 */
function asTheOldImportStoredThem() {
	for (const [k, r] of state.rows) {
		const raw = state.raw.get(k);
		if (!raw) throw new Error('no saved original row');
		const text = (JSON.parse(raw.row_json) as Record<string, string>)['Total (inclusive of fees and/or spread)'] ?? '';
		const n = text ? Number(text.replace(/[$,]/g, '')) : NaN;
		const old = Number.isFinite(n) ? n : null;
		r.native_currency = 'USD';
		r.native_amount = old;
		r.native_usd = old;
		r.price_source = null;
	}
	state.updates.length = 0;
	state.rebuilds.length = 0;
}

const snapshot = () => JSON.stringify([...state.rows.values()]);

beforeEach(async () => {
	state.rows.clear();
	state.raw.clear();
	state.updates.length = 0;
	state.priceSourceColumn = true;
	state.rebuilds.length = 0;
	as('tenant-euro', 'acct-euro');
	vi.resetModules();
	ratesAnswer = () => new Response(RATES, { status: 200 });
	fetchMock = vi.fn(async () => ratesAnswer());
	vi.stubGlobal('fetch', fetchMock);
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	delete process.env.CRON_SECRET;
});

describe('a file in another currency keeps its currency and is valued at the day\'s rate', () => {
	it('euros as plain numbers: the row says EUR and 1,014.90, and its dollar value is that at the day\'s rate, not $1,014.90', async () => {
		const { status, body } = await importFile(EURO_FILE);
		expect(status).toBe(200);
		expect(body.insertedNormalized).toBe(3);
		expect(body.correctedRows).toBeUndefined();

		const btc = row('BTC', 0.025);
		expect(btc.native_currency).toBe('EUR');
		expect(btc.native_amount).toBe(1014.9);
		expect(btc.native_usd).toBeCloseTo(1014.9 * 1.0956, 5);
		expect(btc.price_source).toBe('ecb:reference-rate');
	});

	it('a sale on a Saturday uses Friday\'s rate, and a reward is converted like a trade', async () => {
		await importFile(EURO_FILE);
		expect(row('ETH', -0.5).native_usd).toBeCloseTo(985.1 * 1.0921, 5);
		const reward = row('SOL', 0.1);
		expect(reward.native_currency).toBe('EUR');
		expect(reward.native_usd).toBeCloseTo(9 * 1.0919, 6);
	});

	it('pounds written with the pound sign are read, where before the row had no value', async () => {
		as('tenant-pound', 'acct-pound');
		const { body } = await importFile(POUND_FILE);
		expect(body.insertedNormalized).toBe(3); // the negative staking leg is still skipped

		const btc = row('BTC', 0.01);
		expect(btc.native_currency).toBe('GBP');
		expect(btc.native_amount).toBe(1355.2);
		expect(btc.native_usd).toBeCloseTo(1355.2 * (1.0956 / 0.86645), 4);
		expect(row('ETH', 0.2).native_usd).toBeCloseTo(360 * (1.0921 / 0.8621), 4);
		expect(row('SOL', 3).native_currency).toBe('GBP');
	});

	it('the rate file is asked for once, and the request names nothing', async () => {
		await importFile(EURO_FILE);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const url = String(fetchMock.mock.calls[0][0]);
		expect(url).toBe('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml');
		expect(url).not.toMatch(/EUR|2024|1014/);
	});
});

describe('a dollar file is stored as it always was', () => {
	it('the values are the file\'s own, nothing is converted and nothing is downloaded', async () => {
		const { body } = await importFile(DOLLAR_FILE);
		expect(body).toEqual({ batchId: expect.any(String), accountId: 'acct-euro', insertedRaw: 2, insertedNormalized: 2, skippedDuplicates: 0 });
		expect(row('BTC', 0.002)).toMatchObject({ native_currency: 'USD', native_amount: 81.5, native_usd: 81.5, price_source: null });
		expect(row('ETH', -0.5)).toMatchObject({ native_currency: 'USD', native_amount: 990, native_usd: 990, price_source: null });
		expect(fetchMock).not.toHaveBeenCalled();
		expect(state.updates).toHaveLength(0);
	});
});

describe('when a value cannot be had, none is stored', () => {
	it('no rate file: the row keeps its currency and amount, with no dollar value', async () => {
		ratesAnswer = () => new Response('unavailable', { status: 503 });
		await importFile(EURO_FILE);
		expect(row('BTC', 0.025)).toMatchObject({ native_currency: 'EUR', native_amount: 1014.9, native_usd: null, price_source: null });
	});

	it('importing again once the rates can be read fills the dollar value in', async () => {
		ratesAnswer = () => new Response('unavailable', { status: 503 });
		await importFile(EURO_FILE);
		vi.resetModules(); // a later request: the failed download is no longer remembered
		ratesAnswer = () => new Response(RATES, { status: 200 });
		const { body } = await importFile(EURO_FILE);
		expect(body.insertedNormalized).toBe(0);
		expect(body.correctedRows).toBe(3);
		expect(row('BTC', 0.025).native_usd).toBeCloseTo(1014.9 * 1.0956, 5);
	});

	it('a decimal comma is not guessed at: the row has no value, and a stored row is not touched', async () => {
		await importFile(COMMA_FILE);
		expect(row('BTC', 0.002)).toMatchObject({ native_currency: 'EUR', native_amount: null, native_usd: null });

		asTheOldImportStoredThem(); // "81,50" read the old way: 8150
		expect(row('BTC', 0.002).native_usd).toBe(8150);
		const { body } = await importFile(COMMA_FILE);
		expect(body.correctedRows).toBeUndefined();
		expect(row('BTC', 0.002).native_usd).toBe(8150);
		expect(await pass({ apply: true })).toMatchObject({ rows: 0, unreadable: 1, corrected: 0 });
	});
});

describe('importing the same file again corrects what the old import stored', () => {
	it('euros stored as dollars become euros at the day\'s rate, and cost basis is rebuilt', async () => {
		await importFile(EURO_FILE);
		asTheOldImportStoredThem();
		expect(row('BTC', 0.025)).toMatchObject({ native_currency: 'USD', native_usd: 1014.9 });

		const { body } = await importFile(EURO_FILE);
		expect(body.insertedNormalized).toBe(0);
		expect(body.skippedDuplicates).toBe(3);
		expect(body.correctedRows).toBe(3);
		const btc = row('BTC', 0.025);
		expect(btc.native_currency).toBe('EUR');
		expect(btc.native_amount).toBe(1014.9);
		expect(btc.native_usd).toBeCloseTo(1014.9 * 1.0956, 5);
		expect(btc.price_source).toBe('ecb:reference-rate');
		expect(state.rebuilds).toEqual(['tenant-euro']);
	});

	it('pounds stored with no value at all get their currency, amount and dollar value', async () => {
		as('tenant-pound', 'acct-pound');
		await importFile(POUND_FILE);
		asTheOldImportStoredThem();
		expect(row('BTC', 0.01)).toMatchObject({ native_currency: 'USD', native_amount: null, native_usd: null });

		const { body } = await importFile(POUND_FILE);
		expect(body.correctedRows).toBe(3);
		expect(row('BTC', 0.01)).toMatchObject({ native_currency: 'GBP', native_amount: 1355.2 });
		expect(row('BTC', 0.01).native_usd).toBeCloseTo(1355.2 * (1.0956 / 0.86645), 4);
	});

	it('a third import corrects nothing more', async () => {
		await importFile(EURO_FILE);
		asTheOldImportStoredThem();
		await importFile(EURO_FILE);
		state.rebuilds.length = 0;
		const { body } = await importFile(EURO_FILE);
		expect(body.correctedRows).toBeUndefined();
		expect(state.rebuilds).toEqual([]);
	});

	it('a value the person changed, a price that was filled in, the category and the notes are left alone', async () => {
		await importFile(EURO_FILE);
		asTheOldImportStoredThem();
		const btc = row('BTC', 0.025);
		btc.native_usd = 1111.11; // edited by hand
		btc.category = 'purchase';
		btc.notes = 'checked against the bank statement';
		const { body } = await importFile(EURO_FILE);
		expect(body.correctedRows).toBe(2);
		expect(btc).toMatchObject({ native_currency: 'USD', native_usd: 1111.11, category: 'purchase', notes: 'checked against the bank statement' });

		as('tenant-pound', 'acct-pound');
		await importFile(POUND_FILE);
		asTheOldImportStoredThem();
		const eth = row('ETH', 0.2);
		eth.native_usd = 455.5; // Fill Missing Prices
		eth.price_source = 'coingecko';
		await importFile(POUND_FILE);
		expect(eth).toMatchObject({ native_currency: 'USD', native_amount: null, native_usd: 455.5, price_source: 'coingecko' });
	});

	it('without the price_source column the values are still corrected', async () => {
		await importFile(EURO_FILE);
		asTheOldImportStoredThem();
		vi.resetModules();
		state.priceSourceColumn = false;
		const { body } = await importFile(EURO_FILE);
		expect(body.correctedRows).toBe(3);
		expect(row('BTC', 0.025).native_currency).toBe('EUR');
		expect(row('BTC', 0.025).price_source).toBeNull();
	});
});

describe('the one-time pass over stored rows', () => {
	/** Three accounts as the old import left them: euros stored as dollars, pounds stored empty, and a dollar account. */
	async function threeOldAccounts() {
		as('tenant-euro', 'acct-euro');
		await importFile(EURO_FILE);
		as('tenant-pound', 'acct-pound');
		await importFile(POUND_FILE);
		as('tenant-usd', 'acct-usd');
		await importFile(DOLLAR_FILE);
		asTheOldImportStoredThem();
	}

	it('by default it only counts: what is stored wrong, what is stored empty, and nothing is changed', async () => {
		await threeOldAccounts();
		const before = snapshot();
		const result = await pass();
		expect(result).toEqual({
			ok: true, applied: false, done: true,
			accounts: 2, rows: 6, storedAsDollars: 3, storedEmpty: 3, waitingForRate: 0, leftAlone: 0,
			noRate: 0, unreadable: 0, corrected: 0, rebuildsAsked: 0,
		});
		expect(snapshot()).toBe(before);
		expect(state.updates).toHaveLength(0);
		expect(state.rebuilds).toEqual([]);
	});

	it('with apply it corrects both kinds from the saved original rows, with no file, and rebuilds cost basis once per account', async () => {
		await threeOldAccounts();
		const result = await pass({ apply: true });
		expect(result).toMatchObject({ ok: true, applied: true, done: true, accounts: 2, rows: 6, corrected: 6, rebuildsAsked: 2 });

		const btc = row('BTC', 0.025, 'tenant-euro');
		expect(btc).toMatchObject({ native_currency: 'EUR', native_amount: 1014.9, price_source: 'ecb:reference-rate' });
		expect(btc.native_usd).toBeCloseTo(1014.9 * 1.0956, 5);
		const pounds = row('BTC', 0.01, 'tenant-pound');
		expect(pounds).toMatchObject({ native_currency: 'GBP', native_amount: 1355.2 });
		expect(pounds.native_usd).toBeCloseTo(1355.2 * (1.0956 / 0.86645), 4);
		expect([...state.rebuilds].sort()).toEqual(['tenant-euro', 'tenant-pound']);
	});

	it('the dollar account is never read past the first look and never changed', async () => {
		await threeOldAccounts();
		await pass({ apply: true });
		expect(row('BTC', 0.002, 'tenant-usd')).toMatchObject({ native_currency: 'USD', native_amount: 81.5, native_usd: 81.5 });
		expect(state.updates.every((u) => !u.args.includes('tenant-usd'))).toBe(true);
		expect(state.rebuilds).not.toContain('tenant-usd');
	});

	it('running it again changes nothing: corrected rows no longer qualify', async () => {
		await threeOldAccounts();
		await pass({ apply: true });
		const before = snapshot();
		state.rebuilds.length = 0;
		const again = await pass({ apply: true });
		expect(again).toMatchObject({ rows: 6, storedAsDollars: 0, storedEmpty: 0, leftAlone: 6, corrected: 0, rebuildsAsked: 0 });
		expect(snapshot()).toBe(before);
		expect(state.rebuilds).toEqual([]);
	});

	it('an edited value and a filled-in price are counted as left alone and stay as they are', async () => {
		await threeOldAccounts();
		const edited = row('BTC', 0.025, 'tenant-euro');
		edited.native_usd = 1111.11;
		const filled = row('ETH', 0.2, 'tenant-pound');
		filled.native_usd = 455.5;
		const result = await pass({ apply: true });
		expect(result).toMatchObject({ rows: 6, storedAsDollars: 2, storedEmpty: 2, leftAlone: 2, corrected: 4 });
		expect(edited).toMatchObject({ native_currency: 'USD', native_usd: 1111.11 });
		expect(filled).toMatchObject({ native_currency: 'USD', native_amount: null, native_usd: 455.5 });
	});

	it('rows stored before accounts existed (no account id) are found and corrected too', async () => {
		await importFile(EURO_FILE);
		asTheOldImportStoredThem();
		for (const [k, r] of [...state.rows]) {
			const raw = state.raw.get(k)!;
			state.rows.delete(k);
			state.raw.delete(k);
			const nk = `tenant-euro||${r.row_hash}`;
			state.rows.set(nk, { ...r, account_id: null });
			state.raw.set(nk, { ...raw, account: null });
		}
		const result = await pass({ apply: true });
		expect(result).toMatchObject({ accounts: 1, rows: 3, corrected: 3 });
		expect(row('BTC', 0.025).native_currency).toBe('EUR');
		expect(state.updates.every((u) => /account_id IS NULL/.test(u.sql))).toBe(true);
	});

	it('it stops when its time is up and says where to continue', async () => {
		await threeOldAccounts();
		const first = await pass({ apply: true, budgetMs: -1 });
		expect(first).toMatchObject({ done: false, next: 1, accounts: 1, corrected: 3 });
		const second = await pass({ apply: true, budgetMs: -1, from: first.next });
		expect(second).toMatchObject({ done: true, accounts: 1, corrected: 3 });
		expect(second.next).toBeUndefined();
	});

	it('without the rate file it does nothing, so a wrong value is never just emptied', async () => {
		await threeOldAccounts();
		const before = snapshot();
		vi.resetModules(); // a later request: the rates read during the imports are no longer in memory
		ratesAnswer = () => new Response('unavailable', { status: 503 });
		const result = await pass({ apply: true });
		expect(result).toMatchObject({ ok: false, error: 'no_rates', corrected: 0 });
		expect(snapshot()).toBe(before);
	});

	it('its result holds numbers and true/false only: no account, no amount', async () => {
		await threeOldAccounts();
		const result = await pass({ apply: true });
		for (const value of Object.values(result)) expect(['number', 'boolean']).toContain(typeof value);
		expect(JSON.stringify(result)).not.toMatch(/tenant-|acct-|1014|1355/);
		const logged = (console.log as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => c.join(' ')).join('\n');
		expect(logged).toContain('[coinbase-pass]');
		expect(logged).not.toMatch(/tenant-|acct-/);
	});
});

describe('GET /api/cron/correct-coinbase-values', () => {
	async function call(query = '', secret: string | null = 'cron-test-secret') {
		const { GET } = await import('@/pages/api/cron/correct-coinbase-values');
		const headers = new Headers();
		if (secret) headers.set('x-cron-secret', secret);
		const res = await GET({ request: new Request(`http://localhost/api/cron/correct-coinbase-values${query}`, { headers }) } as never);
		return { status: res.status, body: await res.json() };
	}

	it('refuses a call without the cron secret, and one made before the secret is set', async () => {
		expect((await call('', 'cron-test-secret')).status).toBe(401); // no secret configured
		process.env.CRON_SECRET = 'cron-test-secret';
		expect((await call('', null)).status).toBe(401);
		expect((await call('?apply=1', 'wrong')).status).toBe(401);
		expect(state.updates).toHaveLength(0);
	});

	it('counts by default and corrects only with apply=1', async () => {
		process.env.CRON_SECRET = 'cron-test-secret';
		await importFile(EURO_FILE);
		asTheOldImportStoredThem();

		const counted = await call();
		expect(counted.status).toBe(200);
		expect(counted.body).toMatchObject({ applied: false, storedAsDollars: 3, corrected: 0 });
		expect(row('BTC', 0.025).native_currency).toBe('USD');

		const applied = await call('?apply=1');
		expect(applied.body).toMatchObject({ applied: true, corrected: 3, done: true });
		expect(row('BTC', 0.025).native_currency).toBe('EUR');
	});

	it('answers 503 when the rate file cannot be read, so the run shows as failed', async () => {
		process.env.CRON_SECRET = 'cron-test-secret';
		ratesAnswer = () => new Response('unavailable', { status: 503 });
		expect((await call('?apply=1')).status).toBe(503);
	});
});
