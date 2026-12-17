/**
 * Sends one wallet to its own chain's sync. Used by the wallet card's Sync button
 * (/api/wallets/[id]/sync) and the Sync now button on Bookkeeping and Transactions
 * (/api/wallets/sync-all), so both read the same chains the same way.
 *
 * The order of the checks matters:
 *   XPR first: an account name has no shape, so only the wallet's chain tag says so.
 *   Tron before Solana: a Tron address has the shape of a Solana one.
 *   Bitcoin and Litecoin by tag or address shape (utxoChainOf).
 *   Anything else goes to the EVM sync, which skips an address that is not an EVM one.
 *
 * Until Dec 2026 sync-all sent every wallet to the EVM sync, so Sync now read nothing for a
 * Bitcoin, Litecoin, Solana, Tron or XPR wallet.
 */

import type { Wallet } from '@/lib/wallets';
import { syncWalletTransactions, type AllWalletSyncStats, type WalletSyncStats } from '@/lib/sync/syncTransactions';
import { syncUtxoWallet, utxoChainOf } from '@/lib/sync/syncBtcAddress';
import { syncSolanaWallet, isSolanaWallet } from '@/lib/sync/syncSolanaTransactions';
import { syncXprWallet, isXprWallet } from '@/lib/sync/syncXprAddress';
import { syncTronWallet, isTronWalletRow } from '@/lib/sync/syncTronAddress';

export type WalletSyncKind = 'xpr' | 'tron' | 'bitcoin' | 'litecoin' | 'solana' | 'evm';

/** Which sync reads this wallet. Pure. */
export function walletSyncKind(wallet: Pick<Wallet, 'chains' | 'address'>): WalletSyncKind {
	if (isXprWallet(wallet.chains)) return 'xpr';
	if (isTronWalletRow(wallet.chains, wallet.address)) return 'tron';
	const utxo = utxoChainOf(wallet.chains, wallet.address);
	if (utxo) return utxo;
	if (isSolanaWallet(wallet.chains)) return 'solana';
	return 'evm';
}

export interface WalletSyncByChainOptions {
	/** How long the Tron and XPR history reads may run before they stop and resume on the next sync. */
	budgetMs?: number;
	/**
	 * False when the caller pairs transfers and rebuilds the cost basis itself, once, after several
	 * wallets (src/lib/sync/server/walletUpdates.ts). Otherwise each sync starts its own.
	 */
	followUp?: boolean;
}

export async function syncWalletByChain(tenantId: string, wallet: Wallet, opts: WalletSyncByChainOptions = {}): Promise<WalletSyncStats> {
	const budget = opts.budgetMs !== undefined ? { budgetMs: Math.max(0, opts.budgetMs) } : undefined;
	const followUp = opts.followUp !== false;
	const kind = walletSyncKind(wallet);
	switch (kind) {
		case 'xpr': return syncXprWallet(tenantId, wallet.id, wallet.address, budget, followUp);
		case 'tron': return syncTronWallet(tenantId, wallet.id, wallet.address, budget, followUp);
		case 'bitcoin':
		case 'litecoin': return syncUtxoWallet(tenantId, wallet.id, wallet.address, kind, followUp);
		case 'solana': return syncSolanaWallet(tenantId, wallet, followUp);
		default: return syncWalletTransactions(tenantId, wallet);
	}
}

/** Time the Sync now request may spend before it stops starting wallets (Render cuts a request at 30 s). */
export const SYNC_ALL_BUDGET_MS = 22_000;
/** A wallet is not started with less than this left: it is left for the next press instead. */
export const SYNC_ALL_MIN_START_MS = 4_000;
/** The most a single Tron or XPR history read may take inside Sync now. */
export const SYNC_ALL_WALLET_BUDGET_MS = 12_000;

/**
 * Syncs every wallet with its own chain's sync, within SYNC_ALL_BUDGET_MS. A wallet not started
 * because time ran out is listed with skippedReason 'time_budget' and counted in `deferred`:
 * not a failure, and the Sync now message says how many will sync on the next press.
 */
export async function syncAllWalletsByChain(
	tenantId: string,
	wallets: readonly Wallet[],
	opts: { budgetMs?: number; now?: () => number; syncOne?: typeof syncWalletByChain } = {},
): Promise<AllWalletSyncStats & { deferred: number }> {
	const now = opts.now ?? Date.now;
	const syncOne = opts.syncOne ?? syncWalletByChain;
	const started = now();
	const budgetMs = opts.budgetMs ?? SYNC_ALL_BUDGET_MS;
	const perWallet: WalletSyncStats[] = [];
	let totalInserted = 0;
	let totalSkipped = 0;
	let deferred = 0;

	for (const wallet of wallets) {
		const left = budgetMs - (now() - started);
		if (left < SYNC_ALL_MIN_START_MS) {
			deferred += 1;
			perWallet.push({ walletId: wallet.id, totalInserted: 0, totalSkipped: 0, chains: [], skippedReason: 'time_budget' });
			continue;
		}
		try {
			const stats = await syncOne(tenantId, wallet, { budgetMs: Math.min(SYNC_ALL_WALLET_BUDGET_MS, left - 2_000) });
			perWallet.push(stats);
			totalInserted += stats.totalInserted;
			totalSkipped += stats.totalSkipped;
		} catch (error) {
			console.error(`Failed syncing wallet ${wallet.id}`, error instanceof Error ? error.message : error);
			perWallet.push({
				walletId: wallet.id,
				totalInserted: 0,
				totalSkipped: 0,
				chains: [],
				error: error instanceof Error ? error.message : 'sync_failed',
			});
		}
	}

	return { totalWallets: wallets.length, totalInserted, totalSkipped, perWallet, deferred };
}
