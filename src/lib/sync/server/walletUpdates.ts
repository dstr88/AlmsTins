/**
 * Reads the wallets whose turn it is (rules: src/lib/sync/dueWallets.ts). Two callers:
 *   - the hourly job, GET /api/cron/sync-due-wallets, across every account;
 *   - catchUpAccounts (./catchUp.ts), for one person's accounts when they come back.
 *
 * Each wallet goes through syncWalletByChain, the same reader as Sync now. The account's follow-up
 * (pairing transfers, sorting own-wallet transfers, the cost basis rebuild) runs once, after its
 * wallets, and only when something new was read.
 *
 * Every try is kept in the `cache` table (wallet-sync:try:<wallet id>), written as failed before
 * the read and as good after it, so a run that dies part-way leaves the wallet waiting its turn
 * like any failure. A lock per wallet keeps two updates off the same wallet. Log lines name the
 * wallet's id and chain, never its address. Server only; runs with no tenant context.
 */

import { db } from '@/lib/db';
import { acquireLock, releaseLock } from '@/lib/cacheLock';
import { setCache } from '@/lib/tursoCache';
import { DEMO_TENANT_ID } from '@/lib/demo';
import { safeParseChains, type Wallet } from '@/lib/wallets';
import { isEvmAddress } from '@/lib/addressFormats';
import { ensureSyncRunAtFormat, parseSyncRunAt, syncRunAtSql } from '@/lib/sync/syncRunAt';
import { ensureReadThroughColumn } from '@/lib/sync/server/readThroughColumn';
import { ensureAccountActivityColumns } from '@/lib/accountActivity';
import { syncWalletByChain, walletSyncKind } from '@/lib/sync/syncWalletByChain';
import type { WalletSyncStats } from '@/lib/sync/syncTransactions';
import type { DueWalletInput, WalletAttempt } from '@/lib/sync/dueWallets';
import { runTransferMatching } from '@/lib/transferMatcher';
import { autoClassifyOwnWalletTransfers } from '@/lib/autoClassify';
import { rebuildLifecycleAndCaches } from '@/lib/lifecycleRebuild';

const TRY_PREFIX = 'wallet-sync:try:';
const TRY_TTL_SECONDS = 14 * 24 * 60 * 60;
const CLAIM_SECONDS = 30 * 60;
/** The most one Tron or XPR history read may take; it goes on from there next time. */
const WALLET_BUDGET_MS = 40_000;
/** Between wallets, so the free explorers are never hit in a burst. */
const PAUSE_MS = 1_000;

export interface DueWalletRow extends DueWalletInput {
	tenantId: string;
	wallet: Wallet;
}

/** A wallet some sync can read. Sui, Rootstock and hand-kept wallets have none yet. */
export function isReadable(wallet: Pick<Wallet, 'chains' | 'address'>): boolean {
	return walletSyncKind(wallet) !== 'evm' || isEvmAddress(wallet.address);
}

function parseAttempt(value: unknown): WalletAttempt | null {
	try {
		const v = (typeof value === 'string' ? JSON.parse(value) : value) as { at?: unknown; ok?: unknown } | null;
		return v && typeof v.at === 'number' ? { atMs: v.at, ok: v.ok === true } : null;
	} catch {
		return null;
	}
}

/** Every readable wallet with what the rules need, for all accounts or the ones named. Never the demo. */
export async function loadWallets(tenantIds?: readonly string[]): Promise<DueWalletRow[]> {
	if (tenantIds && tenantIds.length === 0) return [];
	// last_run_at once held two formats; rewrite any ISO value left (src/lib/sync/syncRunAt.ts).
	await ensureSyncRunAtFormat();
	await ensureReadThroughColumn().catch(() => {});
	await ensureAccountActivityColumns().catch(() => {});
	const only = tenantIds ? ` AND w.tenant_id IN (${tenantIds.map(() => '?').join(', ')})` : '';
	const result = await db.execute({
		sql: `SELECT w.id, w.tenant_id, w.address, w.label, w.chains, w.is_default, w.created_at,
		             (SELECT MIN(${syncRunAtSql('COALESCE(s.read_through_at, s.last_run_at)')})
		                FROM wallet_sync_state s
		               WHERE s.wallet_id = w.id AND s.tenant_id = w.tenant_id) AS read_through,
		             (SELECT c.value_json FROM cache c WHERE c.cache_key = '${TRY_PREFIX}' || w.id) AS last_try,
		             (SELECT MAX(substr(CAST(COALESCE(u.last_active_on, u.last_login) AS TEXT), 1, 10))
		                FROM auth_users u
		               WHERE u.active_tenant_id = w.tenant_id
		                  OR u.id IN (SELECT m.user_id FROM tenant_memberships m WHERE m.tenant_id = w.tenant_id)) AS last_active
		        FROM wallets w
		       WHERE (w.wallet_type = 'onchain' OR w.wallet_type IS NULL)
		         AND w.address NOT LIKE 'cex:%'
		         AND w.address NOT LIKE 'custom\\_%'
		         AND w.tenant_id <> ?${only}`,
		args: [DEMO_TENANT_ID, ...(tenantIds ?? [])],
	});
	return (result.rows as Array<Record<string, unknown>>)
		.map((r): DueWalletRow => {
			const id = String(r.id ?? '');
			const tenantId = String(r.tenant_id ?? '');
			const read = parseSyncRunAt(r.read_through);
			return {
				id,
				tenantId,
				readThroughMs: Number.isFinite(read) ? read : null,
				lastAttempt: parseAttempt(r.last_try),
				lastActiveDay: r.last_active ? String(r.last_active) : null,
				wallet: {
					id,
					tenantId,
					address: String(r.address ?? ''),
					label: r.label == null ? null : String(r.label),
					chains: safeParseChains(r.chains),
					isDefault: Boolean(r.is_default),
					createdAt: String(r.created_at ?? ''),
				} as Wallet,
			};
		})
		.filter((w) => isReadable(w.wallet));
}

/** Failed when a chain could not be read, partial when a read stopped part-way, else synced. */
function outcomeOf(stats: WalletSyncStats): 'synced' | 'partial' | 'failed' {
	if (stats.error || !stats.chains.length || stats.chains.some((c) => c.ok === false || c.error)) return 'failed';
	return stats.chains.some((c) => c.complete === false) ? 'partial' : 'synced';
}

export interface WalletUpdateCounts {
	/** Read to the present. */
	synced: number;
	/** The read stopped part-way and goes on from there in a few hours. */
	partial: number;
	/** A chain could not be read. Its "Read through" date stays where it was. */
	failed: number;
	/** Another update was already reading the wallet. */
	busy: number;
	/** Not started: the run's time was up. */
	waiting: number;
	inserted: number;
	rebuilt: number;
	rebuild_failed: number;
}

export interface UpdateOptions {
	/** Stop starting wallets after this long. */
	budgetMs: number;
	/** Called after each wallet with how many are finished. */
	onProgress?: (done: number) => Promise<void>;
	now?: () => number;
	pause?: (ms: number) => Promise<unknown>;
}

type Outcome = { result: 'synced' | 'partial' | 'failed' | 'busy'; inserted: number };

async function updateOne(row: DueWalletRow, now: () => number): Promise<Outcome> {
	const claim = await acquireLock(`lock:wallet-sync:${row.id}`, CLAIM_SECONDS);
	if (!claim) return { result: 'busy', inserted: 0 };
	const kind = walletSyncKind(row.wallet);
	try {
		await setCache(TRY_PREFIX + row.id, { at: now(), ok: false }, TRY_TTL_SECONDS);
		const stats = await syncWalletByChain(row.tenantId, row.wallet, { budgetMs: WALLET_BUDGET_MS, followUp: false });
		const result = outcomeOf(stats);
		if (result === 'synced') {
			await setCache(TRY_PREFIX + row.id, { at: now(), ok: true }, TRY_TTL_SECONDS);
		} else {
			const chains = stats.chains.filter((c) => c.ok === false || c.complete === false || c.error).map((c) => c.chain);
			console.warn(`[wallet-updates] ${result}: wallet ${row.id} (${chains.join(', ') || kind})`);
		}
		return { result, inserted: stats.totalInserted };
	} catch (err) {
		console.error(`[wallet-updates] failed: wallet ${row.id} (${kind}):`, err instanceof Error ? err.message : String(err));
		return { result: 'failed', inserted: 0 };
	} finally {
		await releaseLock(claim);
	}
}

/** Reads these wallets in order, then brings each account that got new rows up to date. */
export async function updateWallets(rows: readonly DueWalletRow[], opts: UpdateOptions): Promise<WalletUpdateCounts> {
	const now = opts.now ?? Date.now;
	const pause = opts.pause ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
	const started = now();
	const counts: WalletUpdateCounts = { synced: 0, partial: 0, failed: 0, busy: 0, waiting: 0, inserted: 0, rebuilt: 0, rebuild_failed: 0 };
	const withNewRows = new Set<string>();

	for (let i = 0; i < rows.length; i++) {
		if (now() - started >= opts.budgetMs) {
			counts.waiting = rows.length - i;
			break;
		}
		if (i > 0) await pause(PAUSE_MS);
		const { result, inserted } = await updateOne(rows[i], now);
		counts[result] += 1;
		counts.inserted += inserted;
		if (inserted > 0) withNewRows.add(rows[i].tenantId);
		await opts.onProgress?.(i + 1);
	}

	// In this order, and awaited: a transfer between the person's own wallets has to be paired
	// before the cost basis is rebuilt, or it counts as a disposal until the next rebuild.
	for (const tenantId of withNewRows) {
		try {
			await runTransferMatching(tenantId);
			await autoClassifyOwnWalletTransfers(tenantId);
			await rebuildLifecycleAndCaches(tenantId);
			counts.rebuilt += 1;
		} catch (err) {
			counts.rebuild_failed += 1;
			console.error(`[wallet-updates] books not rebuilt for tenant ${tenantId}:`, err instanceof Error ? err.message : String(err));
		}
	}
	return counts;
}
