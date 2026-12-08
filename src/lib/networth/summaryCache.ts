/**
 * The net worth summary's two cached copies (GET /api/networth/summary):
 *
 *   L1  an in-memory copy in this server process, 90 seconds
 *   L2  the `cache` table row under networthSummaryCacheKey(tenantId)
 *
 * A writer that changes a wallet's total (a new snapshot, a repricing) calls
 * forgetNetworthSummary so the next read is computed fresh. Clearing only L2 left L1 serving the
 * old total for up to 90 seconds, so Sync Tins could show $0 right after a sync that found coins.
 *
 * It also clears the tenant's completeness bar (every year): the bar counts a wallet's newest
 * snapshot as its last sync, so a new snapshot can change its score.
 */

import { db } from '@/lib/db';
import { networthSummaryCacheKey } from '@/lib/snapshotRows';
import { completenessCachePattern } from '@/lib/yearEnd/completenessCache';

/** L1, shared by the summary endpoint and every writer in this process. */
export const networthSummaryMemCache = new Map<string, { data: object; expiresAt: number }>();

export function networthSummaryMemKey(tenantId: string): string {
	return `networth:${tenantId}`;
}

/** Drops both copies of the tenant's summary. Best-effort: a failed delete is logged, never thrown. */
export async function forgetNetworthSummary(tenantId: string): Promise<void> {
	networthSummaryMemCache.delete(networthSummaryMemKey(tenantId));
	try {
		await db.execute({ sql: `DELETE FROM cache WHERE cache_key = ?`, args: [networthSummaryCacheKey(tenantId)] });
	} catch (err) {
		console.warn('[networth] summary cache invalidation failed', err instanceof Error ? err.message : err);
	}
	await forgetCompleteness(tenantId);
}

/** Drops every year's completeness bar for the tenant (a sync or a new balance changes it). Best-effort. */
export async function forgetCompleteness(tenantId: string): Promise<void> {
	try {
		await db.execute({ sql: `DELETE FROM cache WHERE cache_key LIKE ?`, args: [completenessCachePattern(tenantId)] });
	} catch (err) {
		console.warn('[networth] completeness cache invalidation failed', err instanceof Error ? err.message : err);
	}
}
