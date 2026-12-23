/**
 * The lifecycle rebuild the Bookkeeping page's Sync now button asks for (POST /api/lifecycle/rebuild),
 * written once so the hourly wallet update (src/lib/sync/server/walletUpdates.ts) runs the same one for
 * each account that got new rows. Without it the cost basis caught up with a weekly sync only when
 * the customer pressed Sync now, ran a pricing pass or opened All Transactions.
 *
 * A whole rebuild of the account's history, then the caches the pages read are marked fresh or
 * cleared, so the next page load shows the rebuilt numbers.
 */

import { rebuildAssetLifecycles } from '@/lib/lifecycle';
import { setCache, deleteCachePrefix } from '@/lib/tursoCache';

export async function rebuildLifecycleAndCaches(tenantId: string): Promise<void> {
	await rebuildAssetLifecycles(tenantId);

	// Mark lifecycle cache fresh
	await setCache(`lifecycle:${tenantId}`, { refreshedAt: new Date().toISOString() }, 120);

	// Bust the caches computed from lifecycle rows (all versions) so the next page load reflects
	// the freshly rebuilt data rather than a stale snapshot: the Portfolio's performance and its
	// reconciliation panel, and the Research page's diagnostics (the missing-cost-basis card).
	// Until Dec 2, 2026 only the performance cache was cleared, so the reconciliation panel could
	// show pre-rebuild quantities for up to 13 minutes after a Sync.
	await deleteCachePrefix(`t:${tenantId}:portfolio:performance:`);
	await deleteCachePrefix(`t:${tenantId}:portfolio:reconciliation:`);
	await deleteCachePrefix(`t:${tenantId}:research:diagnostics:`);
}
