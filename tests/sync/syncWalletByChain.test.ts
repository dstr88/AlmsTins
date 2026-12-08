import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('@/lib/db', () => {
	const noDb = (): never => { throw new Error('DB-free unit test: db was called'); };
	return { db: { execute: noDb, batch: noDb } };
});

import { walletSyncKind, syncAllWalletsByChain } from '@/lib/sync/syncWalletByChain';
import { syncFailures, syncFailureMessage } from '@/lib/sync/syncReport';
import type { Wallet } from '@/lib/wallets';

const w = (id: string, address: string, chains: string[] = []): Wallet => ({ id, address, chains, label: null, createdAt: '' });

describe('walletSyncKind', () => {
	it('sends each wallet to its own chain', () => {
		expect(walletSyncKind(w('a', 'protonnz', ['xpr']))).toBe('xpr');
		expect(walletSyncKind(w('a', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'))).toBe('tron');
		expect(walletSyncKind(w('a', 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'))).toBe('bitcoin');
		expect(walletSyncKind(w('a', '0x000000000000000000000000000000000000dead', ['ethereum']))).toBe('evm');
	});
	it('reads a Tron address as Tron even though it has the shape of a Solana one', () => {
		expect(walletSyncKind(w('a', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', ['solana']))).not.toBe('solana');
	});
});

describe('syncAllWalletsByChain', () => {
	const stats = (id: string) => ({ walletId: id, totalInserted: 2, totalSkipped: 1, chains: [{ walletId: id, chain: 'tron', fetched: 3, fetchedNative: 3, fetchedToken: 0, inserted: 2, skipped: 1, highestBlock: 0, highestTimestamp: null, ok: true }] });

	it('syncs every wallet while time is left and leaves the rest for the next press', async () => {
		let t = 0;
		const seenBudgets: Array<number | undefined> = [];
		const syncOne = vi.fn(async (_tenant: string, wallet: Wallet, opts?: { budgetMs?: number }) => {
			seenBudgets.push(opts?.budgetMs);
			t += 10_000;
			return stats(wallet.id);
		});
		const r = await syncAllWalletsByChain('t1', [w('a', 'x'), w('b', 'y'), w('c', 'z')], { budgetMs: 22_000, now: () => t, syncOne });
		expect(syncOne).toHaveBeenCalledTimes(2);
		expect(r.deferred).toBe(1);
		expect(r.perWallet[2]).toMatchObject({ walletId: 'c', skippedReason: 'time_budget' });
		expect(r.totalInserted).toBe(4);
		expect(seenBudgets.every((b) => typeof b === 'number' && b > 0 && b <= 12_000)).toBe(true);
	});

	it('a wallet that throws is a failure, and the others still sync', async () => {
		const syncOne = vi.fn(async (_t: string, wallet: Wallet) => { if (wallet.id === 'a') throw new Error('boom'); return stats(wallet.id); });
		const r = await syncAllWalletsByChain('t1', [w('a', 'x'), w('b', 'y')], { now: () => 0, syncOne });
		expect(r.perWallet[0]).toMatchObject({ walletId: 'a', error: 'boom' });
		expect(syncFailures(r)).toMatchObject({ failedWallets: 1, anySynced: true, deferredWallets: 0 });
	});
});

describe('the Sync now message', () => {
	const S = {
		syncFailedOne: '1 wallet could not be synced{where}.',
		syncFailedMany: '{count} wallets could not be synced{where}.',
		syncFailedWhere: ' on {chains}',
		syncFailedRest: 'The rest synced. Reload.',
		syncFailedNone: 'Nothing was synced.',
		syncDeferred: '{count} more wallet(s) will sync when you press Sync now again.',
	};
	it('says how many wallets wait for the next press, even when nothing failed', () => {
		expect(syncFailureMessage({ failedWallets: 0, failedChains: [], anySynced: true, deferredWallets: 2 }, S, 'en'))
			.toBe('2 more wallet(s) will sync when you press Sync now again. The rest synced. Reload.');
	});
	it('stays silent when everything synced', () => {
		expect(syncFailureMessage({ failedWallets: 0, failedChains: [], anySynced: true, deferredWallets: 0 }, S, 'en')).toBeNull();
	});
});

describe('both buttons use the same dispatch', () => {
	const read = (p: string) => readFileSync(p, 'utf8');
	it('the wallet card and Sync now', () => {
		expect(read('src/pages/api/wallets/[id]/sync.ts')).toContain('syncWalletByChain(tenantId, wallet)');
		expect(read('src/pages/api/wallets/sync-all.ts')).toContain('syncAllWalletsByChain(tenantId');
	});
	it('the message reaches the Bookkeeping page in every language', () => {
		expect(read('src/pages/dashboard/bookkeeping.astro')).toContain('syncDeferred: t.syncDeferred');
		expect(read('src/i18n/dashboard/bookkeeping.ts').match(/syncDeferred: ['"]/g)?.length).toBe(3);
	});
});
