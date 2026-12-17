/**
 * The account's whole history for screens that read all of it at once, such as the poisoning rules
 * and the address book on the Addresses page. Two readers on one page share one read: while a load
 * is running, the second one waits for the same answer. Nothing is kept after it finishes, so a page
 * opened after a sync sees what the sync brought.
 */

import { HistoryTooLargeError, loadHistoryRows, type HistoryRow } from './historyRows';

/** More rows than this and the whole-history screens say so instead (the same order as the history export). */
export const MAX_ACCOUNT_HISTORY_ROWS = 20_000;

const running = new Map<string, Promise<HistoryRow[] | null>>();

/** Every row, or null when there are more than MAX_ACCOUNT_HISTORY_ROWS. */
export function accountHistory(tenantId: string): Promise<HistoryRow[] | null> {
	const already = running.get(tenantId);
	if (already) return already;
	const load = loadHistoryRows(tenantId, {}, MAX_ACCOUNT_HISTORY_ROWS)
		.catch((err) => {
			if (err instanceof HistoryTooLargeError) return null;
			throw err;
		})
		.finally(() => running.delete(tenantId));
	running.set(tenantId, load);
	return load;
}
