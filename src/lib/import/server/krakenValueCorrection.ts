/**
 * krakenValueCorrection.ts — writes what the Kraken import now knows about a trade paid in
 * another currency onto rows that are already stored.
 *
 * Two jobs, both after the import's `INSERT … ON CONFLICT DO NOTHING`:
 *
 * 1. A NEW row converted at the ECB rate gets its price_source, which the shared INSERT does not
 *    name (src/lib/importRows.ts).
 * 2. A row stored by an EARLIER import of the same file is corrected. Until Dec 8, 2026 the
 *    import stored the foreign amount as US dollars. The stored rows do not say which currency
 *    the trade was in (the money side of a trade was never saved), so the only way to find them
 *    is the file itself: when it is imported again, each coin row whose money side is not in
 *    dollars is matched by its row_hash.
 *
 * A stored row is changed only when it still holds what the import wrote:
 * - the old fault: native_currency 'USD' and native_usd equal to the foreign amount; or
 * - a row imported while no rate could be read: the real currency with no dollar value, now
 *   that there is a rate.
 * Anything else is left alone: a value the person edited, a price Fill Missing Prices filled in,
 * a row already corrected. Category, notes and every other column are never touched.
 *
 * native_usd is single precision, so "equal" allows the rounding of that type.
 */

import { db } from '@/lib/db';
import { ensurePriceSourceColumn } from '@/lib/priceSourceColumn';
import type { NativeValue } from '@/lib/import/krakenFiat';

const BATCH = 100;

export type KrakenValue = { rowHash: string; value: NativeValue };

type Stmt = { sql: string; args: Array<string | number | null> };

/** Statement for job 1. */
export function priceSourceStatement(tenantId: string, accountId: string, row: KrakenValue): Stmt {
	return {
		sql: `UPDATE import_transactions SET price_source = ?
		      WHERE tenant_id = ? AND source = 'kraken' AND account_id = ? AND row_hash = ? AND price_source IS NULL`,
		args: [row.value.priceSource, tenantId, accountId, row.rowHash],
	};
}

/** Statement for job 2. `withSource` is false when the price_source column could not be ensured. */
export function correctionStatement(tenantId: string, accountId: string, row: KrakenValue, withSource: boolean): Stmt {
	const { nativeCurrency, nativeAmount, nativeUsd, priceSource } = row.value;
	const amount = nativeAmount ?? 0;
	const set = withSource
		? 'native_currency = ?, native_amount = ?, native_usd = ?, price_source = ?'
		: 'native_currency = ?, native_amount = ?, native_usd = ?';
	const setArgs = withSource ? [nativeCurrency, nativeAmount, nativeUsd, priceSource] : [nativeCurrency, nativeAmount, nativeUsd];
	// The old fault always qualifies. A row waiting for a rate qualifies only when there is one now.
	const waiting = nativeUsd !== null ? ` OR (native_currency = ? AND native_usd IS NULL)` : '';
	const waitingArgs = nativeUsd !== null ? [nativeCurrency] : [];
	return {
		sql: `UPDATE import_transactions SET ${set}
		      WHERE tenant_id = ? AND source = 'kraken' AND account_id = ? AND row_hash = ?
		        AND ((native_currency = 'USD' AND native_usd IS NOT NULL
		              AND ABS(native_usd - CAST(? AS double precision))
		                  <= GREATEST(0.005, ABS(CAST(? AS double precision)) * 0.00001))${waiting})`,
		args: [...setArgs, tenantId, accountId, row.rowHash, amount, amount, ...waitingArgs],
	};
}

async function run(stmts: readonly Stmt[]): Promise<number> {
	let changed = 0;
	for (let i = 0; i < stmts.length; i += BATCH) {
		const res = await db.batch(stmts.slice(i, i + BATCH), 'write');
		for (const r of res) changed += (r.rowsAffected ?? 0) > 0 ? 1 : 0;
	}
	return changed;
}

/**
 * Runs both jobs. `inserted` are rows this import stored, `existing` are rows that were already
 * there; both hold only coin rows whose money side is not in dollars. Returns how many stored
 * rows were corrected. Never throws: a failure is logged and the import still succeeds.
 */
export async function applyKrakenValues(
	tenantId: string,
	accountId: string,
	inserted: readonly KrakenValue[],
	existing: readonly KrakenValue[],
): Promise<number> {
	if (inserted.length === 0 && existing.length === 0) return 0;
	try {
		const withSource = await ensurePriceSourceColumn();
		if (withSource) {
			await run(inserted.filter((r) => r.value.priceSource).map((r) => priceSourceStatement(tenantId, accountId, r)));
		}
		return await run(existing.map((r) => correctionStatement(tenantId, accountId, r, withSource)));
	} catch (err) {
		console.warn('[kraken] stored values could not be updated:', err instanceof Error ? err.message.slice(0, 160) : 'unknown');
		return 0;
	}
}
