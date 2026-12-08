/**
 * The queries behind ./recordMonths.ts: an account's records per month of a year, its first
 * record, and whether a year has any records. Three tables hold records (see recordMonths.ts);
 * a table that cannot be read counts as holding none, never fails the page.
 */

import { db } from '@/lib/db';
import { earliestOf, monthCounts } from '@/lib/yearEnd/recordMonths';

/** Each records table with its time column. Text in either `YYYY-MM-DD HH:MM:SS` or ISO form. */
const RECORD_TABLES = [
	{ table: 'import_transactions', column: 'timestamp_utc' },
	{ table: 'transactions', column: 'timestamp' },
	{ table: 'sui_transactions', column: 'timestamp' },
] as const;

const text = (column: string) => `CAST(${column} AS TEXT)`;
const rowsOf = (r: { rows?: unknown[] }) => (r.rows ?? []) as Array<Record<string, unknown>>;
const none = { rows: [] as unknown[] };

/** The account's records in each month of `year`, January first. */
export async function recordsByMonth(tenantId: string, year: number): Promise<number[]> {
	const from = `${year}-01`;
	const to = `${year}-12`;
	const results = await Promise.all(
		RECORD_TABLES.map(({ table, column }) =>
			db.execute({
				sql: `SELECT substr(${text(column)}, 1, 7) AS ym, COUNT(*) AS cnt
				      FROM ${table}
				      WHERE tenant_id = ? AND substr(${text(column)}, 1, 7) BETWEEN ? AND ?
				      GROUP BY substr(${text(column)}, 1, 7)`,
				args: [tenantId, from, to],
			}).catch(() => none),
		),
	);
	return monthCounts(results.flatMap((r) => rowsOf(r) as Array<{ ym: unknown; cnt: unknown }>), year);
}

/** When the account's first record happened, as stored, or null when it has none. */
export async function firstRecordAt(tenantId: string): Promise<string | null> {
	const results = await Promise.all(
		RECORD_TABLES.map(({ table, column }) =>
			db.execute({
				sql: `SELECT MIN(${text(column)}) AS first FROM ${table} WHERE tenant_id = ?`,
				args: [tenantId],
			}).catch(() => none),
		),
	);
	return earliestOf(results.map((r) => rowsOf(r)[0]?.first));
}

/** True when the account has at least one record in `year`. */
export async function yearHasRecords(tenantId: string, year: number): Promise<boolean> {
	const results = await Promise.all(
		RECORD_TABLES.map(({ table, column }) =>
			db.execute({
				sql: `SELECT 1 AS hit FROM ${table}
				      WHERE tenant_id = ? AND substr(${text(column)}, 1, 4) = ?
				      LIMIT 1`,
				args: [tenantId, String(year)],
			}).catch(() => none),
		),
	);
	return results.some((r) => rowsOf(r).length > 0);
}
