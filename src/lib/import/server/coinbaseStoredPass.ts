/**
 * coinbaseStoredPass.ts — a one-time pass over Coinbase rows that are already stored, for files
 * in a currency other than the US dollar.
 *
 * Until December 2026 the Coinbase import stored such a row's value as dollars, or with no value
 * when the amount carried a currency sign (src/lib/import/coinbaseFiat.ts). Unlike Kraken, the
 * original row is saved in full in import_raw_rows, its currency column included, so the stored
 * rows can be found and corrected without the file.
 *
 * The pass goes account by account. It reads the account's saved original rows, works out each
 * row's value as the import does now, and compares it with what is stored:
 * - storedAsDollars: the foreign amount stored as dollars (the old fault);
 * - storedEmpty: stored as dollars with no amount and no value (the amount had a currency sign);
 * - waitingForRate: already in the real currency, with no dollar value yet;
 * - leftAlone: anything else (a value the person edited, a price Fill Missing Prices filled in,
 *   a row already corrected). Never changed.
 *
 * By default it only counts and changes nothing. With `apply` it corrects the first three kinds
 * through the same guarded statement the import uses (storedValueCorrection.ts), then rebuilds
 * cost basis for each account it changed. Running it again is harmless: a corrected row no longer
 * qualifies.
 *
 * It works inside a time budget and reports where to continue (`next`). Its result holds numbers
 * and true/false only: no account, no address, no amount.
 */

import { db } from '@/lib/db';
import { getEcbRates } from '@/lib/fx/server/ecbDailyRates';
import { rebuildAssetLifecycles } from '@/lib/lifecycle';
import { coinbaseTimestamp, coinbaseValue, isForeignRow, TOTAL_COLUMN } from '@/lib/import/coinbaseFiat';
import type { StoredValue } from '@/lib/import/fiatValue';
import { applyStoredValues, COINBASE_CORRECTION } from '@/lib/import/server/storedValueCorrection';

export const DEFAULT_BUDGET_MS = 20_000;
const HASH_CHUNK = 200;

export type PassOptions = {
	/** False (the default): count only, change nothing. */
	apply?: boolean;
	/** Where to continue: the `next` of the call before. */
	from?: number;
	budgetMs?: number;
};

export type PassResult = {
	ok: boolean;
	/** True when this call was allowed to change rows. */
	applied: boolean;
	/** True when every account has been looked at. */
	done: boolean;
	/** Pass as `from` to continue; absent when done. */
	next?: number;
	/** Accounts, in this call, holding at least one stored row in another currency. */
	accounts: number;
	/** Stored rows in another currency whose amount can be read. */
	rows: number;
	storedAsDollars: number;
	storedEmpty: number;
	waitingForRate: number;
	leftAlone: number;
	/** Of the rows that would be corrected: those with no rate for their day or currency. */
	noRate: number;
	/** Rows in another currency whose amount cannot be read with certainty. Never changed. */
	unreadable: number;
	corrected: number;
	/** Accounts a cost basis rebuild was asked for. One already running for the account is not repeated. */
	rebuildsAsked: number;
	error?: 'no_rates';
};

type Kind = 'storedAsDollars' | 'storedEmpty' | 'waitingForRate' | 'leftAlone';
type Stored = { nativeCurrency: string | null; nativeAmount: number | null; nativeUsd: number | null };

const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.005, Math.abs(b) * 0.00001);
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** Which kind a stored row is, against the value the import would store today. Mirrors the statement's conditions. */
export function classifyStored(stored: Stored, value: StoredValue['value']): Kind {
	const amount = value.nativeAmount ?? 0;
	if (stored.nativeCurrency === 'USD' && stored.nativeUsd !== null && near(stored.nativeUsd, amount)) return 'storedAsDollars';
	if (stored.nativeCurrency === 'USD' && stored.nativeUsd === null && stored.nativeAmount === null) return 'storedEmpty';
	if (stored.nativeCurrency === value.nativeCurrency && stored.nativeUsd === null && value.nativeUsd !== null) return 'waitingForRate';
	return 'leftAlone';
}

// Saved original rows that may be in another currency. Loose on purpose: each row is read
// properly afterwards. The two spellings cover a text column and a JSON one.
const MAYBE_FOREIGN = `(
	(CAST(row_json AS text) LIKE ? AND CAST(row_json AS text) NOT LIKE ? AND CAST(row_json AS text) NOT LIKE ?)
	OR CAST(row_json AS text) LIKE ? OR CAST(row_json AS text) LIKE ?
)`;
const MAYBE_FOREIGN_ARGS = ['%Price Currency"%', '%Price Currency":"USD"%', '%Price Currency": "USD"%', '%€%', '%£%'];

const accountSql = (accountId: string | null) => (accountId === null ? 'account_id IS NULL' : 'account_id = ?');
const accountArgs = (accountId: string | null) => (accountId === null ? [] : [accountId]);

/** The account's stored rows in another currency, as the import would value them today, and how many cannot be read. */
async function accountValues(tenantId: string, accountId: string | null, rates: NonNullable<Awaited<ReturnType<typeof getEcbRates>>>) {
	const raw = await db.execute({
		sql: `SELECT row_json, row_hash FROM import_raw_rows
		      WHERE tenant_id = ? AND source = 'coinbase' AND ${accountSql(accountId)} AND ${MAYBE_FOREIGN}`,
		args: [tenantId, ...accountArgs(accountId), ...MAYBE_FOREIGN_ARGS],
	});
	const values = new Map<string, StoredValue>();
	let unreadable = 0;
	for (const r of raw.rows ?? []) {
		let row: Record<string, string>;
		try {
			const parsed = typeof r.row_json === 'string' ? JSON.parse(r.row_json) : r.row_json;
			if (!parsed || typeof parsed !== 'object') continue;
			row = parsed as Record<string, string>;
		} catch {
			continue;
		}
		if (!isForeignRow(row)) continue;
		const day = coinbaseTimestamp(String(row['Timestamp'] ?? '')).slice(0, 10);
		const { value, convertible } = coinbaseValue(row, day, rates);
		if (convertible) values.set(String(r.row_hash), { rowHash: String(r.row_hash), value });
		else if (String(row[TOTAL_COLUMN] ?? '').trim()) unreadable++;
	}
	return { values, unreadable };
}

async function storedRows(tenantId: string, accountId: string | null, hashes: readonly string[]): Promise<Map<string, Stored>> {
	const out = new Map<string, Stored>();
	for (let i = 0; i < hashes.length; i += HASH_CHUNK) {
		const chunk = hashes.slice(i, i + HASH_CHUNK);
		const res = await db.execute({
			sql: `SELECT row_hash, native_currency, native_amount, native_usd FROM import_transactions
			      WHERE tenant_id = ? AND source = 'coinbase' AND ${accountSql(accountId)}
			        AND row_hash IN (${chunk.map(() => '?').join(', ')})`,
			args: [tenantId, ...accountArgs(accountId), ...chunk],
		});
		for (const r of res.rows ?? []) {
			out.set(String(r.row_hash), {
				nativeCurrency: r.native_currency === null || r.native_currency === undefined ? null : String(r.native_currency),
				nativeAmount: num(r.native_amount),
				nativeUsd: num(r.native_usd),
			});
		}
	}
	return out;
}

export async function runCoinbaseStoredPass(opts: PassOptions = {}): Promise<PassResult> {
	const apply = opts.apply === true;
	const from = Number.isInteger(opts.from) && (opts.from as number) > 0 ? (opts.from as number) : 0;
	const budgetMs = opts.budgetMs ?? DEFAULT_BUDGET_MS;
	const started = Date.now();
	const result: PassResult = {
		ok: true, applied: apply, done: false,
		accounts: 0, rows: 0, storedAsDollars: 0, storedEmpty: 0, waitingForRate: 0, leftAlone: 0,
		noRate: 0, unreadable: 0, corrected: 0, rebuildsAsked: 0,
	};

	// Without rates a correction could only empty the wrong value, not replace it. Wait for them.
	const rates = await getEcbRates();
	if (!rates) return { ...result, ok: false, error: 'no_rates' };

	const pairs = await db.execute({
		sql: `SELECT DISTINCT tenant_id, account_id FROM import_raw_rows
		      WHERE source = 'coinbase' AND ${MAYBE_FOREIGN}
		      ORDER BY tenant_id, account_id`,
		args: MAYBE_FOREIGN_ARGS,
	});
	const list = (pairs.rows ?? []).map((r) => ({
		tenantId: String(r.tenant_id),
		accountId: r.account_id === null || r.account_id === undefined ? null : String(r.account_id),
	}));

	const changedTenants = new Set<string>();
	let i = from;
	for (; i < list.length; i++) {
		if (i > from && Date.now() - started > budgetMs) break;
		const { tenantId, accountId } = list[i];
		const { values, unreadable } = await accountValues(tenantId, accountId, rates);
		result.unreadable += unreadable;
		if (values.size === 0) continue;
		const stored = await storedRows(tenantId, accountId, [...values.keys()]);
		const toCorrect: StoredValue[] = [];
		for (const [hash, row] of stored) {
			const candidate = values.get(hash);
			if (!candidate) continue;
			const kind = classifyStored(row, candidate.value);
			result.rows++;
			result[kind]++;
			if (kind === 'leftAlone') continue;
			if (candidate.value.nativeUsd === null) result.noRate++;
			toCorrect.push(candidate);
		}
		if (stored.size > 0) result.accounts++;
		if (apply && toCorrect.length > 0) {
			const corrected = await applyStoredValues('coinbase', tenantId, accountId, [], toCorrect, COINBASE_CORRECTION);
			result.corrected += corrected;
			if (corrected > 0) changedTenants.add(tenantId);
		}
	}

	// Cost basis was built from the wrong values; build it again from the corrected ones.
	for (const tenantId of changedTenants) {
		try {
			await rebuildAssetLifecycles(tenantId);
			result.rebuildsAsked++;
		} catch (err) {
			console.warn('[coinbase-pass] cost basis could not be rebuilt:', err instanceof Error ? err.message.slice(0, 160) : 'unknown');
		}
	}

	if (i >= list.length) result.done = true;
	else result.next = i;
	const { ok: _ok, error: _error, ...counts } = result;
	console.log('[coinbase-pass]', JSON.stringify(counts));
	return result;
}
