/**
 * POST /api/import/tron-sync
 *
 * Reads Tron wallets through TronGrid and imports any new TRX and USDT transfers into
 * import_transactions. Also writes a wallet_snapshot so the Portfolio tin reflects the current
 * balance (TRX, staked TRX included, and USDT).
 *
 * Request body (JSON, optional):
 *   { walletId: "…" }   sync one stored Tron wallet
 *   {}                  sync every Tron wallet stored for this tenant (Sync Tins)
 *
 * A balance TronGrid cannot answer writes no snapshot and counts as failed ("unavailable"), never
 * as zero. A long history is read over several syncs: `complete` is false while more remains.
 */

import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { runTransferMatching } from '@/lib/transferMatcher';
import { autoClassifyOwnWalletTransfers } from '@/lib/autoClassify';
import { logActivity } from '@/lib/activityLog';
import { db } from '@/lib/db';
import { syncTronAddress, TRON_SYNC_BUDGET_MS, TRON_WALLET_SQL } from '@/lib/sync/syncTronAddress';
import { json } from '@/lib/http';

export const prerender = false;

/** All wallets of one request share this much time, so the answer comes back inside Render's 30 seconds. */
const REQUEST_BUDGET_MS = 18_000;

export const POST: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return new Response('Unauthorized', { status: 401 });
	const { tenantId } = session;

	const body = await request.json().catch(() => ({}));
	const walletId = typeof body?.walletId === 'string' ? body.walletId.trim() : '';

	const res = await db.execute({
		sql: `SELECT id, address FROM wallets
		      WHERE tenant_id = ?
		        AND ${TRON_WALLET_SQL}
		        ${walletId ? 'AND id = ?' : ''}
		      ORDER BY created_at ASC
		      LIMIT 20`,
		args: walletId ? [tenantId, walletId] : [tenantId],
	});
	const targets = (res.rows as Array<Record<string, unknown>>)
		.map((r) => ({ id: String(r.id ?? ''), address: String(r.address ?? '').trim() }))
		.filter((t) => t.id && t.address);

	if (!targets.length) {
		return json({ error: 'No Tron wallet found. Add a Tron wallet first.' }, 400, { noStore: true });
	}

	const started = Date.now();
	let inserted = 0;
	let skipped = 0;
	let fetched = 0;
	let snapshots = 0;
	let failed = 0;
	let complete = true;
	const perWallet: Array<{ walletId: string; inserted: number; skipped: number; complete: boolean; snapshot: boolean }> = [];

	for (const t of targets) {
		const left = REQUEST_BUDGET_MS - (Date.now() - started);
		try {
			// A wallet with no time left still gets its balance; its history waits for the next sync.
			const result = await syncTronAddress(tenantId, t.address, t.id, { budgetMs: Math.max(0, Math.min(TRON_SYNC_BUDGET_MS, left)) });
			inserted += result.inserted;
			skipped += result.skipped;
			fetched += result.txCount;
			if (result.snapshotWritten) snapshots += 1;
			else failed += 1;
			if (!result.complete) complete = false;
			perWallet.push({ walletId: t.id, inserted: result.inserted, skipped: result.skipped, complete: result.complete, snapshot: result.snapshotWritten });
		} catch (err) {
			console.error('[tron-sync] failed for a wallet', err instanceof Error ? err.message : err);
			failed += 1;
			complete = false;
			perWallet.push({ walletId: t.id, inserted: 0, skipped: 0, complete: false, snapshot: false });
		}
	}

	void runTransferMatching(tenantId);
	void autoClassifyOwnWalletTransfers(tenantId);
	logActivity(tenantId, 'import', `${inserted} imported, ${skipped} skipped`, { inserted, skipped, complete }, { source: 'tron_sync', chain: 'tron' });

	return json({ inserted, skipped, fetched, snapshots, failed, complete, wallets: targets.length, perWallet }, 200, { noStore: true });
};
