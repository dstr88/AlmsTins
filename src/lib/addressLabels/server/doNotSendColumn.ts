/**
 * The address_labels.do_not_send column (see ../doNotSend.ts for what the mark does). Added lazily
 * here (ALTER TABLE runs as the owner role, src/lib/db.pg.ts) and mirrored in
 * migrations-pg/0084_address_label_do_not_send.sql; tests/addressLabels/doNotSend.test.ts keeps the
 * two identical. Server only.
 */

import { db } from '@/lib/db';

/** One statement. migrations-pg/0084 mirrors it word for word. */
export const DO_NOT_SEND_DDL = 'ALTER TABLE address_labels ADD COLUMN IF NOT EXISTS do_not_send INTEGER NOT NULL DEFAULT 0';

let columnEnsured: Promise<void> | null = null;

/**
 * Add the column when it is missing (idempotent; memoized per process, retried after a failure).
 * Looks before it alters, because ALTER TABLE takes an exclusive lock even when the column exists,
 * and alters under a 2s lock_timeout so a busy table makes this attempt fail and retry later.
 */
export function ensureDoNotSendColumn(): Promise<void> {
	if (!columnEnsured) {
		columnEnsured = (async () => {
			const present = await db.execute({
				sql: `SELECT column_name FROM information_schema.columns
				      WHERE table_schema = current_schema() AND table_name = 'address_labels' AND column_name = 'do_not_send'`,
				args: [],
			});
			if (present.rows.length > 0) return;
			await db.batch([{ sql: "SET LOCAL lock_timeout = '2s'", args: [] }, { sql: DO_NOT_SEND_DDL, args: [] }], 'write');
		})().catch((err) => {
			columnEnsured = null;
			throw err;
		});
	}
	return columnEnsured;
}
