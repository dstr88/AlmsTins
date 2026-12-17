/**
 * wallet_sync_state.last_run_at: when a wallet and chain were last synced, as text, in one format:
 * `YYYY-MM-DD HH:MM:SS`, UTC (what the EVM sync writes, `to_char(now() AT TIME ZONE 'UTC', ...)`).
 *
 * Until Nov 2026 the Solana and Sui syncs wrote ISO instead (`2026-11-23T15:29:41.762Z`). The
 * readers took the largest last_run_at as text, and as text the ISO value sorts above an EVM one from later
 * the same day (`T` comes after a space), so the Bookkeeping strip read the Solana value, added a
 * second `Z`, could not parse it and said "never synced". The weekly jobs compared the same text
 * against an ISO cut-off, so a wallet could be skipped or synced again for the same reason.
 *
 * Now every writer uses syncRunAtNow(); ensureSyncRunAtFormat() rewrites the ISO values already
 * stored, once per process, from the hourly wallet update, which runs across every account
 * (mirrored by migrations-pg/0081_sync_run_at_format.sql, which tests/sync/syncRunAt.test.ts keeps
 * identical); and every reader takes latestSyncRunSql() and parses with parseSyncRunAt() or
 * syncedSince(), which accept either format, so an ISO value left behind still reads right.
 */

import { db } from '@/lib/db';
import { toDate } from '@/lib/format';
import { ensureReadThroughColumn } from '@/lib/sync/server/readThroughColumn';
import { forgetCompleteness } from '@/lib/networth/summaryCache';

/** `YYYY-MM-DD HH:MM:SS` in UTC, the one format last_run_at holds. */
export function syncRunAtNow(now: Date = new Date()): string {
	return now.toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * A last_run_at value in the one format, whichever it was written in: the first 19 characters
 * with `T` read as a space. As SQL, for MAX() and comparisons; `column` defaults to last_run_at.
 */
export function syncRunAtSql(column = 'last_run_at'): string {
	return `replace(substr(CAST(${column} AS TEXT), 1, 19), 'T', ' ')`;
}

/** The newest last_run_at across the rows, in the one format, whatever mix of formats is stored. */
export function latestSyncRunSql(column = 'last_run_at'): string {
	return `MAX(${syncRunAtSql(column)})`;
}

/** Milliseconds since 1970 for a last_run_at value in either format; NaN when there is none. */
export function parseSyncRunAt(value: unknown): number {
	return toDate(value)?.getTime() ?? NaN;
}

/** True when the value is a time later than `cutoffMs`. An unreadable or missing value is not. */
export function syncedSince(value: unknown, cutoffMs: number): boolean {
	const ms = parseSyncRunAt(value);
	return Number.isFinite(ms) && ms > cutoffMs;
}

/**
 * The later of two sync times (either format), or null when neither reads as a time. A wallet's
 * last sync is the later of its last_run_at and its newest wallet_snapshots.captured_at: the EVM
 * sync writes last_run_at, while the Bitcoin, Litecoin, XPR and Tron syncs record their time only
 * as a snapshot, so reading last_run_at alone called every such wallet "never synced".
 */
export function laterSyncAt(a: unknown, b: unknown): string | null {
	const ma = parseSyncRunAt(a);
	const mb = parseSyncRunAt(b);
	if (!Number.isFinite(ma) && !Number.isFinite(mb)) return null;
	if (!Number.isFinite(mb) || (Number.isFinite(ma) && ma >= mb)) return String(a);
	return String(b);
}

/**
 * Records a sync of a wallet's transaction history on `chain`: last_run_at is now, and
 * read_through_at is how far the history was read (src/lib/sync/readProgress.ts): now when the
 * read reached the present, or the date a read that stopped part-way got to. The EVM, Solana and
 * Sui syncs write their own row and always read to the present, so they leave read_through_at
 * empty and are read through their last_run_at. The Tron, Bitcoin/Litecoin and XPR syncs call
 * this after a history read that did not fail, so the Bookkeeping strip and bar see them.
 * last_timestamp is set only when the row is new (the other syncs keep their cursor there).
 * Clears the tenant's completeness bar so the new date shows at once. Best-effort: a failed
 * write is logged and never fails the sync.
 */
export async function recordSyncRun(tenantId: string, walletId: string, chain: string, readThroughAt?: string | null): Promise<void> {
	const at = syncRunAtNow();
	const parsed = readThroughAt ? toDate(/[zZ]|[+-]\d{2}:?\d{2}$/.test(readThroughAt) ? readThroughAt : `${readThroughAt}Z`) : null;
	const through = readThroughAt === undefined ? at : parsed ? syncRunAtNow(parsed) : null;
	try {
		await ensureReadThroughColumn();
		await db.execute({
			sql: `INSERT INTO wallet_sync_state (tenant_id, wallet_id, chain, last_block_number, last_timestamp, last_run_at, read_through_at)
			      VALUES (?, ?, ?, 0, ?, ?, ?)
			      ON CONFLICT(tenant_id, wallet_id, chain) DO UPDATE SET
			        last_run_at = excluded.last_run_at,
			        read_through_at = COALESCE(excluded.read_through_at, wallet_sync_state.read_through_at)`,
			args: [tenantId, walletId, chain, at, at, through],
		});
	} catch (error) {
		console.warn('[sync] could not record the sync time', chain, error instanceof Error ? error.message : '');
	}
	await forgetCompleteness(tenantId);
}

/** The one-time rewrite of ISO values to the one format. Touches only rows still in ISO. */
export const SYNC_RUN_AT_REWRITE = `UPDATE wallet_sync_state SET last_run_at = ${syncRunAtSql()} WHERE CAST(last_run_at AS TEXT) LIKE '____-__-__T%'`;

let rewritten = false;

/** Rewrites stored ISO values once per process. A failure is logged and tried again next time. */
export async function ensureSyncRunAtFormat(): Promise<void> {
	if (rewritten) return;
	try {
		await db.execute({ sql: SYNC_RUN_AT_REWRITE, args: [] });
		rewritten = true;
	} catch (error) {
		console.warn('[sync] could not rewrite last_run_at to one format', error instanceof Error ? error.message : '');
	}
}

/** For tests: forget that the rewrite ran in this process. */
export function resetSyncRunAtForTests(): void {
	rewritten = false;
}
