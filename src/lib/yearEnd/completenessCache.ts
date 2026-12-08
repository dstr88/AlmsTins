/**
 * The cache key of the Bookkeeping completeness bar (GET /api/yearEnd/completeness), one per tenant
 * and year. The version moves when the score's rules change, so a figure computed under the old
 * rules is never served: v5 counts a wallet's newest snapshot as a sync (Bitcoin, Litecoin, XPR, Tron);
 * v6 adds records per month and the first record, and does not count a year before it as a gap;
 * v7 adds how far each wallet has been read (progress).
 *
 * A writer that changes a wallet's balance clears every year's bar for the tenant
 * (forgetNetworthSummary in src/lib/networth/summaryCache.ts), so a sync shows on the bar at once
 * instead of after the 10-minute cache and its hour of stale serving.
 */

export const COMPLETENESS_CACHE_VERSION = 'v7';

export function completenessCacheKey(tenantId: string, year: number): string {
	return `t:${tenantId}:completeness:${year}:${COMPLETENESS_CACHE_VERSION}`;
}

/** A LIKE pattern matching every year's key for the tenant. Tenant ids are UUIDs, with no % or _ to escape. */
export function completenessCachePattern(tenantId: string): string {
	return `t:${tenantId}:completeness:%`;
}
