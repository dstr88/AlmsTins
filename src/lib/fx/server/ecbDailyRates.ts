/**
 * ecbDailyRates.ts — downloads the European Central Bank's euro reference-rate history and keeps
 * it in memory. The rules and the parsing are in src/lib/fx/ecbRates.ts.
 *
 * Source: GET www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml, public, no key. It is one
 * file with every business day since 1999. The request names nothing: no currency, no date, no
 * amount, nothing about a user. (The ECB's query service, data-api.ecb.europa.eu, was tried first
 * on Dec 8, 2026: one request took 26 s and another answered 503, so the plain file is used.)
 *
 * The parsed table is kept for 6 hours, so an import downloads the file at most once and a day's
 * new rate (published around 16:00 CET) is picked up the same evening. One download at a time:
 * callers arriving meanwhile wait for the same one. A failed download is not kept as an answer;
 * it is only not retried for a minute. Never throws: null means "no rates right now", and the
 * caller stores no dollar value.
 */

import { parseEcbHistory, type RateTable } from '@/lib/fx/ecbRates';

export const ECB_HISTORY_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml';

const KEEP_MS = 6 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 60_000;
const TIMEOUT_MS = 10_000;

let table: RateTable | null = null;
let loadedAt = 0;
let failedAt = 0;
let inflight: Promise<RateTable | null> | null = null;

async function download(): Promise<RateTable | null> {
	try {
		const res = await fetch(ECB_HISTORY_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const parsed = parseEcbHistory(await res.text());
		table = parsed;
		loadedAt = Date.now();
		failedAt = 0;
		return parsed;
	} catch (err) {
		failedAt = Date.now();
		console.warn('[fx] ECB rates could not be read:', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
		return null;
	}
}

/** The rate table, from memory or a fresh download; null when it cannot be read right now. */
export async function getEcbRates(nowMs: number = Date.now()): Promise<RateTable | null> {
	if (table && nowMs - loadedAt < KEEP_MS) return table;
	if (failedAt && nowMs - failedAt < RETRY_AFTER_FAILURE_MS) return null;
	inflight ??= download().finally(() => { inflight = null; });
	return inflight;
}

/** Forgets the table. For tests. */
export function _resetEcbRates(): void {
	table = null;
	loadedAt = 0;
	failedAt = 0;
	inflight = null;
}
