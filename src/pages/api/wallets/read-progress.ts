/**
 * GET /api/wallets/read-progress: how far each of the account's wallets has been read
 * (src/lib/sync/readProgress.ts) and, for wallets whose history is stored per wallet, whether the
 * history adds up to the balance (src/lib/sync/balanceCheck.ts). Feeds the wallet cards.
 */

import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { json } from '@/lib/http';
import { syncProgress } from '@/lib/sync/readProgress';
import { walletReadInputs } from '@/lib/sync/server/readProgressQuery';
import { walletBalanceChecks } from '@/lib/sync/server/balanceCheckQuery';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return json({ error: 'UNAUTHORIZED' }, 401, { noStore: true });
	const { tenantId } = session;
	try {
		const [inputs, balances] = await Promise.all([
			walletReadInputs(tenantId),
			walletBalanceChecks(tenantId).catch((err) => {
				console.warn('[read-progress] balance check failed', err instanceof Error ? err.message : err);
				return {};
			}),
		]);
		const progress = syncProgress(inputs, Date.now());
		return json({ ok: true, wallets: progress.wallets, balances }, 200, { noStore: true });
	} catch (err) {
		console.error('[read-progress] failed', err instanceof Error ? err.message : err);
		return json({ ok: false, error: 'READ_PROGRESS_FAILED' }, 500, { noStore: true });
	}
};
