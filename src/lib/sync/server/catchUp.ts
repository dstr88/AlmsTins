/**
 * Updates a person's wallets when they come back, in the background of their first visit of the
 * day (noteRequestActivity in src/middleware/app.ts, stampSignIn in src/lib/authRoute.ts).
 *
 * Accounts not used for 30 days are read weekly (src/lib/sync/dueWallets.ts), so whoever returns
 * has wallets up to a week behind. Nothing here asks how long they were away: it reads whatever is
 * more than a day behind, which for someone who visits daily is normally nothing.
 *
 * How far it has got is kept per account (wallet-sync:catchup:<tenant>) for the line the Vault,
 * Addresses and Bookkeeping pages show (GET /api/wallets/updating). Never throws, never awaited by
 * the request that starts it.
 */

import { db } from '@/lib/db';
import { runWithoutDbContext } from '@/lib/dbContext';
import { acquireLock, releaseLock } from '@/lib/cacheLock';
import { deleteCache, getCache, setCache } from '@/lib/tursoCache';
import { longestWaitFirst, walletNeedsCatchUp } from '@/lib/sync/dueWallets';
import { loadWallets, updateWallets, type DueWalletRow } from '@/lib/sync/server/walletUpdates';

/** Wallets not started after this long are left to the hourly job. */
const CATCH_UP_BUDGET_MS = 20 * 60_000;
const LOCK_SECONDS = 30 * 60;
/** Rewritten after each wallet, so a process that dies leaves the line up for ten minutes at most. */
const PROGRESS_TTL_SECONDS = 10 * 60;

const progressKey = (tenantId: string) => `wallet-sync:catchup:${tenantId}`;

export interface CatchUpProgress {
	done: number;
	total: number;
}

/** How far the account's catch-up has got, or null when none is running. */
export async function catchUpProgress(tenantId: string): Promise<CatchUpProgress | null> {
	const v = await getCache<CatchUpProgress>(progressKey(tenantId));
	return v && typeof v.total === 'number' && typeof v.done === 'number' ? { done: v.done, total: v.total } : null;
}

async function accountsOf(userId: string): Promise<string[]> {
	const res = await db.execute({
		sql: `SELECT active_tenant_id AS tenant_id FROM auth_users WHERE id = ? AND active_tenant_id IS NOT NULL
		      UNION
		      SELECT tenant_id FROM tenant_memberships WHERE user_id = ?`,
		args: [userId, userId],
	});
	return (res.rows as Array<Record<string, unknown>>).map((r) => String(r.tenant_id ?? '')).filter(Boolean);
}

async function catchUpTenant(tenantId: string, rows: DueWalletRow[]): Promise<void> {
	const lock = await acquireLock(`lock:wallet-sync:catchup:${tenantId}`, LOCK_SECONDS);
	if (!lock) return;
	const total = rows.length;
	try {
		await setCache(progressKey(tenantId), { done: 0, total }, PROGRESS_TTL_SECONDS);
		const counts = await updateWallets(rows, {
			budgetMs: CATCH_UP_BUDGET_MS,
			onProgress: (done) => setCache(progressKey(tenantId), { done, total }, PROGRESS_TTL_SECONDS),
		});
		console.log(`[wallet-updates] catch-up ${JSON.stringify({ total, ...counts })}`);
	} finally {
		await deleteCache(progressKey(tenantId)).catch(() => {});
		await releaseLock(lock);
	}
}

/** Reads every wallet of this person's accounts that is more than a day behind. */
export async function catchUpAccounts(userId: string, nowMs: number = Date.now()): Promise<void> {
	const behind = (await loadWallets(await accountsOf(userId))).filter((w) => walletNeedsCatchUp(w, nowMs));
	const byTenant = new Map<string, DueWalletRow[]>();
	for (const w of longestWaitFirst(behind)) byTenant.set(w.tenantId, [...(byTenant.get(w.tenantId) ?? []), w]);
	for (const [tenantId, rows] of byTenant) await catchUpTenant(tenantId, rows);
}

/** Starts the catch-up and returns at once. Outside any tenant context: it is a system job. */
export function startCatchUp(userId: string): void {
	if (!userId) return;
	runWithoutDbContext(() => {
		void catchUpAccounts(userId).catch((err) => {
			console.error('[wallet-updates] catch-up failed:', err instanceof Error ? err.message : String(err));
		});
	});
}
