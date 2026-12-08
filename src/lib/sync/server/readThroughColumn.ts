/**
 * wallet_sync_state.read_through_at: the date a wallet's history has been read through on a
 * chain (src/lib/sync/readProgress.ts). Written by the syncs that can stop part-way (Tron, XPR)
 * and by the Bitcoin/Litecoin sync; a row without it was read through its last_run_at, which is
 * how the EVM, Solana and Sui syncs (always read to the present) are read. Added lazily here
 * (ALTER TABLE runs as the owner role, src/lib/db.pg.ts) and mirrored in
 * migrations-pg/0085_sync_read_through.sql; tests/sync/readProgress.test.ts keeps the two
 * identical. Server only.
 */

import { db } from '@/lib/db';

/** One statement. migrations-pg/0085 mirrors it word for word. */
export const READ_THROUGH_DDL = 'ALTER TABLE wallet_sync_state ADD COLUMN IF NOT EXISTS read_through_at TEXT';

let columnEnsured: Promise<void> | null = null;

/**
 * Add the column when it is missing (idempotent; memoized per process, retried after a failure).
 * Looks before it alters, because ALTER TABLE takes an exclusive lock even when the column exists,
 * and alters under a 2s lock_timeout so a busy table makes this attempt fail and retry later.
 */
export function ensureReadThroughColumn(): Promise<void> {
	if (!columnEnsured) {
		columnEnsured = (async () => {
			const present = await db.execute({
				sql: `SELECT column_name FROM information_schema.columns
				      WHERE table_schema = current_schema() AND table_name = 'wallet_sync_state' AND column_name = 'read_through_at'`,
				args: [],
			});
			if (present.rows.length > 0) return;
			await db.batch([{ sql: "SET LOCAL lock_timeout = '2s'", args: [] }, { sql: READ_THROUGH_DDL, args: [] }], 'write');
		})().catch((err) => {
			columnEnsured = null;
			throw err;
		});
	}
	return columnEnsured;
}

/** For tests: forget that the column was ensured. */
export function resetReadThroughColumnForTests(): void {
	columnEnsured = null;
}
