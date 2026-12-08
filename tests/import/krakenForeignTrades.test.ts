import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ecbHistoryXml } from '../helpers/ecbFixture';

/**
 * Kraken trades paid in a currency other than the US dollar.
 *
 * Until Dec 8, 2026 the import stored the money side's amount as US dollars whatever its
 * currency: 1,000 euros became $1,000 and 150,000 yen became $150,000, and cost basis and gains
 * were built on that. Now the row keeps the real currency and amount, and its dollar value is
 * converted at the European Central Bank's rate for the trade's day. Importing the same file again
 * corrects rows an earlier import stored wrong.
 *
 * The database is an in-memory fake that applies the same conditions as the statements (the
 * statements themselves were run against a real Postgres with single-precision columns on
 * Dec 8, 2026). The rate file is a fake. Every amount, rate and id is invented.
 */

const TENANT = 'tenant-kraken-fx';
const ACCT = 'acct-kraken-fx';

type Row = Record<string, string | number | null>;

const state = vi.hoisted(() => ({
	rows: new Map<string, Record<string, string | number | null>>(),
	raw: new Set<string>(),
	updates: [] as Array<{ sql: string; args: unknown[] }>,
	priceSourceColumn: true,
	rebuilds: 0,
}));

vi.mock('@/lib/db', () => {
	const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.005, Math.abs(b) * 0.00001);
	const run = (sql: string, args: unknown[]) => {
		if (/information_schema/i.test(sql)) {
			if (/price_source/.test(sql)) return { rows: state.priceSourceColumn ? [{ name: 'price_source' }] : [], rowsAffected: 0 };
			return { rows: [{ name: 'import_transactions' }, { name: 'sui_transactions' }], rowsAffected: 0 };
		}
		if (/ALTER TABLE/i.test(sql)) throw new Error('no ALTER in this test');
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
				tenant_id: args[1] as string, source: args[2] as string, account_id: args[3] as string,
				timestamp_utc: args[6] as string, currency: args[8] as string, amount: args[9] as number,
				native_currency: args[12] as string, native_amount: args[13] as number | null, native_usd: args[14] as number | null,
				kind: args[16] as string, direction: args[18] as string, asset_symbol: args[19] as string,
				category: null, notes: null, price_source: null, row_hash: hash,
			});
			return { rows: [], rowsAffected: 1 };
		}
		if (/UPDATE import_transactions SET price_source = \?/i.test(sql)) {
			state.updates.push({ sql, args });
			const [source, tenant, account, hash] = args as string[];
			const row = state.rows.get(hash);
			if (!row || row.tenant_id !== tenant || row.account_id !== account || row.price_source !== null) return { rows: [], rowsAffected: 0 };
			row.price_source = source;
			return { rows: [], rowsAffected: 1 };
		}
		if (/UPDATE import_transactions SET native_currency = \?/i.test(sql)) {
			state.updates.push({ sql, args });
			const withSource = /price_source = \?/.test(sql);
			const a = [...args];
			const currency = a.shift() as string;
			const nativeAmount = a.shift() as number | null;
			const nativeUsd = a.shift() as number | null;
			const source = withSource ? (a.shift() as string | null) : undefined;
			const [tenant, account, hash, amount, , waitingCurrency] = a as [string, string, string, number, number, string | undefined];
			const row = state.rows.get(hash);
			if (!row || row.tenant_id !== tenant || row.account_id !== account) return { rows: [], rowsAffected: 0 };
			const oldFault = row.native_currency === 'USD' && row.native_usd !== null && near(row.native_usd as number, amount);
			const waiting = /OR \(native_currency = \? AND native_usd IS NULL\)/.test(sql)
				&& row.native_currency === waitingCurrency && row.native_usd === null;
			if (!oldFault && !waiting) return { rows: [], rowsAffected: 0 };
			row.native_currency = currency;
			row.native_amount = nativeAmount;
			row.native_usd = nativeUsd;
			if (withSource) row.price_source = source ?? null;
			return { rows: [], rowsAffected: 1 };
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
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => ({ tenantId: TENANT, isDemo: false }) }));
vi.mock('@/lib/cexSnapshot', () => ({ snapshotCexAccount: vi.fn(async () => {}) }));
vi.mock('@/lib/transferMatcher', () => ({ runTransferMatching: vi.fn(async () => {}) }));
vi.mock('@/lib/autoClassify', () => ({ autoClassifyOwnWalletTransfers: vi.fn(async () => 0) }));
vi.mock('@/lib/activityLog', () => ({ logActivity: vi.fn() }));
vi.mock('@/lib/lifecycle', () => ({ rebuildAssetLifecycles: vi.fn(async () => { state.rebuilds++; }) }));

// Invented rates. 2024-01-06 is a Saturday: no rate, so Friday's is used.
const RATES = ecbHistoryXml({
	overrides: {
		'2024-01-02': { USD: 1.0956, GBP: 0.86645, JPY: 155.68 },
		'2024-01-03': { USD: 1.0919, JPY: 156.16 },
		'2024-01-05': { USD: 1.0921, GBP: 0.8621 },
	},
});

const HEADER = '"txid","refid","time","type","subtype","aclass","asset","amount","fee","balance"';
const FILE = [
	HEADER,
	// Bought 0.025 BTC for 1,000 euros.
	'"L1","R1","2024-01-02 10:00:00","trade","","currency","ZEUR","-1000.0000","1.6000","0.0000"',
	'"L2","R1","2024-01-02 10:00:00","trade","","currency","XXBT","0.0250000000","0.0000000000","0.0250000000"',
	// Bought 0.25 ETH for 500 pounds, on a Saturday.
	'"L3","R2","2024-01-06 09:00:00","trade","","currency","ZGBP","-500.0000","0.8000","0.0000"',
	'"L4","R2","2024-01-06 09:00:00","trade","","currency","XETH","0.2500000000","0.0000000000","0.2500000000"',
	// Bought 0.023 BTC for 150,000 yen.
	'"L5","R3","2024-01-03 09:00:00","trade","","currency","ZJPY","-150000.00","0.00","0.00"',
	'"L6","R3","2024-01-03 09:00:00","trade","","currency","XXBT","0.0230000000","0.0000000000","0.0480000000"',
	// Bought 0.0022 BTC for 100 dollars.
	'"L7","R4","2024-01-03 12:00:00","trade","","currency","ZUSD","-100.0000","0.2600","0.0000"',
	'"L8","R4","2024-01-03 12:00:00","trade","","currency","XXBT","0.0022000000","0.0000000000","0.0502000000"',
	// A staking reward: no money side.
	'"L9","R5","2024-01-04 10:00:00","staking","","currency","DOT.S","0.5000000000","0.0000000000","0.5000000000"',
	// Sold 0.01 BTC for 400 euros.
	'"L10","R6","2024-01-05 10:00:00","trade","","currency","XXBT","-0.0100000000","0.0000000000","0.0402000000"',
	'"L11","R6","2024-01-05 10:00:00","trade","","currency","ZEUR","400.0000","0.6400","400.0000"',
].join('\n');

const DOLLARS_ONLY = [
	HEADER,
	'"L7","R4","2024-01-03 12:00:00","trade","","currency","ZUSD","-100.0000","0.2600","0.0000"',
	'"L8","R4","2024-01-03 12:00:00","trade","","currency","XXBT","0.0022000000","0.0000000000","0.0502000000"',
].join('\n');

let fetchMock: ReturnType<typeof vi.fn>;
let ratesAnswer: () => Response;

async function importFile(content: string) {
	const { POST } = await import('@/pages/api/import/kraken');
	const body = new FormData();
	body.append('file', new File([content], 'kraken-ledgers.csv', { type: 'text/csv' }));
	const res = await POST({ request: new Request('http://localhost/api/import/kraken', { method: 'POST', body }) } as never);
	return { status: res.status, body: await res.json() };
}

/** The stored row of a coin side, by coin and signed amount. */
const row = (symbol: string, amount: number): Row => {
	const found = [...state.rows.values()].find((r) => r.asset_symbol === symbol && r.amount === amount);
	if (!found) throw new Error(`no stored row for ${amount} ${symbol}`);
	return found;
};

beforeEach(async () => {
	state.rows.clear();
	state.raw.clear();
	state.updates.length = 0;
	state.priceSourceColumn = true;
	state.rebuilds = 0;
	vi.resetModules();
	ratesAnswer = () => new Response(RATES, { status: 200 });
	fetchMock = vi.fn(async () => ratesAnswer());
	vi.stubGlobal('fetch', fetchMock);
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('a trade paid in another currency keeps its currency and is valued at the day\'s rate', () => {
	it('euros: the row says EUR and 1,000, and its dollar value is 1,000 at that day\'s rate, not $1,000', async () => {
		const { status, body } = await importFile(FILE);
		expect(status).toBe(200);
		expect(body.insertedNormalized).toBe(6);

		const btc = row('BTC', 0.025);
		expect(btc.native_currency).toBe('EUR');
		expect(btc.native_amount).toBe(1000);
		expect(btc.native_usd).toBeCloseTo(1095.6, 6);
		expect(btc.price_source).toBe('ecb:reference-rate');
	});

	it('pounds on a Saturday use Friday\'s rate, through the euro', async () => {
		await importFile(FILE);
		const eth = row('ETH', 0.25);
		expect(eth.native_currency).toBe('GBP');
		expect(eth.native_amount).toBe(500);
		expect(eth.native_usd).toBeCloseTo(500 * (1.0921 / 0.8621), 5);
		expect(eth.price_source).toBe('ecb:reference-rate');
	});

	it('yen: 150,000 yen is about a thousand dollars, never $150,000', async () => {
		await importFile(FILE);
		const btc = row('BTC', 0.023);
		expect(btc.native_currency).toBe('JPY');
		expect(btc.native_amount).toBe(150000);
		expect(btc.native_usd).toBeCloseTo(150000 * (1.0919 / 156.16), 5);
		expect(btc.native_usd as number).toBeLessThan(1100);
	});

	it('a sale for euros is converted the same way', async () => {
		await importFile(FILE);
		const sold = row('BTC', -0.01);
		expect(sold.direction).toBe('out');
		expect(sold.native_currency).toBe('EUR');
		expect(sold.native_amount).toBe(400);
		expect(sold.native_usd).toBeCloseTo(400 * 1.0921, 6);
	});

	it('a dollar trade is stored exactly as before, with no price source', async () => {
		await importFile(FILE);
		const btc = row('BTC', 0.0022);
		expect(btc).toMatchObject({ native_currency: 'USD', native_amount: 100, native_usd: 100, price_source: null });
	});

	it('a row with no money side (staking) has no value, as before', async () => {
		await importFile(FILE);
		expect(row('DOT.S', 0.5)).toMatchObject({ native_currency: 'USD', native_amount: null, native_usd: null, price_source: null });
	});

	it('the money rows themselves are still not stored', async () => {
		await importFile(FILE);
		expect([...state.rows.values()].map((r) => r.asset_symbol).sort()).toEqual(['BTC', 'BTC', 'BTC', 'BTC', 'DOT.S', 'ETH']);
	});

	it('a first import corrects nothing and says nothing about corrections', async () => {
		const { body } = await importFile(FILE);
		expect(body).not.toHaveProperty('correctedRows');
		expect(state.rebuilds).toBe(0);
	});
});

describe('the rate file', () => {
	it('is downloaded once for the whole file', async () => {
		await importFile(FILE);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(String(fetchMock.mock.calls[0][0])).toBe('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml');
	});

	it('is not downloaded for a file with only dollar trades', async () => {
		const { body } = await importFile(DOLLARS_ONLY);
		expect(body.insertedNormalized).toBe(1);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(row('BTC', 0.0022)).toMatchObject({ native_currency: 'USD', native_usd: 100 });
	});

	it('when it cannot be read, the row keeps its currency and amount and has NO dollar value: a missing price, never a wrong one', async () => {
		ratesAnswer = () => new Response('unavailable', { status: 503 });
		const { status } = await importFile(FILE);
		expect(status).toBe(200);
		expect(row('BTC', 0.025)).toMatchObject({ native_currency: 'EUR', native_amount: 1000, native_usd: null, price_source: null });
		expect(row('BTC', 0.023)).toMatchObject({ native_currency: 'JPY', native_amount: 150000, native_usd: null });
		expect(row('BTC', 0.0022)).toMatchObject({ native_currency: 'USD', native_usd: 100 }); // dollars need no rate
	});
});

describe('importing the same file again corrects what an earlier import stored wrong', () => {
	/** Puts the rows back the way the old import stored them: the foreign amount as dollars. */
	function asTheOldImportStoredThem() {
		for (const r of state.rows.values()) {
			if (r.native_currency !== 'USD') {
				r.native_usd = r.native_amount;
				r.native_currency = 'USD';
				r.price_source = null;
			}
		}
	}

	it('the old fault is corrected: currency, amount, dollar value and price source', async () => {
		await importFile(FILE);
		asTheOldImportStoredThem();
		expect(row('BTC', 0.023)).toMatchObject({ native_currency: 'USD', native_usd: 150000 }); // the fault

		const { body } = await importFile(FILE);
		expect(body.insertedNormalized).toBe(0);
		expect(body.correctedRows).toBe(4);
		expect(row('BTC', 0.025)).toMatchObject({ native_currency: 'EUR', native_amount: 1000, price_source: 'ecb:reference-rate' });
		expect(row('BTC', 0.025).native_usd).toBeCloseTo(1095.6, 6);
		expect(row('BTC', 0.023).native_currency).toBe('JPY');
		expect(row('BTC', 0.023).native_usd as number).toBeLessThan(1100);
		expect(row('ETH', 0.25).native_currency).toBe('GBP');
		expect(row('BTC', -0.01).native_usd).toBeCloseTo(400 * 1.0921, 6);
	});

	it('cost basis is built again after a correction', async () => {
		await importFile(FILE);
		asTheOldImportStoredThem();
		await importFile(FILE);
		expect(state.rebuilds).toBe(1);
	});

	it('a value the person edited is left alone', async () => {
		await importFile(FILE);
		asTheOldImportStoredThem();
		row('BTC', 0.025).native_usd = 1090; // they looked it up and typed it in

		const { body } = await importFile(FILE);
		expect(body.correctedRows).toBe(3);
		expect(row('BTC', 0.025)).toMatchObject({ native_currency: 'USD', native_usd: 1090, price_source: null });
	});

	it('category and notes are never touched', async () => {
		await importFile(FILE);
		asTheOldImportStoredThem();
		Object.assign(row('BTC', 0.025), { category: 'purchase', notes: 'my first buy' });
		await importFile(FILE);
		expect(row('BTC', 0.025)).toMatchObject({ native_currency: 'EUR', category: 'purchase', notes: 'my first buy' });
	});

	it('a dollar trade and a row with no money side are never candidates', async () => {
		await importFile(FILE);
		asTheOldImportStoredThem();
		await importFile(FILE);
		const corrections = state.updates.filter((u) => /SET native_currency = \?/.test(u.sql));
		expect(corrections).toHaveLength(4); // the four trades paid in another currency, nothing else
		expect(row('BTC', 0.0022)).toMatchObject({ native_currency: 'USD', native_usd: 100 });
		expect(row('DOT.S', 0.5)).toMatchObject({ native_currency: 'USD', native_usd: null });
	});

	it('rows already right are not changed, and a third import corrects nothing', async () => {
		await importFile(FILE);
		const before = JSON.stringify([...state.rows.values()]);
		const { body } = await importFile(FILE);
		expect(body).not.toHaveProperty('correctedRows');
		expect(JSON.stringify([...state.rows.values()])).toBe(before);
		expect(state.rebuilds).toBe(0);
	});

	it('with no rate to be had, the wrong dollar value is still taken off the row', async () => {
		await importFile(FILE);
		asTheOldImportStoredThem();
		vi.resetModules(); // a new process: the rates are not in memory
		ratesAnswer = () => new Response('unavailable', { status: 503 });

		const { body } = await importFile(FILE);
		expect(body.correctedRows).toBe(4);
		expect(row('BTC', 0.023)).toMatchObject({ native_currency: 'JPY', native_amount: 150000, native_usd: null, price_source: null });
	});

	it('a row imported while no rate could be read is valued once there is one', async () => {
		ratesAnswer = () => new Response('unavailable', { status: 503 });
		await importFile(FILE);
		expect(row('BTC', 0.025).native_usd).toBeNull();

		vi.resetModules();
		ratesAnswer = () => new Response(RATES, { status: 200 });
		const { body } = await importFile(FILE);
		expect(body.correctedRows).toBe(4);
		expect(row('BTC', 0.025).native_usd).toBeCloseTo(1095.6, 6);
		expect(row('BTC', 0.025).price_source).toBe('ecb:reference-rate');
	});

	it('a price Fill Missing Prices put on such a row is left alone', async () => {
		ratesAnswer = () => new Response('unavailable', { status: 503 });
		await importFile(FILE);
		Object.assign(row('BTC', 0.025), { native_usd: 1101.25, price_source: 'coingecko:history' });

		vi.resetModules();
		ratesAnswer = () => new Response(RATES, { status: 200 });
		const { body } = await importFile(FILE);
		expect(body.correctedRows).toBe(3);
		expect(row('BTC', 0.025)).toMatchObject({ native_usd: 1101.25, price_source: 'coingecko:history' });
	});

	it('works without the price_source column: the values are corrected and the column is not named', async () => {
		state.priceSourceColumn = false;
		await importFile(FILE);
		asTheOldImportStoredThem();
		state.updates.length = 0;

		const { body } = await importFile(FILE);
		expect(body.correctedRows).toBe(4);
		expect(state.updates.every((u) => !/price_source/.test(u.sql))).toBe(true);
		expect(row('BTC', 0.025).native_currency).toBe('EUR');
	});

	it('every correction is scoped to the tenant, the account and the row', async () => {
		await importFile(FILE);
		asTheOldImportStoredThem();
		state.updates.length = 0;
		await importFile(FILE);
		for (const u of state.updates) {
			expect(u.sql).toMatch(/WHERE tenant_id = \? AND source = 'kraken' AND account_id = \? AND row_hash = \?/);
			expect(u.args).toContain(TENANT);
			expect(u.args).toContain(ACCT);
		}
	});
});
