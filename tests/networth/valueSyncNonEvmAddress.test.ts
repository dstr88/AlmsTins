import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * Two faults in the value sync (the Vault's Sync button) and the wallet card refresh, fixed Dec 8, 2026.
 *
 * 1. An exchange account is stored as a wallet row with the address `cex:<source>:<id>` and an empty
 *    chain list, which src/lib/wallets.ts reads as Ethereum, Polygon and Avalanche. Neither reader
 *    checked the address, so the account's internal id was sent to Alchemy and Etherscan on every
 *    sync (a custom wallet's `custom_…` id too). Now anything that is not an EVM address is skipped
 *    before any outside call.
 * 2. On Ethereum, an Etherscan error answer was read as a balance of 0 and stored as a $0 snapshot.
 *    Now it is a failed read: no breakdown, so the last good snapshot stays. A real zero balance
 *    still writes one.
 *
 * Every address and id here is invented. No database, no network.
 */

const EVM = '0x00000000000000000000000000000000000000a1';
const CEX = 'cex:coinbase:00000000-0000-4000-8000-000000000001';
const CUSTOM = 'custom_00000000-0000-4000-8000-000000000002';

type ScanAnswer = { status: string; message: string; result: string };
const net = vi.hoisted(() => ({
	hits: [] as string[],
	scanned: [] as string[],
	answer: (_params: Record<string, unknown>): { status: string; message: string; result: string } => ({ status: '1', message: 'OK', result: '0' }),
	wallets: [] as Array<Record<string, unknown>>,
	inserted: [] as Array<{ walletId: string; chain: string; totalUsd: number }>,
}));

const RATE_LIMITED: ScanAnswer = { status: '0', message: 'NOTOK', result: 'Max calls per sec rate limit reached (3/sec)' };
const INVALID_ADDRESS: ScanAnswer = { status: '0', message: 'NOTOK', result: 'Error! Invalid address format' };
const balanceOf = (wei: bigint) => (params: Record<string, unknown>): ScanAnswer =>
	({ status: '1', message: 'OK', result: params.action === 'balance' ? String(wei) : '0' });

// Alchemy is down in every test, so Ethereum is read by the Etherscan fallback in balances.ts.
vi.stubGlobal('fetch', vi.fn(async (url: string) => {
	net.hits.push(String(url));
	return { ok: false, status: 503, json: async () => ({}) };
}));

vi.mock('@/lib/scanSync', async (original) => ({
	...(await original<typeof import('@/lib/scanSync')>()),
	fetchEthereumScan: vi.fn(async (params: Record<string, unknown>) => {
		net.scanned.push(String(params.address));
		return net.answer(params);
	}),
}));
vi.mock('@/lib/coinpaprikaProvider', () => ({
	getTickersUSD: vi.fn(async () => [{ id: 'eth-ethereum', symbol: 'ETH', rank: 2, quotes: { USD: { price: 3000 } } }]),
}));
vi.mock('@/lib/db', () => ({ db: { execute: vi.fn(async () => ({ rows: [] })) } }));
vi.mock('@/lib/wallets', () => ({ getAllActiveWallets: async () => net.wallets }));
vi.mock('@/lib/networth', () => ({
	insertWalletSnapshotFromValueBreakdown: vi.fn(async (b: { walletId: string; chain: string; totalUsd: number }) => {
		net.inserted.push({ walletId: b.walletId, chain: b.chain, totalUsd: b.totalUsd });
	}),
}));

import { computeWalletValue, syncWalletValuesForAllWallets } from '@/lib/sync/syncWalletValue';
import { scanBalanceResult } from '@/lib/balances';

const wallet = (id: string, address: string, chains: string[]) => ({
	id, tenantId: 't1', address, label: id, chains, isDefault: false, createdAt: '2026-01-01', walletType: 'onchain',
});

beforeAll(() => {
	vi.stubEnv('ALCHEMY_API_KEY', 'test-key');
	vi.stubEnv('ETHERSCAN_API_KEY', 'test-key');
});

beforeEach(() => {
	net.hits.length = 0;
	net.scanned.length = 0;
	net.inserted.length = 0;
	net.wallets = [];
	net.answer = balanceOf(0n);
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	for (const level of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function settle<T>(p: Promise<T>): Promise<T> {
	await vi.runAllTimersAsync();
	return p;
}

describe('an address that is not an EVM address is never sent to an EVM reader', () => {
	it.each([
		['an exchange account', CEX],
		['a custom wallet', CUSTOM],
		['a Bitcoin address', 'bc1qexampleexampleexampleexampleexample00'],
		['an empty address', ''],
	])('%s: no outside call and no breakdown', async (_name, address) => {
		const breakdowns = await settle(computeWalletValue('t1', 'w1', address, ['ethereum', 'polygon', 'avalanche'] as never));
		expect(breakdowns).toEqual([]);
		expect(net.hits).toEqual([]);
		expect(net.scanned).toEqual([]);
	});

	it('the sync skips an exchange account and a custom wallet, and still reads the wallet beside them', async () => {
		net.answer = balanceOf(2n * 10n ** 18n);
		net.wallets = [
			// The chain list an exchange account gets from src/lib/wallets.ts (its stored list is empty).
			wallet('cex1', CEX, ['ethereum', 'polygon', 'avalanche']),
			wallet('custom1', CUSTOM, ['ethereum', 'polygon', 'avalanche']),
			wallet('evm1', EVM, ['ethereum']),
		];

		const result = await settle(syncWalletValuesForAllWallets('t1'));

		expect(net.inserted).toEqual([{ walletId: 'evm1', chain: 'ethereum', totalUsd: 6000 }]);
		expect(result.perWallet.map((w) => w.walletId)).toEqual(['evm1']);
		expect(new Set(net.scanned)).toEqual(new Set([EVM]));
		expect(net.hits.join(' ')).not.toMatch(/cex|custom_/);
	});

	it('the wallet card refresh checks the address before its EVM read', () => {
		const source = readFileSync('src/pages/api/wallets/[id]/tokens.ts', 'utf8');
		expect(source).toMatch(/const isEvm\s+= [^;\n]*&& isEvmAddress\(walletAddress\);/);
	});
});

describe('on Ethereum a failed balance read is a failed read, never $0', () => {
	it.each([
		['a rate limit', RATE_LIMITED],
		['an invalid address answer', INVALID_ADDRESS],
	])('%s gives no breakdown, so no snapshot is written', async (_name, answer) => {
		net.answer = () => answer;
		const breakdowns = await settle(computeWalletValue('t1', 'w1', EVM, ['ethereum']));
		expect(breakdowns).toEqual([]);
	});

	it('the sync writes no snapshot for that wallet', async () => {
		net.answer = () => RATE_LIMITED;
		net.wallets = [wallet('evm1', EVM, ['ethereum'])];
		await settle(syncWalletValuesForAllWallets('t1'));
		expect(net.inserted).toEqual([]);
	});

	it('a real zero balance is still a read: an empty breakdown is written', async () => {
		net.answer = balanceOf(0n);
		const breakdowns = await settle(computeWalletValue('t1', 'w1', EVM, ['ethereum']));
		expect(breakdowns).toHaveLength(1);
		expect(breakdowns[0]).toMatchObject({ chain: 'ethereum', totalUsd: 0, tokens: [] });
	});

	it('a balance is read as before', async () => {
		net.answer = balanceOf(2n * 10n ** 18n);
		const [breakdown] = await settle(computeWalletValue('t1', 'w1', EVM, ['ethereum']));
		expect(breakdown.tokens.find((t) => t.symbol === 'ETH')).toMatchObject({ amount: 2, priceUsd: 3000, valueUsd: 6000 });
	});

	it('one token whose read fails is skipped; the rest of the wallet is still read', async () => {
		net.answer = (params) => (params.action === 'balance' ? { status: '1', message: 'OK', result: String(10n ** 18n) } : RATE_LIMITED);
		const [breakdown] = await settle(computeWalletValue('t1', 'w1', EVM, ['ethereum']));
		expect(breakdown.tokens.map((t) => t.symbol)).toEqual(['ETH']);
	});
});

describe('scanBalanceResult', () => {
	it('reads a whole number from a status 1 answer', () => {
		expect(scanBalanceResult({ status: '1', message: 'OK', result: '0' })).toBe(0n);
		expect(scanBalanceResult({ status: '1', message: 'OK', result: '2000000000000000000' })).toBe(2n * 10n ** 18n);
	});

	it('throws on an error answer, a missing result, or text in place of a number', () => {
		expect(() => scanBalanceResult(RATE_LIMITED)).toThrow(/Scan balance error \(ethereum\): NOTOK/);
		expect(() => scanBalanceResult(INVALID_ADDRESS)).toThrow();
		expect(() => scanBalanceResult({ status: '1', message: 'OK' })).toThrow();
		expect(() => scanBalanceResult({ status: '1', message: 'OK', result: 'Error! Invalid address format' })).toThrow();
		expect(() => scanBalanceResult(null)).toThrow();
	});
});
