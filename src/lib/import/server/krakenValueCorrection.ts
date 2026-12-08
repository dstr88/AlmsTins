/**
 * krakenValueCorrection.ts — writes what the Kraken import now knows about a trade paid in
 * another currency onto rows that are already stored.
 *
 * Until Dec 8, 2026 the import stored the foreign amount as US dollars. The stored rows do not
 * say which currency the trade was in (the money side of a trade was never saved), so the only
 * way to find them is the file itself: when it is imported again, each coin row whose money side
 * is not in dollars is matched by its row_hash.
 *
 * The statements and the rule for which stored rows may be changed are shared with the Coinbase
 * import: src/lib/import/server/storedValueCorrection.ts.
 */

import type { StoredValue } from '@/lib/import/fiatValue';
import { applyStoredValues } from '@/lib/import/server/storedValueCorrection';

export type KrakenValue = StoredValue;

/**
 * `inserted` are rows this import stored, `existing` are rows that were already there; both hold
 * only coin rows whose money side is not in dollars. Returns how many stored rows were corrected.
 * Never throws: a failure is logged and the import still succeeds.
 */
export function applyKrakenValues(
	tenantId: string,
	accountId: string,
	inserted: readonly KrakenValue[],
	existing: readonly KrakenValue[],
): Promise<number> {
	return applyStoredValues('kraken', tenantId, accountId, inserted, existing);
}
