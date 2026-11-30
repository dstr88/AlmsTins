import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The on-chain pricing pass (src/lib/priceMissingTransactionsForTenant.ts) that every lifecycle
 * rebuild starts in the background. It skips web-address symbols, stops at the first CoinGecko 429
 * and cools down for 15 minutes, remembers misses (no ID: 1 day; no price: 7 days, 90 past the plan's
 * history limit), and runs at most once at a time and once every 10 minutes per tenant.
 * The database, the shared cache table and CoinGecko are all fakes here. No network.
 */

type Row = { id: string; chain: string; token_symbol: string; token_decimals: number; value: string; timestamp: string };

const state = vi.hoisted(() => ({
	cache: new Map<string, { value: unknown; expiresAt: number }>(),
	rows: [] as any[],
	selects: 0,
	updates: [] as unknown[][],
	fetched: [] as string[],
	coinsList: [] as Array<{ id: string; symbol: string; name: string }>,
	listStatus: 200,
	rangeStatus: 200,
	rangeBody: {} as unknown,
	rangePrices: [] as Array<[number, number]>,
	rebuilds: [] as unknown[],
	selectGate: null as Promise<void> | null,
}));

vi.mock('@/lib/tursoCache', () => ({
	getCache: async (key: string) => {
		const hit = state.cache.get(key);
		return hit && hit.expiresAt > Date.now() ? hit.value : null;
	},
	setCache: async (key: string, value: unknown, ttlSec: number) => {
		state.cache.set(key, { value, expiresAt: Date.now() + ttlSec * 1000 });
	},
}));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async ({ sql, args }: { sql: string; args: unknown[] }) => {
			if (/^\s*SELECT/i.test(sql)) {
				state.selects++;
				if (state.selectGate) await state.selectGate;
				return { rows: state.rows };
			}
			if (/^\s*UPDATE transactions/i.test(sql)) {
				state.updates.push(args);
				return { rows: [], rowsAffected: 1 };
			}
			return { rows: [], rowsAffected: 0 };
		},
	},
}));

vi.mock('@/lib/lifecycle', () => ({
	rebuildAssetLifecycles: async (...args: unknown[]) => {
		state.rebuilds.push(args);
	},
}));

const NOW = new Date('2026-11-30T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const TS = '2026-10-01T12:00:00.000Z';

const row = (id: string, token_symbol: string, timestamp = TS): Row => ({
	id,
	chain: 'ethereum',
	token_symbol,
	token_decimals: 18,
	value: '1000000000000000000',
	timestamp,
});

beforeEach(() => {
	vi.resetModules();
	vi.stubEnv('COINGECKO_API_KEY', '');
	vi.useFakeTimers({ toFake: ['Date'], now: NOW });
	state.cache.clear();
	state.rows = [];
	state.selects = 0;
	state.updates = [];
	state.fetched = [];
	state.coinsList = [];
	state.listStatus = 200;
	state.rangeStatus = 200;
	state.rangeBody = null;
	state.rangePrices = [];
	state.rebuilds = [];
	state.selectGate = null;
	vi.stubGlobal('fetch', vi.fn(async (input: string) => {
		const url = String(input);
		state.fetched.push(url);
		if (url.includes('/coins/list')) {
			return new Response(state.listStatus === 200 ? JSON.stringify(state.coinsList) : '{}', { status: state.listStatus });
		}
		if (url.includes('/market_chart/range')) {
			const body = state.rangeStatus === 200 ? { prices: state.rangePrices } : (state.rangeBody ?? {});
			return new Response(JSON.stringify(body), { status: state.rangeStatus });
		}
		if (url.includes('/history')) return new Response(JSON.stringify({}));
		return new Response('{}', { status: 404 });
	}));
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

const load = () => import('../../src/lib/priceMissingTransactionsForTenant');
const skipsOf = (r: any) => r.summary.skippedByReason as Record<string, number>;
const later = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

describe('web-address symbols are spam', () => {
	it('flags web addresses and lets real symbols through', async () => {
		const { isWebAddressSymbol } = await load();
		for (const s of ['RARETRON.IO', 'TRON-USDC.COM', 'WWW.MSTAKE.XYZ', 'PLEXUS-DROP.TOP', 'www.anything', 'https://claim', 'HTTP-AIRDROP', 'Visit.Site', 'eth-gift.vip', 'usdt.cc', 'reward.info', 'drop.gift']) {
			expect(isWebAddressSymbol(s), s).toBe(true);
		}
		for (const s of ['BTC.b', 'WETH.e', 'USDC.e', 'BTC', 'ETH', 'USDC', 'AAVE', 'WBTC', 'stETH', 'UNI-V2', 'BTC.B', 'COM', 'IO']) {
			expect(isWebAddressSymbol(s), s).toBe(false);
		}
	});

	it('skips them before any call and counts them as spam_web_address', async () => {
		state.rows = [row('a', 'RARETRON.IO'), row('b', 'WWW.MSTAKE.XYZ'), row('c', 'TRON-USDC.COM')];
		const { priceMissingTransactionsForTenant } = await load();
		const r: any = await priceMissingTransactionsForTenant('t1');
		expect(state.fetched).toEqual([]);
		expect(r.summary.rejectedByReason.spam_web_address).toBe(3);
	});
});

describe('the first rate limit ends the pass and starts a cool-down', () => {
	it('a 429 on the first lookup stops after one call; a second pass inside 15 minutes makes none', async () => {
		state.rows = [row('a', 'FOO'), row('b', 'BAR'), row('c', 'BAZ')];
		state.listStatus = 429;
		const mod = await load();
		const r1: any = await mod.priceMissingTransactionsForTenant('t1');
		expect(state.fetched).toHaveLength(1);
		expect(skipsOf(r1).rate_limited).toBe(3);

		// Another server instance, with nothing in memory, sees the cool-down in the shared cache.
		mod.resetPricingPassMemoryForTests();
		later(14 * 60 * 1000);
		const r2: any = await mod.priceMissingTransactionsForTenant('t1');
		expect(state.fetched).toHaveLength(1);
		expect(skipsOf(r2).rate_limited).toBe(3);

		later(2 * 60 * 1000);
		state.listStatus = 200;
		await mod.priceMissingTransactionsForTenant('t1');
		expect(state.fetched.length).toBeGreaterThan(1);
	});

	it('a 429 on a price lookup stops the pass and skips the history fallback', async () => {
		state.rows = [row('a', 'ETH'), row('b', 'LINK', '2026-10-02T12:00:00.000Z'), row('c', 'WBTC', '2026-10-03T12:00:00.000Z')];
		state.rangeStatus = 429;
		const { priceMissingTransactionsForTenant } = await load();
		const r: any = await priceMissingTransactionsForTenant('t1');
		expect(state.fetched).toHaveLength(1);
		expect(skipsOf(r).rate_limited).toBe(3);
	});

	it('the one-line summary lists the held-back reasons', async () => {
		const { formatPricingRunOneLiner, createPricingRunSummary, markSkipped, markRejected } = await import('../../src/lib/prices/pricingRunSummary');
		const s = createPricingRunSummary({ runId: 'x' });
		markSkipped(s, 'rate_limited', 4);
		markSkipped(s, 'remembered_no_id', 2);
		markSkipped(s, 'remembered_no_price', 5);
		markRejected(s, 'spam_web_address', 3);
		expect(formatPricingRunOneLiner(s)).toContain('(not asked: spam_web_address=3, rate_limited=4, remembered_no_id=2, remembered_no_price=5)');
	});
});

describe('misses are remembered', () => {
	it('no CoinGecko ID: tried once, remembered next run, tried again after a day', async () => {
		state.rows = [row('a', 'NOTACOIN')];
		state.coinsList = [{ id: 'ethereum', symbol: 'eth', name: 'Ethereum' }];
		const { priceMissingTransactionsForTenant } = await load();
		expect(skipsOf(await priceMissingTransactionsForTenant('t1')).no_coingecko_id).toBe(1);
		expect(skipsOf(await priceMissingTransactionsForTenant('t1')).remembered_no_id).toBe(1);
		later(DAY + 60_000);
		expect(skipsOf(await priceMissingTransactionsForTenant('t1')).no_coingecko_id).toBe(1);
	});

	it('no price for a day: tried once, remembered next run, tried again after 7 days', async () => {
		state.rows = [row('a', 'ETH')];
		const { priceMissingTransactionsForTenant } = await load();
		expect(skipsOf(await priceMissingTransactionsForTenant('t1')).no_price_for_date).toBe(1);
		const calls = state.fetched.length;
		expect(calls).toBe(2); // range, then history

		later(6 * DAY);
		expect(skipsOf(await priceMissingTransactionsForTenant('t1')).remembered_no_price).toBe(1);
		expect(state.fetched).toHaveLength(calls);

		later(DAY + 60_000);
		expect(skipsOf(await priceMissingTransactionsForTenant('t1')).no_price_for_date).toBe(1);
		expect(state.fetched.length).toBeGreaterThan(calls);
	});

	it('past the plan history limit: remembered for 90 days, not 7', async () => {
		state.rows = [row('a', 'ETH')];
		state.rangeStatus = 401;
		state.rangeBody = { error: { status: { error_code: 10012, error_message: 'past 365 days' } } };
		const { priceMissingTransactionsForTenant } = await load();
		await priceMissingTransactionsForTenant('t1');
		expect(state.fetched).toHaveLength(1);
		later(30 * DAY);
		expect(skipsOf(await priceMissingTransactionsForTenant('t1')).remembered_no_price).toBe(1);
		later(61 * DAY);
		expect(skipsOf(await priceMissingTransactionsForTenant('t1')).no_price_for_date).toBe(1);
	});

	it('a miss on a recent day is not remembered (its price may not be published yet)', async () => {
		state.rows = [row('a', 'ETH', '2026-11-29T12:00:00.000Z')];
		const { priceMissingTransactionsForTenant } = await load();
		await priceMissingTransactionsForTenant('t1');
		expect(skipsOf(await priceMissingTransactionsForTenant('t1')).no_price_for_date).toBe(1);
	});
});

describe('one pass at a time, at most every 10 minutes per tenant', () => {
	it('two rebuilds in a row start one pass', async () => {
		state.rows = [];
		let release!: () => void;
		state.selectGate = new Promise<void>((r) => { release = r; });
		const { startBackgroundPricingPass } = await load();
		const first = startBackgroundPricingPass('t1');
		const second = startBackgroundPricingPass('t1');
		expect(await second).toBe('running');
		release();
		expect(await first).toBe('started');
		expect(state.selects).toBe(1);

		expect(await startBackgroundPricingPass('t1')).toBe('too_soon');
		expect(await startBackgroundPricingPass('t2')).toBe('started');
		later(11 * 60 * 1000);
		expect(await startBackgroundPricingPass('t1')).toBe('started');
		expect(state.selects).toBe(3);
	});

	it('another instance that started a pass inside 10 minutes holds this one back', async () => {
		const mod = await load();
		expect(await mod.startBackgroundPricingPass('t1')).toBe('started');
		mod.resetPricingPassMemoryForTests();
		later(5 * 60 * 1000);
		expect(await mod.startBackgroundPricingPass('t1')).toBe('too_soon');
		expect(state.selects).toBe(1);
	});
});

describe('tokens that price are priced as before', () => {
	it('a normal token is priced and the lifecycle rebuild after pricing still runs', async () => {
		state.rows = [row('a', 'ETH'), row('b', 'USDC')];
		state.rangePrices = [[Date.parse(TS), 2500]];
		const { priceMissingTransactionsForTenant } = await load();
		const r: any = await priceMissingTransactionsForTenant('t1');
		expect(r.priced).toBe(2);
		expect(state.updates.map((a) => a[0]).sort()).toEqual([1, 2500]);
		expect(state.rebuilds).toEqual([['t1', { skipPricing: true }]]);
	});
});
