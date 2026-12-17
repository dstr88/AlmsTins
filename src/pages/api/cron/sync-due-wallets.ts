/**
 * GET /api/cron/sync-due-wallets
 *
 * Hourly. Reads the transactions of the wallets whose turn it is, on every chain Sync now reads:
 * about once a day for an account in use, about once a week for one not used in 30 days. A few
 * wallets an hour, longest wait first (src/lib/sync/dueWallets.ts), then the cost basis of each
 * account that got new rows (src/lib/sync/server/walletUpdates.ts).
 *
 * Replaces the five weekly jobs (sync-wallets, sync-btc, sync-solana, sync-tron, sync-xpr) since
 * Dec 2026. Started by the Render clock (src/lib/cron/clockSchedule.ts);
 * .github/workflows/sync-due-wallets.yml runs it by hand.
 *
 * The answer is counts and true/false only. Protected by CRON_SECRET; never touches sessions.
 */
import type { APIRoute } from 'astro';
import { cronSecretMatches } from '@/lib/agentVault/cronAuth';
import { json } from '@/lib/http';
import { accountInUse, pickDueWallets, walletIsDue } from '@/lib/sync/dueWallets';
import { loadWallets, updateWallets } from '@/lib/sync/server/walletUpdates';

export const prerender = false;

/** Wallets not started after this long wait for the next hour. */
const RUN_BUDGET_MS = 35 * 60_000;

export const GET: APIRoute = async ({ request }) => {
	if (!cronSecretMatches(process.env.CRON_SECRET, request.headers.get('x-cron-secret'))) {
		return json({ ok: false, error: 'unauthorized' }, 401, { noStore: true });
	}

	const startedAt = Date.now();
	const wallets = await loadWallets();
	const due = wallets.filter((w) => walletIsDue(w, startedAt)).length;
	const batch = pickDueWallets(wallets, startedAt);
	const counts = await updateWallets(batch, { budgetMs: RUN_BUDGET_MS });

	return json({
		ok: true,
		elapsed_ms: Date.now() - startedAt,
		wallets: wallets.length,
		in_use: wallets.filter((w) => accountInUse(w.lastActiveDay, startedAt)).length,
		due,
		taken: batch.length,
		...counts,
	}, 200, { noStore: true });
};
