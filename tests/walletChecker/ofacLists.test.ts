import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Every file of the OFAC mirror is loaded, and each line is read by its own format.
 *
 * Before December 16, 2026 only 8 of the mirror's 18 files were loaded, one format per file. OFAC
 * files an address under a currency name, not a chain, so the sanctioned Tron addresses listed
 * under USDT were in no loaded file and a check of one came back with no sanctions match.
 *
 * The addresses are real entries of Treasury's SDN list, read on December 15, 2026. No database
 * and no network: the two threat tables and fetch are stand-ins. One test at the end asks GitHub
 * for the mirror's real file listing; it runs only with RUN_LIVE_OFAC=1.
 */

const store = vi.hoisted(() => ({
	entries: new Map<string, Set<string>>(),
	meta: new Map<string, { content_hash: string | null; refreshed_at: string }>(),
}));

vi.mock('@/lib/db', () => {
	const run = async ({ sql, args = [] }: { sql: string; args?: any[] }) => {
		if (/^\s*CREATE/i.test(sql)) return { rows: [] };
		if (/^DELETE FROM threat_entries WHERE source = \?/.test(sql)) { store.entries.delete(args[0]); return { rows: [] }; }
		if (/^INSERT INTO threat_entries/.test(sql)) {
			for (let i = 0; i < args.length; i += 3) {
				const key = `${args[i]}`;
				if (!store.entries.has(key)) store.entries.set(key, new Set());
				store.entries.get(key)!.add(`${args[i + 1]}|${args[i + 2]}`);
			}
			return { rows: [] };
		}
		if (/^INSERT INTO threat_meta/.test(sql)) { store.meta.set(args[0], { content_hash: args[1], refreshed_at: args[3] }); return { rows: [] }; }
		if (/FROM threat_meta WHERE source = \?/.test(sql)) return { rows: store.meta.has(args[0]) ? [store.meta.get(args[0])] : [] };
		const has = (...values: string[]) => [...store.entries.values()].some((set) => values.some((v) => set.has(`sanctioned|${v}`)));
		if (/kind = 'sanctioned' LIMIT 1/.test(sql)) {
			return { rows: [...store.entries.keys()].some((k) => k.startsWith('ofac_')) ? [{}] : [] };
		}
		if (/kind = 'sanctioned' AND value IN/.test(sql)) return { rows: has(args[0], args[1]) ? [{}] : [] };
		throw new Error(`unexpected query: ${sql}`);
	};
	return { db: { execute: run, batch: async (stmts: any[]) => { for (const s of stmts) await run(s); return []; } } };
});

const TRON_USDT = ['TA3941uFAvmVibSkQ6fMJXxmaSNovX86mz', 'TA39q3p75XRSWYAEaSF7dANtyksoa3sLge'];
const EVM_USDT_MIXED_CASE = '0x175d44451403Edf28469dF03A9280c1197ADb92c';
const EVM_USDT_LOWER = '0xfec8a60023265364d066a1212fde3930f6ae8da7';
const BTC_USDT = '3E6ZCKRrsdPc35chA9Eftp1h3DLW18NFNV';
const BTC_BCH = '18M8bJWMzWHDBMxoLqjHHAffdRy4SrzkfB';
const TRON_TRX = 'TA3rH2A7iHnm6pKH8gr9cK1EZnShnmZdFg';

/** The mirror's 18 files on December 15, 2026. */
const PUBLISHED = ['ARB', 'BCH', 'BSC', 'BSV', 'BTG', 'DASH', 'ETC', 'ETH', 'LTC', 'SOL', 'TRX', 'USDC', 'USDT', 'XBT', 'XMR', 'XRP', 'XVG', 'ZEC'];
const FILES: Record<string, string> = {
	USDT: [...TRON_USDT, EVM_USDT_MIXED_CASE, EVM_USDT_LOWER, BTC_USDT].join('\n') + '\n',
	BCH: `${BTC_BCH}\n`,
	TRX: `${TRON_TRX}\n`,
};

let down: Set<string>;
let listing: unknown;
let fetched: string[];

const fetchStub = async (input: unknown) => {
	const url = String(input);
	fetched.push(url);
	if (url.includes('api.github.com')) return new Response(JSON.stringify(listing), { status: 200 });
	const code = url.match(/sanctioned_addresses_(\w+)\.txt$/)?.[1];
	if (code) return down.has(code) ? new Response('no', { status: 503 }) : new Response(FILES[code] ?? '', { status: 200 });
	if (url.includes('scamsniffer')) return new Response('["bad.example"]', { status: 200 });
	return new Response('{"blacklist":["bad.example"],"whitelist":[]}', { status: 200 });
};
const codesFetched = () => fetched.map((u) => u.match(/sanctioned_addresses_(\w+)\.txt$/)?.[1]).filter(Boolean).sort();

let lists: typeof import('../../src/lib/threatLists');

beforeEach(async () => {
	store.entries.clear();
	store.meta.clear();
	down = new Set();
	fetched = [];
	listing = PUBLISHED.map((c) => ({ name: `sanctioned_addresses_${c}.txt` }));
	vi.stubGlobal('fetch', fetchStub);
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.resetModules();
	lists = await import('../../src/lib/threatLists');
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('the OFAC files', () => {
	it('loads every file the mirror publishes, each as its own source', async () => {
		const out = await lists.refreshThreatLists();
		expect(codesFetched()).toEqual(PUBLISHED);
		for (const code of PUBLISHED) expect(out[`ofac_${code}`]).toBeTypeOf('number');
		expect(out.ofac_USDT).toBe(5);
	});

	it.each([
		['a Tron address listed under USDT', TRON_USDT[0]],
		['another Tron address listed under USDT', TRON_USDT[1]],
		['a Tron address listed under TRX', TRON_TRX],
		['an EVM address published in mixed case, as published', EVM_USDT_MIXED_CASE],
		['the same EVM address pasted in lower case', EVM_USDT_MIXED_CASE.toLowerCase()],
		['an EVM address published in lower case, pasted in upper case', `0x${EVM_USDT_LOWER.slice(2).toUpperCase()}`],
		['a Bitcoin address listed under USDT', BTC_USDT],
		['an address in Bitcoin’s format listed under BCH', BTC_BCH],
	])('finds %s', async (_what, address) => {
		await lists.refreshThreatLists();
		expect(await lists.lookupSanctionedAddress(address)).toBe(true);
	});

	it('does not match a Tron address whose letter case differs (base58 is case-sensitive)', async () => {
		await lists.refreshThreatLists();
		expect(await lists.lookupSanctionedAddress(TRON_USDT[0].toLowerCase())).toBe(false);
	});

	it('one file that cannot be fetched keeps its earlier addresses and drops no other file', async () => {
		await lists.refreshThreatLists();
		down = new Set(['USDT']);
		const out = await lists.refreshThreatLists({ force: true });
		expect(out.ofac_USDT).toBe('error');
		expect(out.ofac_TRX).toBe(1);
		expect(await lists.lookupSanctionedAddress(TRON_USDT[0])).toBe(true);
		expect(await lists.lookupSanctionedAddress(TRON_TRX)).toBe(true);
	});

	it('leaves refreshed_at alone when a file has not changed (warmCache.ts reads it as "last changed")', async () => {
		await lists.refreshThreatLists();
		store.meta.get('ofac_USDT')!.refreshed_at = '2026-01-01T00:00:00.000Z';
		expect((await lists.refreshThreatLists()).ofac_USDT).toBe('unchanged');
		expect(store.meta.get('ofac_USDT')!.refreshed_at).toBe('2026-01-01T00:00:00.000Z');
	});
});

describe('ofacEntries', () => {
	it('skips blank lines, comments and lines that are no address', () => {
		expect(lists.ofacEntries(`\n# note\nshort\ntwo words in this line\n  ${TRON_TRX}  \r\n`)).toEqual([{ kind: 'sanctioned', value: TRON_TRX }]);
	});
});

describe('refreshThreatListsIfStale', () => {
	const settle = () => new Promise((r) => setTimeout(r, 20));

	it('loads a file that has never loaded, although the others are fresh', async () => {
		await lists.refreshThreatLists();
		store.meta.delete('ofac_USDT');
		store.entries.delete('ofac_USDT');
		expect(await lists.lookupSanctionedAddress(TRON_USDT[0])).toBe(false);
		lists.refreshThreatListsIfStale();
		await settle();
		expect(await lists.lookupSanctionedAddress(TRON_USDT[0])).toBe(true);
	});

	it('fetches nothing when every file has loaded and is fresh', async () => {
		await lists.refreshThreatLists();
		fetched = [];
		lists.refreshThreatListsIfStale();
		await settle();
		expect(fetched).toEqual([]);
	});
});

describe('unloadedOfacFiles', () => {
	it('is empty when every published file is loaded', async () => {
		expect(await lists.unloadedOfacFiles()).toEqual([]);
	});

	it('names a published file that is not loaded, and ignores files that are no list', async () => {
		listing = [...(listing as object[]), { name: 'sanctioned_addresses_DOGE.txt' }, { name: 'README.md' }];
		expect(await lists.unloadedOfacFiles()).toEqual(['sanctioned_addresses_DOGE.txt']);
	});

	it('throws when the listing holds no list files, so it never reads as "nothing missing"', async () => {
		listing = [];
		await expect(lists.unloadedOfacFiles()).rejects.toThrow();
	});
});

// Opt-in, needs the network: RUN_LIVE_OFAC=1 npx vitest run tests/walletChecker/ofacLists.test.ts
describe.skipIf(process.env.RUN_LIVE_OFAC !== '1')('the live mirror', () => {
	it('publishes no file that is not loaded', async () => {
		vi.unstubAllGlobals();
		expect(await lists.unloadedOfacFiles()).toEqual([]);
	});
});
