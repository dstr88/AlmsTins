/**
 * GET /api/cron/aave-liquidations
 *
 * Daily (GitHub Actions "Aave Liquidations", 06:23 UTC). For every EVM wallet across all
 * tenants, read its liquidation history from Aave's API, write any new event to the records,
 * and send the notice for events of the last NOTIFY_WITHIN_DAYS days. The weekly Sync Aave job
 * does the same on Mondays; rows are deduplicated by row_hash, so nothing is written twice.
 *
 * Why it exists: until Dec 3, 2026 the liquidation notice was sent only from the Monday sync,
 * so a liquidation on a Thursday reached the records, and the account, the following week.
 *
 * Since Dec 3, 2026 each notice is recorded in account_messages with the mail server's answer,
 * and this check also retries, up to three times within seven days, every liquidation notice that
 * failed or found no mail server (retryFailedMessages). The response adds `notified`,
 * `notifyFailed` and `retried`, numbers only, so a run that writes rows and sends nothing shows
 * in the Actions log at a glance.
 *
 * Protected by CRON_SECRET header. The response carries wallet ids and labels; the workflow
 * prints only its numbers.
 */

import type { APIRoute } from 'astro';
import { db } from '@/lib/db';
import { hasAaveChain } from '@/lib/aave/hasAaveChain';
import { LIQUIDATION_MESSAGE_KIND, syncLiquidations } from '@/lib/aave/syncAaveLiquidations';
import { retryFailedMessages } from '@/lib/accountMessages';
import { json } from '@/lib/http';

export const prerender = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const GET: APIRoute = async ({ request }) => {
	const secret = process.env.CRON_SECRET;
	const provided = request.headers.get('x-cron-secret') ?? new URL(request.url).searchParams.get('secret');
	if (!secret || provided !== secret) {
		console.warn('[cron/aave-liquidations] Unauthorized attempt');
		return json({ error: 'Unauthorized' }, 401, { pretty: true });
	}

	const startedAt = Date.now();
	console.log('[cron/aave-liquidations] Starting daily liquidation check');

	const walletsResult = await db.execute(
		`SELECT id, tenant_id, address, label, chains
		 FROM wallets
		 WHERE wallet_type = 'onchain' OR wallet_type IS NULL
		 ORDER BY tenant_id, created_at ASC`,
	);
	const wallets = walletsResult.rows as Array<Record<string, unknown>>;

	const results: Array<{ walletId: string; label: string; status: 'checked' | 'skipped' | 'failed'; written?: number; notified?: number; notifyFailed?: number; error?: string }> = [];

	for (const row of wallets) {
		const walletId = String(row.id ?? '');
		const tenantId = String(row.tenant_id ?? '');
		const address = String(row.address ?? '');
		const label = String(row.label ?? address.slice(-5));

		if (!hasAaveChain(row.chains, address)) {
			results.push({ walletId, label, status: 'skipped' });
			continue;
		}

		try {
			const { written, notified, notifyFailed } = await syncLiquidations(tenantId, address);
			if (written > 0) console.log(`[cron/aave-liquidations] ${label}: wrote ${written} liquidation(s) to the records, notified ${notified}, notice failed ${notifyFailed}`);
			results.push({ walletId, label, status: 'checked', written, notified, notifyFailed });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			console.error(`[cron/aave-liquidations] Failed ${label}:`, message);
			results.push({ walletId, label, status: 'failed', error: message });
		}

		await sleep(1_500);
	}

	const elapsed = Date.now() - startedAt;
	const checked = results.filter((r) => r.status === 'checked').length;
	const skipped = results.filter((r) => r.status === 'skipped').length;
	const failed = results.filter((r) => r.status === 'failed').length;
	const written = results.reduce((sum, r) => sum + (r.written ?? 0), 0);
	const notified = results.reduce((sum, r) => sum + (r.notified ?? 0), 0);
	const notifyFailed = results.reduce((sum, r) => sum + (r.notifyFailed ?? 0), 0);

	// Notices that failed on an earlier day: sent again from their stored text, same row.
	const retry = await retryFailedMessages({ kind: LIQUIDATION_MESSAGE_KIND });
	const retried = retry.retried;

	console.log(`[cron/aave-liquidations] Done in ${elapsed}ms: checked ${checked}, skipped ${skipped}, failed ${failed}, written ${written}, notified ${notified}, notifyFailed ${notifyFailed}, retried ${retried} (${retry.sent} sent)`);

	return json({ ok: true, elapsed_ms: elapsed, total: wallets.length, checked, skipped, failed, written, notified, notifyFailed, retried, results }, 200, { pretty: true });
};
