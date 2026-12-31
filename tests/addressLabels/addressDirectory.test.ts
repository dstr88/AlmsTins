import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { HistoryRow } from '../../src/lib/historyRows';

/**
 * What the Addresses page loads for the address book (addressDirectory.ts): the account's own
 * history only, no outside service, and a page that still opens when something can't be read.
 */

const FRIEND = `0x${'a'.repeat(40)}`;
const LISTED = `0x${'b'.repeat(40)}`;
const MINE = `0x${'1'.repeat(40)}`;

let history: HistoryRow[] | null | Error = [];
let listed: string[] = [];
const queries: { sql: string; args: unknown[] }[] = [];
let verifyFails = false;
const lookups: string[] = [];
let historyReads = 0;
let lookupsRunning = 0;
let mostAtOnce = 0;

vi.mock('../../src/lib/accountHistory', () => ({
	MAX_ACCOUNT_HISTORY_ROWS: 20_000,
	accountHistory: async (tenantId: string) => {
		expect(tenantId).toBe('tenant-1');
		historyReads++;
		if (history instanceof Error) throw history;
		return history;
	},
}));
vi.mock('../../src/lib/walletIdentity', async (original) => ({
	...(await original<object>()),
	loadWalletDirectory: async (tenantId: string) => {
		expect(tenantId).toBe('tenant-1');
		return { wallets: new Map(), accounts: new Map(), walletsByAddress: new Map(), cexWallets: new Map() };
	},
}));
vi.mock('../../src/lib/verifyEntities', () => ({
	lookupVerifiedAddress: async (a: string) => {
		lookups.push(a);
		lookupsRunning++;
		mostAtOnce = Math.max(mostAtOnce, lookupsRunning);
		await new Promise((r) => setTimeout(r, 5));
		lookupsRunning--;
		return { level: 'verified' };
	},
}));
vi.mock('../../src/lib/db', () => ({
	db: {
		execute: async (q: { sql: string; args: unknown[] }) => {
			queries.push(q);
			if (/verify_destinations/.test(q.sql)) {
				if (verifyFails) throw new Error('no table');
				return { rows: listed.map((address) => ({ address })) };
			}
			return { rows: [] };
		},
	},
}));

const row = (counterparty: string, n = 1): HistoryRow[] =>
	Array.from({ length: n }, (_, i) => ({
		origin: 'onchain', id: `${counterparty}${i}`, ref: { kind: 'wallet', walletId: 'w1' }, source: 'ethereum', chain: 'ethereum', date: '',
		sortKey: '2026-12-01T00:00:00.000Z', direction: 'out', asset: 'ETH', amount: '1', usdValue: '', fee: '', feeAsset: '', txHash: '', counterparty, category: '', notes: '', failed: false,
	}) as unknown as HistoryRow);

const load = async () => {
	const { loadAddressDirectory } = await import('../../src/lib/addressLabels/server/addressDirectory');
	return loadAddressDirectory('tenant-1', { wallets: [{ id: 'w1', address: MINE, label: 'Main' }], labels: [], quarantine: [], lang: 'en' });
};

beforeEach(() => {
	history = [];
	listed = [LISTED];
	historyReads = 0;
	mostAtOnce = 0;
	verifyFails = false;
	queries.length = 0;
	lookups.length = 0;
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('loadAddressDirectory', () => {
	it('gives each address and wallet its counts, and looks up a Verify label only where there is a record', async () => {
		history = [...row(FRIEND, 2), ...row(LISTED)];
		const d = await load();
		expect(d.known).toBe(true);
		expect(d.addresses.find((a) => a.address === FRIEND)).toMatchObject({ sent: 2 });
		expect(d.wallets).toEqual([{ id: 'w1', address: MINE, label: 'Main', count: 3, lastAt: '2026-12-01T00:00:00.000Z' }]);
		expect(lookups).toEqual([LISTED]);
		expect(d.badges).toHaveLength(1);
	});

	it('sends the most used unnamed addresses and counts the rest', async () => {
		const { MAX_UNNAMED } = await import('../../src/lib/addressLabels/server/addressDirectory');
		history = [...row(FRIEND, 3), ...Array.from({ length: MAX_UNNAMED + 4 }, (_, i) => row(`0x${(i + 1000).toString(16).padStart(40, '0')}`)).flat()];
		const d = await load();
		expect(d.addresses).toHaveLength(MAX_UNNAMED);
		expect(d.unnamedLeftOut).toBe(5);
		expect(d.addresses.some((a) => a.address === FRIEND)).toBe(true);
	});

	it('a history too long to read says so, and a failed read keeps the wallets', async () => {
		history = null;
		expect(await load()).toMatchObject({ known: false, tooLarge: true, addresses: [] });
		history = new Error(`cannot read ${FRIEND}`);
		const d = await load();
		expect(d).toMatchObject({ known: false, tooLarge: false });
		expect(d.wallets).toHaveLength(1);
	});

	it('a failed Verify read costs only the badges, and no log line holds an address', async () => {
		history = row(FRIEND);
		verifyFails = true;
		const d = await load();
		expect(d.known).toBe(true);
		expect(d.badges).toEqual([]);
		for (const call of vi.mocked(console.error).mock.calls) expect(call.join(' ')).not.toMatch(/0x[0-9a-f]{8}/i);
	});

	it('writes nothing', async () => {
		history = row(FRIEND);
		await load();
		for (const q of queries) expect(q.sql).toMatch(/^SELECT /);
	});

	it("uses the page's own history read instead of reading it again", async () => {
		const { loadAddressDirectory } = await import('../../src/lib/addressLabels/server/addressDirectory');
		const d = await loadAddressDirectory(
			'tenant-1',
			{ wallets: [{ id: 'w1', address: MINE, label: 'Main' }], labels: [], quarantine: [], lang: 'en' },
			{ history: Promise.resolve(row(FRIEND, 2)) },
		);
		expect(historyReads).toBe(0);
		expect(d.addresses.find((a) => a.address === FRIEND)).toMatchObject({ sent: 2 });
	});

	it('asks for the Verify labels all at once, not one after another', async () => {
		const others = Array.from({ length: 6 }, (_, i) => `0x${String(i + 2).repeat(40)}`);
		listed = others;
		history = others.flatMap((a) => row(a));
		const d = await load();
		expect(lookups.sort()).toEqual([...others].sort());
		expect(mostAtOnce).toBe(others.length);
		expect(d.badges).toHaveLength(others.length);
	});
});

describe('the Addresses page', () => {
	it('reads the history once, shares it, and asks for its other reads together', async () => {
		const { readFileSync } = await import('node:fs');
		const page = readFileSync('src/pages/dashboard/wallets.astro', 'utf8');
		expect(page.match(/accountHistory\(/g)).toHaveLength(1);
		expect(page).toMatch(/loadQuarantineOrNull\(tenantId, \{ history \}\)/);
		expect(page).toMatch(/startAddressDirectory\(tenantId, \{ history \}\)/);
		expect(page.match(/await /g)).toHaveLength(3); // the session, the reads together, the address book
	});
});
