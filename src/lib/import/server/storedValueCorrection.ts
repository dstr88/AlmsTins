/**
 * storedValueCorrection.ts — writes what an import now knows about a value in another currency
 * onto rows that are already stored. Used by the Kraken import, the Coinbase import and the
 * one-time Coinbase pass (coinbaseStoredPass.ts).
 *
 * Two jobs, both after the import's `INSERT … ON CONFLICT DO NOTHING`:
 *
 * 1. A NEW row converted at the ECB rate gets its price_source, which the shared INSERT does not
 *    name (src/lib/importRows.ts).
 * 2. A row stored by an EARLIER import is corrected, found by its row_hash.
 *
 * A stored row is changed only when it still holds what the import wrote:
 * - the old fault: native_currency 'USD' and native_usd equal to the foreign amount;
 * - a row imported while no rate could be read: the real currency with no dollar value, now
 *   that there is a rate; or
 * - with `emptyQualifies` (Coinbase): native_currency 'USD' with no amount and no dollar value,
 *   which is what the old import stored when it could not read an amount written with a
 *   currency sign.
 * Anything else is left alone: a value the person edited, a price Fill Missing Prices filled in,
 * a row already corrected. Category, notes and every other column are never touched.
 *
 * native_usd is single precision, so "equal" allows the rounding of that type.
 */

import { db } from '@/lib/db';
import { ensurePriceSourceColumn } from '@/lib/priceSourceColumn';
import type { StoredValue } from '@/lib/import/fiatValue';

const BATCH = 100;

/** The imports that use this. The name goes into the statement text, so it is never free text. */
export type ValueSource = 'kraken' | 'coinbase';

export type CorrectionRules = {
	/** Also correct a row stored as dollars with no amount and no dollar value. */
	emptyQualifies?: boolean;
};

/** Coinbase: the old import also stored a row with no value when the amount carried a currency sign. */
export const COINBASE_CORRECTION: CorrectionRules = { emptyQualifies: true };

type Stmt = { sql: string; args: Array<string | number | null> };

/** `account_id = ?` and its argument, or `account_id IS NULL` for rows stored before accounts existed. */
function accountMatch(accountId: string | null): { sql: string; args: string[] } {
	return accountId === null ? { sql: 'account_id IS NULL', args: [] } : { sql: 'account_id = ?', args: [accountId] };
}

/** Statement for job 1. */
export function priceSourceStatement(source: ValueSource, tenantId: string, accountId: string | null, row: StoredValue): Stmt {
	const account = accountMatch(accountId);
	return {
		sql: `UPDATE import_transactions SET price_source = ?
		      WHERE tenant_id = ? AND source = '${source}' AND ${account.sql} AND row_hash = ? AND price_source IS NULL`,
		args: [row.value.priceSource, tenantId, ...account.args, row.rowHash],
	};
}

/** Statement for job 2. `withSource` is false when the price_source column could not be ensured. */
export function correctionStatement(
	source: ValueSource,
	tenantId: string,
	accountId: string | null,
	row: StoredValue,
	withSource: boolean,
	rules: CorrectionRules = {},
): Stmt {
	const { nativeCurrency, nativeAmount, nativeUsd, priceSource } = row.value;
	const amount = nativeAmount ?? 0;
	const account = accountMatch(accountId);
	const set = withSource
		? 'native_currency = ?, native_amount = ?, native_usd = ?, price_source = ?'
		: 'native_currency = ?, native_amount = ?, native_usd = ?';
	const setArgs = withSource ? [nativeCurrency, nativeAmount, nativeUsd, priceSource] : [nativeCurrency, nativeAmount, nativeUsd];
	// The old fault always qualifies. A row waiting for a rate qualifies only when there is one now.
	const waiting = nativeUsd !== null ? ` OR (native_currency = ? AND native_usd IS NULL)` : '';
	const waitingArgs = nativeUsd !== null ? [nativeCurrency] : [];
	const empty = rules.emptyQualifies ? ` OR (native_currency = 'USD' AND native_usd IS NULL AND native_amount IS NULL)` : '';
	return {
		sql: `UPDATE import_transactions SET ${set}
		      WHERE tenant_id = ? AND source = '${source}' AND ${account.sql} AND row_hash = ?
		        AND ((native_currency = 'USD' AND native_usd IS NOT NULL
		              AND ABS(native_usd - CAST(? AS double precision))
		                  <= GREATEST(0.005, ABS(CAST(? AS double precision)) * 0.00001))${waiting}${empty})`,
		args: [...setArgs, tenantId, ...account.args, row.rowHash, amount, amount, ...waitingArgs],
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
 * there; both hold only rows whose value is not in dollars. Returns how many stored rows were
 * corrected. Never throws: a failure is logged and the import still succeeds.
 */
export async function applyStoredValues(
	source: ValueSource,
	tenantId: string,
	accountId: string | null,
	inserted: readonly StoredValue[],
	existing: readonly StoredValue[],
	rules: CorrectionRules = {},
): Promise<number> {
	if (inserted.length === 0 && existing.length === 0) return 0;
	try {
		const withSource = await ensurePriceSourceColumn();
		if (withSource) {
			await run(inserted.filter((r) => r.value.priceSource).map((r) => priceSourceStatement(source, tenantId, accountId, r)));
		}
		return await run(existing.map((r) => correctionStatement(source, tenantId, accountId, r, withSource, rules)));
	} catch (err) {
		console.warn(`[${source}] stored values could not be updated:`, err instanceof Error ? err.message.slice(0, 160) : 'unknown');
		return 0;
	}
}
