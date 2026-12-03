/**
 * account_messages: Almstins' own copy of each email it sends an account about the account's own
 * data, with the hand-off result.
 *
 * Why: on Dec 3, 2026 the first daily liquidation check reported success and nobody could tell
 * whether the notice had left. The recipient query returning zero rows and the mail module's
 * "EMAIL_SERVER not set" skip were silent, and a refused send was logged on Render and nowhere
 * else. Each notice now writes one row: the subject and text as sent, the address it went to, the
 * language and template version, and `sent` with the mail server's message id, `failed` with a
 * short error class (never the server's own line), or `mail_unconfigured`. A failed row is tried
 * again by the next daily check (retryFailedMessages), on the same row, up to MESSAGE_MAX_ATTEMPTS
 * times within MESSAGE_RETRY_WINDOW_DAYS of its first attempt.
 *
 * What a row can say: Almstins built this email, handed it to the mail server, and the server
 * took it under this id. It cannot say the email reached an inbox; the word on screens is "sent",
 * never "delivered".
 *
 * Shaped for the Messages inbox (PR 2 of the plan): `body_text` is what the inbox shows, `read_at`
 * drives its unread count, `kind` gains `aave_health`, `price_alert` and `monthly_digest` there.
 * Sign-in links and verification codes never write a row (a stored sign-in link is a stored
 * credential); third-party receivables mail has its own notice log.
 *
 * The table is tenant-scoped and read by signed-in pages through the web role, so it has a
 * row-level policy (src/scripts/genRlsPolicies.mjs, src/scripts/sql/20261203_account_messages.sql)
 * and goes with the account on deletion (src/lib/accountDeleteTables.ts). Created lazily by
 * ensureAccountMessagesTable and mirrored in migrations-pg/0082_account_messages.sql;
 * tests/messages/accountMessages.test.ts keeps the two identical.
 */
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { sendMail } from '@/lib/email';

/** The table and its two indexes, in creation order. The migration file holds the same statements. */
export const ACCOUNT_MESSAGES_DDL: readonly string[] = [
	`CREATE TABLE IF NOT EXISTS account_messages (
    id               TEXT PRIMARY KEY,
    tenant_id        TEXT NOT NULL,
    user_id          TEXT NOT NULL,
    kind             TEXT NOT NULL,
    ref              TEXT,
    refs_json        TEXT,
    subject          TEXT NOT NULL,
    body_text        TEXT NOT NULL,
    lang             TEXT NOT NULL,
    template_version TEXT NOT NULL,
    sent_to          TEXT NOT NULL,
    status           TEXT NOT NULL,
    created_at       TEXT NOT NULL,
    attempted_at     TEXT NOT NULL,
    attempt          INTEGER NOT NULL DEFAULT 1,
    message_id       TEXT,
    error            TEXT,
    read_at          TEXT
  )`,
	`CREATE INDEX IF NOT EXISTS account_messages_unread ON account_messages (tenant_id, user_id, read_at)`,
	`CREATE INDEX IF NOT EXISTS account_messages_ref ON account_messages (tenant_id, kind, ref)`,
];

export type MessageStatus = 'sent' | 'failed' | 'mail_unconfigured';

/** Attempts a message gets before it is left as failed: the first, then two more daily checks. */
export const MESSAGE_MAX_ATTEMPTS = 3;
/** A failed message older than this (from its first attempt) is not tried again. */
export const MESSAGE_RETRY_WINDOW_DAYS = 7;

/**
 * The error classes a row may carry. A class, not the server's response line, which can carry
 * the recipient's address or the server's own wording; the full error stays in the server log.
 */
export type MailErrorClass = 'connection_refused' | 'authentication' | 'recipient_refused' | 'timeout' | 'send_failed';

let ensurePromise: Promise<void> | null = null;

export function ensureAccountMessagesTable(): Promise<void> {
	if (!ensurePromise) {
		ensurePromise = (async () => {
			for (const sql of ACCOUNT_MESSAGES_DDL) await db.execute({ sql, args: [] });
		})().catch((err) => {
			ensurePromise = null;
			throw err;
		});
	}
	return ensurePromise;
}

/** The short class of a mail error. Never includes the error's text. */
export function classifyMailError(err: unknown): MailErrorClass {
	const e = (err ?? {}) as { code?: unknown; responseCode?: unknown; command?: unknown; message?: unknown };
	const code = typeof e.code === 'string' ? e.code : '';
	const responseCode = typeof e.responseCode === 'number' ? e.responseCode : 0;
	const command = typeof e.command === 'string' ? e.command : '';
	const message = typeof e.message === 'string' ? e.message : '';
	if (code === 'EAUTH' || responseCode === 535 || responseCode === 534) return 'authentication';
	if (code === 'EENVELOPE' || command === 'RCPT TO' || responseCode === 550 || responseCode === 553) return 'recipient_refused';
	if (code === 'ETIMEDOUT' || /timed? ?out/i.test(message)) return 'timeout';
	if (code === 'ECONNREFUSED' || code === 'ECONNECTION' || code === 'ENOTFOUND' || code === 'ESOCKET' || code === 'ECONNRESET') return 'connection_refused';
	return 'send_failed';
}

export interface MessageOutcome {
	id: string;
	status: MessageStatus;
	messageId: string | null;
	error: MailErrorClass | null;
}

/** What one send attempt came back with, from the mail module's answer or its error. */
async function attemptSend(to: string, subject: string, text: string): Promise<Omit<MessageOutcome, 'id'>> {
	try {
		const result = await sendMail({ to, subject, text });
		if (result && 'skipped' in result) return { status: 'mail_unconfigured', messageId: null, error: null };
		const accepted = result?.accepted ?? [];
		const rejected = result?.rejected ?? [];
		if (rejected.length && !accepted.length) return { status: 'failed', messageId: result?.messageId ?? null, error: 'recipient_refused' };
		return { status: 'sent', messageId: result?.messageId ?? null, error: null };
	} catch (err) {
		console.error('[accountMessages] send failed', err);
		return { status: 'failed', messageId: null, error: classifyMailError(err) };
	}
}

export interface DeliverMessageInput {
	tenantId: string;
	/** The member it is addressed to. */
	userId: string;
	/** 'aave_liquidation' first; later 'aave_health', 'price_alert', 'monthly_digest'. */
	kind: string;
	/** What it is about: the first event's row_hash, the alert id, the digest month. */
	ref: string | null;
	/** Every event it names, so the Vault can match each one to this message. */
	refs?: string[];
	subject: string;
	text: string;
	lang: string;
	templateVersion: string;
	to: string;
	now?: () => number;
}

/**
 * Sends one email and records it: one row per notice, whatever the outcome. The row is written
 * after the attempt, with the result; a failed or unconfigured row is what the next daily check
 * retries. Never throws: a database error here is logged, and the send has already happened.
 */
export async function deliverAccountMessage(input: DeliverMessageInput): Promise<MessageOutcome> {
	const outcome = await attemptSend(input.to, input.subject, input.text);
	const id = randomUUID();
	const at = new Date((input.now ?? Date.now)()).toISOString();
	try {
		await ensureAccountMessagesTable();
		await db.execute({
			sql: `INSERT INTO account_messages
			        (id, tenant_id, user_id, kind, ref, refs_json, subject, body_text, lang, template_version,
			         sent_to, status, created_at, attempted_at, attempt, message_id, error)
			      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
			args: [
				id, input.tenantId, input.userId, input.kind, input.ref,
				JSON.stringify(input.refs ?? (input.ref ? [input.ref] : [])),
				input.subject, input.text, input.lang, input.templateVersion,
				input.to, outcome.status, at, at, outcome.messageId, outcome.error,
			],
		});
	} catch (err) {
		console.error('[accountMessages] record failed', err);
	}
	return { id, ...outcome };
}

export interface RetryCounts {
	/** Messages tried again this run. */
	retried: number;
	/** Of those, sent. */
	sent: number;
	/** Of those, still failed or unconfigured. */
	failed: number;
}

/**
 * The retry rule: every message of this kind whose status is failed or mail_unconfigured, first
 * attempted within MESSAGE_RETRY_WINDOW_DAYS, with fewer than MESSAGE_MAX_ATTEMPTS attempts, is
 * sent again from its stored text to its stored address. A new attempt on the same row, never a
 * new row. Until Dec 3, 2026 a failed notice was lost: the next run saw the event recorded and
 * never tried again.
 */
export async function retryFailedMessages(input: { kind: string; now?: () => number }): Promise<RetryCounts> {
	const counts: RetryCounts = { retried: 0, sent: 0, failed: 0 };
	const nowMs = (input.now ?? Date.now)();
	const cutoff = new Date(nowMs - MESSAGE_RETRY_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
	let rows: Array<Record<string, unknown>> = [];
	try {
		await ensureAccountMessagesTable();
		const res = await db.execute({
			sql: `SELECT id, sent_to, subject, body_text, attempt
			      FROM account_messages
			      WHERE kind = ?
			        AND status IN ('failed', 'mail_unconfigured')
			        AND attempt < ?
			        AND created_at >= ?
			      ORDER BY created_at ASC`,
			args: [input.kind, MESSAGE_MAX_ATTEMPTS, cutoff],
		});
		rows = res.rows as Array<Record<string, unknown>>;
	} catch (err) {
		console.error('[accountMessages] retry query failed', err);
		return counts;
	}
	for (const row of rows) {
		const id = String(row.id ?? '');
		const to = typeof row.sent_to === 'string' ? row.sent_to : '';
		if (!id || !to) continue;
		counts.retried += 1;
		const outcome = await attemptSend(to, String(row.subject ?? ''), String(row.body_text ?? ''));
		if (outcome.status === 'sent') counts.sent += 1;
		else counts.failed += 1;
		try {
			await db.execute({
				sql: `UPDATE account_messages
				      SET status = ?, attempted_at = ?, attempt = attempt + 1, message_id = ?, error = ?
				      WHERE id = ?`,
				args: [outcome.status, new Date(nowMs).toISOString(), outcome.messageId, outcome.error, id],
			});
		} catch (err) {
			console.error('[accountMessages] retry record failed', err);
		}
	}
	return counts;
}

export interface MessageForRef {
	id: string;
	userId: string;
	refs: string[];
	status: MessageStatus;
	attemptedAt: string;
	attempts: number;
	sentTo: string;
}

/**
 * The messages of one kind that name any of these refs, for the Vault's per-event line. A notice
 * naming several events has every one in refs_json, so each event finds it. Returns [] on any
 * error: the line is a note under the event, never a reason the event fails to show.
 */
export async function messagesForRefs(tenantId: string, kind: string, refs: string[]): Promise<MessageForRef[]> {
	const wanted = [...new Set(refs.filter(Boolean))];
	if (!wanted.length) return [];
	try {
		await ensureAccountMessagesTable();
		const res = await db.execute({
			sql: `SELECT id, user_id, refs_json, status, attempted_at, attempt, sent_to
			      FROM account_messages
			      WHERE tenant_id = ? AND kind = ?
			        AND (ref IN (${wanted.map(() => '?').join(', ')})${wanted.map(() => ' OR refs_json LIKE ?').join('')})
			      ORDER BY attempted_at DESC`,
			args: [tenantId, kind, ...wanted, ...wanted.map((r) => `%${JSON.stringify(r)}%`)],
		});
		const out: MessageForRef[] = [];
		for (const r of res.rows as Array<Record<string, unknown>>) {
			let parsed: unknown = [];
			try {
				parsed = JSON.parse(String(r.refs_json ?? '[]'));
			} catch {
				parsed = [];
			}
			const list = Array.isArray(parsed) ? parsed.map(String) : [];
			const status = String(r.status ?? '');
			if (status !== 'sent' && status !== 'failed' && status !== 'mail_unconfigured') continue;
			out.push({
				id: String(r.id ?? ''),
				userId: String(r.user_id ?? ''),
				refs: list,
				status,
				attemptedAt: String(r.attempted_at ?? ''),
				attempts: Number(r.attempt ?? 1) || 1,
				sentTo: String(r.sent_to ?? ''),
			});
		}
		return out;
	} catch (err) {
		console.error('[accountMessages] lookup failed', err);
		return [];
	}
}
