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
const queries: { sql: string; args: unknown[] }[] = [];
let verifyFails = false;
const lookups: string[] = [];

vi.mock('../../src/lib/accountHistory', () => ({
	MAX_ACCOUNT_HISTORY_ROWS: 20_000,
	accountHistory: async (tenantId: string) => {
		expect(tenantId).toBe('tenant-1');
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
		return { level: 'verified' };
	},
}));
vi.mock('../../src/lib/db', () => ({
	db: {
		execute: async (q: { sql: string; args: unknown[] }) => {
			queries.push(q);
			if (/verify_destinations/.test(q.sql)) {
				if (verifyFails) throw new Error('no table');
				return { rows: [{ address: LISTED }] };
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
});
