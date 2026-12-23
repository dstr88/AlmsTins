/**
 * The record of changed settings (../ddl.ts). A change and its lines are written in one transaction,
 * so neither exists without the other. Lines written together are one batch, and get one email.
 */
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { SETTING_CHANGES_DDL } from '../ddl';

export type ChangeArea = 'verify_watch' | 'book_lookalikes' | 'agent_lookalikes';

/** The sign-in that made a change. It names a sign-in, not a person: two people can share one. */
export interface Actor { userId: string | null; email: string | null }

export interface ChangeLine<C extends string = string> {
	change: C;
	/** What the setting is about, when it is one thing of several, and its name, so the line still says which after it is gone. */
	itemId?: string | null;
	subject?: string | null;
	from?: string | null;
	to?: string | null;
}
export interface LogLine<C extends string = string> extends Required<ChangeLine<C>> { id: string; batchId: string; at: string; email: string | null }

export type Stmt = { sql: string; args: (string | number | null)[] };

let ensured: Promise<void> | null = null;
export function ensureSettingChanges(): Promise<void> {
	if (!ensured) {
		ensured = (async () => {
			for (const sql of SETTING_CHANGES_DDL) await db.execute({ sql, args: [] });
		})().catch((err) => {
			ensured = null;
			throw err;
		});
	}
	return ensured;
}

/** Make a change and write its lines. Null, with nothing written, when there are no lines: nothing changed. */
export async function changeWithRecord(o: { tenantId: string; area: ChangeArea; actor: Actor; change: readonly Stmt[]; lines: readonly ChangeLine[]; nowMs: number }): Promise<string | null> {
	if (!o.lines.length) return null;
	await ensureSettingChanges();
	const batchId = randomUUID();
	const at = new Date(o.nowMs).toISOString();
	await db.batch([
		...o.change,
		...o.lines.map((l): Stmt => ({
			sql: `INSERT INTO setting_changes (id, tenant_id, area, batch_id, at, actor_user_id, actor_email, change, item_id, subject, old_value, new_value)
			      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			args: [randomUUID(), o.tenantId, o.area, batchId, at, o.actor.userId, o.actor.email, l.change, l.itemId ?? null, l.subject ?? null, l.from ?? null, l.to ?? null],
		})),
	], 'write');
	return batchId;
}

const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const mapLine = (r: Record<string, unknown>): LogLine => ({
	id: String(r.id), batchId: String(r.batch_id), at: String(r.at), email: text(r.actor_email), change: String(r.change),
	itemId: text(r.item_id), subject: text(r.subject), from: text(r.old_value), to: text(r.new_value),
});

/** One area's record for the account, newest first. */
export async function readChanges<C extends string>(tenantId: string, area: ChangeArea, limit: number): Promise<LogLine<C>[]> {
	await ensureSettingChanges();
	const res = await db.execute({ sql: `SELECT * FROM setting_changes WHERE tenant_id = ? AND area = ? ORDER BY at DESC, id LIMIT ?`, args: [tenantId, area, limit] });
	return (res.rows as Record<string, unknown>[]).map(mapLine) as LogLine<C>[];
}

// ── The email about a change ─────────────────────────────────────────────────

export interface Batch { tenantId: string; area: ChangeArea; lines: LogLine[] }
const GIVE_UP_MS = 7 * 24 * 60 * 60_000;

function batches(rows: Record<string, unknown>[]): Batch[] {
	const out = new Map<string, Batch>();
	for (const r of rows) {
		const id = String(r.batch_id);
		const b = out.get(id) ?? { tenantId: String(r.tenant_id), area: String(r.area) as ChangeArea, lines: [] };
		b.lines.push(mapLine(r));
		out.set(id, b);
	}
	return [...out.values()];
}

/** One batch whose email hasn't gone out. */
export async function unsentBatch(tenantId: string, batchId: string): Promise<Batch[]> {
	const res = await db.execute({ sql: `SELECT * FROM setting_changes WHERE tenant_id = ? AND batch_id = ? AND emailed_at IS NULL ORDER BY id`, args: [tenantId, batchId] });
	return batches(res.rows as Record<string, unknown>[]);
}

/** Every account's batches whose email is due another try, for a week after the change. For the job only. */
export async function unsentBatches(nowMs: number, retryAfterMs: number, limit: number): Promise<Batch[]> {
	await ensureSettingChanges();
	const res = await db.execute({
		sql: `SELECT * FROM setting_changes WHERE emailed_at IS NULL AND at > ? AND COALESCE(email_tried_at, at) < ? ORDER BY at, batch_id, id LIMIT ?`,
		args: [new Date(nowMs - GIVE_UP_MS).toISOString(), new Date(nowMs - retryAfterMs).toISOString(), limit],
	});
	return batches(res.rows as Record<string, unknown>[]);
}

export async function markBatch(tenantId: string, batchId: string, sent: boolean, nowMs: number): Promise<void> {
	const at = new Date(nowMs).toISOString();
	await db.execute({
		sql: `UPDATE setting_changes SET email_tried_at = ?, emailed_at = ? WHERE tenant_id = ? AND batch_id = ? AND emailed_at IS NULL`,
		args: [at, sent ? at : null, tenantId, batchId],
	});
}
