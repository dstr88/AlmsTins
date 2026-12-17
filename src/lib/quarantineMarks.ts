/**
 * The addresses a user quarantined themselves (src/lib/quarantine.ts), in their own table. Kept
 * apart so the history warnings (poisoningFlags.ts) and the quarantine list can both read it
 * without importing each other.
 *
 * Each mark can carry the user's reason and note, and the address book entry the address had
 * (src/lib/quarantineReasons.ts). Those columns came later (Dec 17, 2026) and are added on first
 * use, mirrored in migrations-pg/0091_address_quarantine_reason.sql. The warnings need only the
 * address, so loadQuarantineMarks never waits for them.
 */

import { db } from './db';
import { parseSavedEntries, readNote, readReason, type QuarantineReason, type SavedEntry } from './quarantineReasons';

/** Mirrored in migrations-pg/0091 (tests/lib/quarantineReason.test.ts). */
export const QUARANTINE_TABLE_DDL = `CREATE TABLE IF NOT EXISTS address_quarantine (
				        tenant_id  TEXT NOT NULL,
				        address    TEXT NOT NULL,
				        created_at TEXT NOT NULL,
				        PRIMARY KEY (tenant_id, address)
				      )`;
/** One statement. migrations-pg/0091 mirrors it word for word. */
export const QUARANTINE_DETAIL_DDL =
	'ALTER TABLE address_quarantine ADD COLUMN IF NOT EXISTS reason TEXT, ADD COLUMN IF NOT EXISTS note TEXT, ADD COLUMN IF NOT EXISTS saved_entries TEXT';

let tableReady: Promise<void> | null = null;
let detailsReady: Promise<void> | null = null;

/** The table of addresses the user quarantined themselves, created on first use. */
export function ensureQuarantineTable(): Promise<void> {
	if (!tableReady) {
		tableReady = db
			.execute({ sql: QUARANTINE_TABLE_DDL })
			.then(() => {})
			.catch((e) => {
				tableReady = null;
				throw e;
			});
	}
	return tableReady;
}

/**
 * The reason, note and saved entry columns, added when missing. Looks before it alters and alters
 * under a 2s lock_timeout, like src/lib/addressLabels/server/doNotSendColumn.ts; a failed attempt
 * is retried on the next call.
 */
export function ensureQuarantineDetails(): Promise<void> {
	if (!detailsReady) {
		detailsReady = (async () => {
			await ensureQuarantineTable();
			const present = await db.execute({
				sql: `SELECT column_name FROM information_schema.columns
				      WHERE table_schema = current_schema() AND table_name = 'address_quarantine' AND column_name = 'saved_entries'`,
				args: [],
			});
			if (present.rows.length > 0) return;
			await db.batch([{ sql: "SET LOCAL lock_timeout = '2s'", args: [] }, { sql: QUARANTINE_DETAIL_DDL, args: [] }], 'write');
		})().catch((e) => {
			detailsReady = null;
			throw e;
		});
	}
	return detailsReady;
}

/** One address the user quarantined. The details are absent when none were given or kept. */
export interface QuarantineMark {
	address: string;
	createdAt: string;
	reason?: QuarantineReason | null;
	note?: string | null;
	saved?: SavedEntry[];
}

/** The addresses the user quarantined themselves. */
export async function loadQuarantineMarks(tenantId: string): Promise<{ address: string; createdAt: string }[]> {
	await ensureQuarantineTable();
	const res = await db.execute({ sql: 'SELECT address, created_at FROM address_quarantine WHERE tenant_id = ?', args: [tenantId] });
	return (res.rows as Record<string, unknown>[]).map((r) => ({ address: String(r.address ?? ''), createdAt: String(r.created_at ?? '') }));
}

function readMark(r: Record<string, unknown>): QuarantineMark {
	return {
		address: String(r.address ?? ''),
		createdAt: String(r.created_at ?? ''),
		reason: readReason(r.reason),
		note: readNote(r.note),
		saved: parseSavedEntries(r.saved_entries),
	};
}

/** The same, with each one's reason, note and saved entry. Without them when the columns are not there yet. */
export async function loadQuarantineDetails(tenantId: string): Promise<QuarantineMark[]> {
	try {
		await ensureQuarantineDetails();
	} catch (err) {
		console.warn('[quarantine] details not ready', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
		return loadQuarantineMarks(tenantId);
	}
	const res = await db.execute({
		sql: 'SELECT address, created_at, reason, note, saved_entries FROM address_quarantine WHERE tenant_id = ?',
		args: [tenantId],
	});
	return (res.rows as Record<string, unknown>[]).map(readMark);
}
