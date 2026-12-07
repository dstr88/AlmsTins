/**
 * GET /api/cron/sync-tron
 *
 * Called weekly by GitHub Actions (.github/workflows/sync-tron.yml, Monday 07:00 UTC).
 * Re-syncs the balance snapshot and the transfer history of every Tron wallet across all tenants.
 * Skips wallets whose snapshot is less than 6 days old.
 *
 * Protected by CRON_SECRET header — never exposes user sessions.
 */

import type { APIRoute } from 'astro';
import { db } from '@/lib/db';
import { syncTronAddress, TRON_WALLET_SQL } from '@/lib/sync/syncTronAddress';
import { syncRunAtNow } from '@/lib/sync/syncRunAt';
import { json } from '@/lib/http';

export const prerender = false;

/** Each wallet reads its history for up to this long per run, the XPR cron's budget (src/lib/sync/syncXprAddress.ts). */
const CRON_WALLET_BUDGET_MS = 40_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const GET: APIRoute = async ({ request }) => {
	const secret = process.env.CRON_SECRET;
	const provided = request.headers.get('x-cron-secret') ?? new URL(request.url).searchParams.get('secret');
	if (!secret || provided !== secret) {
		console.warn('[cron/sync-tron] Unauthorized attempt');
		return json({ error: 'Unauthorized' }, 401, { pretty: true });
	}

	const startedAt = Date.now();
	console.log('[cron/sync-tron] Starting weekly Tron sync');

	const walletsResult = await db.execute(
		`SELECT id, tenant_id, address, label
		 FROM wallets
		 WHERE wallet_type = 'onchain'
		   AND ${TRON_WALLET_SQL}
		 ORDER BY tenant_id, created_at ASC`,
	);
	const wallets = walletsResult.rows as Array<Record<string, unknown>>;
	console.log(`[cron/sync-tron] Found ${wallets.length} Tron wallets`);

	// captured_at is stored as 'YYYY-MM-DD HH:MM:SS' (UTC), so the cut-off is written the same way.
	const staleThreshold = syncRunAtNow(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));

	const results: Array<{ walletId: string; status: 'synced' | 'skipped' | 'failed'; inserted?: number; complete?: boolean; error?: string }> = [];

	for (const row of wallets) {
		const walletId = String(row.id ?? '');
		const tenantId = String(row.tenant_id ?? '');
		const address = String(row.address ?? '');

		const lastSnapResult = await db.execute({
			sql: `SELECT MAX(captured_at) AS last_snap FROM wallet_snapshots
			      WHERE wallet_id = ? AND tenant_id = ? AND chain = 'tron'`,
			args: [walletId, tenantId],
		});
		const lastSnap = (lastSnapResult.rows[0] as Record<string, unknown>)?.last_snap as string | null;
		if (lastSnap && String(lastSnap) > staleThreshold) {
			results.push({ walletId, status: 'skipped' });
			continue;
		}

		try {
			const result = await syncTronAddress(tenantId, address, walletId, { budgetMs: CRON_WALLET_BUDGET_MS });
			console.log(`[cron/sync-tron] wallet done — inserted: ${result.inserted}, txCount: ${result.txCount}, complete: ${result.complete}`);
			if (!result.snapshotWritten) throw new Error('tron balance unavailable');
			results.push({ walletId, status: 'synced', inserted: result.inserted, complete: result.complete });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			console.error('[cron/sync-tron] failed for a wallet:', message);
			results.push({ walletId, status: 'failed', error: message });
		}

		await sleep(2_000);
	}

	const elapsed = Date.now() - startedAt;
	const synced = results.filter((r) => r.status === 'synced').length;
	const skipped = results.filter((r) => r.status === 'skipped').length;
	const failed = results.filter((r) => r.status === 'failed').length;

	console.log(`[cron/sync-tron] Done in ${elapsed}ms — synced: ${synced}, skipped: ${skipped}, failed: ${failed}`);

	return json({ ok: true, elapsed_ms: elapsed, total: wallets.length, synced, skipped, failed, results }, 200, { pretty: true });
};
