/**
 * account_messages: Almstins' own copy of each email it sends an account's user on its own, with
 * the hand-off result.
 *
 * Why: on Dec 3, 2026 the first daily liquidation check reported success and nobody could tell
 * whether the notice had left. The recipient query returning zero rows and the mail module's
 * "EMAIL_SERVER not set" skip were silent, and a refused send was logged on Render and nowhere
 * else. Every automatic email to the account's own user now writes one row: the subject and text
 * as sent, the address it went to, the language and template version, and `sent` with the mail
 * server's message id, `failed` with a short error class (never the server's own line), or
 * `mail_unconfigured`. The liquidation notice alone is tried again by the next daily check
 * (retryFailedMessages), on the same row, up to MESSAGE_MAX_ATTEMPTS times within
 * MESSAGE_RETRY_WINDOW_DAYS of its first attempt; every other kind fires again on its own schedule
 * or not at all, and a failed row is left as the record of that.
 *
 * What a row can say: Almstins built this email, handed it to the mail server, and the server
 * took it under this id. It cannot say the email reached an inbox; the word on screens is "sent",
 * never "delivered".
 *
 * Two ways in. `deliverAccountMessage` sends through the shared mailer and records the result:
 * the crons that call sendMail directly use it. `recordAccountMessage` records a send another
 * mailer made (the Agent Vault's, the campaign sender): the caller hands it the outcome, built
 * with outcomeFromSendResult, outcomeFromError or outcomeFromCampaignResult.
 *
 * One email is kept in other words than it was sent: the Verify website question, whose copy points
 * to the dashboard in place of its two answer links (src/lib/websiteGuard/server/notices.ts).
 *
 * What never writes a row: sign-in links and verification codes (a stored sign-in link is a stored
 * credential); mail to a typed-in third party (receivables, milestone and share links have their
 * own logs or are the user's own click); owner-only monitoring mail; the owner's own reminders.
 *
 * Shaped for the Messages inbox (PR 2 of the plan): `body_text` is what the inbox shows, `read_at`
 * drives its unread count. The table is tenant-scoped and read by signed-in pages through the web
 * role, so it has a row-level policy (src/scripts/genRlsPolicies.mjs,
 * src/scripts/sql/20261203_account_messages.sql) and goes with the account on deletion
 * (src/lib/accountDeleteTables.ts). Created lazily by ensureAccountMessagesTable and mirrored in
 * migrations-pg/0082_account_messages.sql; tests/messages/accountMessages.test.ts keeps the two
 * identical.
 */
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { sendMail, type SendMailResult } from '@/lib/email';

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

/**
 * Every kind a row can carry, with what its `ref` names. One row per email. Only the liquidation
 * notice and the wallet warning are retried; the others fire again on their own schedule (the alerts), once (the welcomes,
 * the promo warnings), or on the next step (the drip).
 */
export const MESSAGE_KINDS = {
	/** Aave liquidation notice; ref the first event's row_hash, refs every event it names. Retried. */
	aave_liquidation: 'aave_liquidation',
	/** Aave health-factor warning; ref the alert preference id. */
	aave_health: 'aave_health',
	/** A security warning on one of the user's own wallets; ref "<wallet id>:<risk>". Retried. */
	wallet_risk: 'wallet_risk',
	/** Price alert; ref the alert id. */
	price_alert: 'price_alert',
	/** Promo access expiring in 30 or 7 days; ref the redemption id. */
	promo_expiry: 'promo_expiry',
	/** Verify watchman alert (a lapse, a swap, a conflict); ref "<alert kind>:<domain>". */
	verify_alert: 'verify_alert',
	/** Another account's code is on the account's website, or a website changed accounts; ref "<email>:<website>". Kept without its answer links. */
	verify_website: 'verify_website',
	/** A problem on a watched page in Verify, or that it is right again; ref "<destination id>:<kind>". Tried again by its own job. */
	verify_watch_alert: 'verify_watch_alert',
	/** Look-alike addresses that turned up in a wallet's history; ref 'book' or 'agents'. Tried again hourly (src/lib/lookalikeAlerts/). */
	lookalike_alert: 'lookalike_alert',
	/** A setting that can quiet an alert was changed; ref the change's batch id. Tried again hourly (src/lib/settingChanges/). */
	setting_change: 'setting_change',
	/** Verify plan-end notice (day 0, 7 or 13 of the 14 days); ref "<day the notice started>:day<n>". */
	verify_plan_notice: 'verify_plan_notice',
	/** One step of an email series (onboarding, business, verify-welcome); ref "<campaign>:<step>". */
	campaign_drip: 'campaign_drip',
	/** The Agent Vault's daily or weekly digest; ref the period key. */
	agent_digest: 'agent_digest',
	/** The Agent Vault's real-time alert on a check or an unmatched payment; ref the agent's id. */
	agent_alert: 'agent_alert',
	/** The Agentics welcome letter, once per account; ref null. */
	agentics_welcome: 'agentics_welcome',
	/** The one email that told earlier signups the vault was open; ref null. */
	agentics_opening: 'agentics_opening',
	/** The welcome after a paid checkout; ref the Stripe subscription id. */
	subscription_welcome: 'subscription_welcome',
} as const;
export type MessageKind = (typeof MESSAGE_KINDS)[keyof typeof MESSAGE_KINDS];

/** Attempts a message gets before it is left as failed: the first, then two more daily checks. */
export const MESSAGE_MAX_ATTEMPTS = 3;
/** A failed message older than this (from its first attempt) is not tried again. */
export const MESSAGE_RETRY_WINDOW_DAYS = 7;

/**
 * The error classes a row may carry. A class, not the server's response line, which can carry
 * the recipient's address or the server's own wording; the full error stays in the server log.
 * `provider_refused` is a mail provider's HTTP answer other than success (the campaign sender).
 */
export type MailErrorClass = 'connection_refused' | 'authentication' | 'recipient_refused' | 'timeout' | 'provider_refused' | 'send_failed';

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
	if (code === 'ETIMEDOUT' || code === 'E_MAIL_TIMEOUT' || /timed? ?out/i.test(message)) return 'timeout';
	if (code === 'ECONNREFUSED' || code === 'ECONNECTION' || code === 'ENOTFOUND' || code === 'ESOCKET' || code === 'ECONNRESET') return 'connection_refused';
	return 'send_failed';
}

/** What one send came to: the row's status, the mail server's id, and the error class when it failed. */
export interface MessageResult {
	status: MessageStatus;
	messageId: string | null;
	error: MailErrorClass | null;
}

export interface MessageOutcome extends MessageResult {
	/** The row's id, or null when no row could be written. */
	id: string | null;
}

/** The result of a send the shared mailer answered (src/lib/email.ts sendMail). A server that refused every recipient is a failed send. */
export function outcomeFromSendResult(result: SendMailResult | void | undefined): MessageResult {
	if (result && 'skipped' in result) return { status: 'mail_unconfigured', messageId: null, error: null };
	const accepted = result?.accepted ?? [];
	const rejected = result?.rejected ?? [];
	if (rejected.length && !accepted.length) return { status: 'failed', messageId: result?.messageId ?? null, error: 'recipient_refused' };
	return { status: 'sent', messageId: result?.messageId ?? null, error: null };
}

/** The result of a send that threw. The Agent Vault's mailer throws E_NO_MAIL_TRANSPORT where the shared mailer skips: the same row. */
export function outcomeFromError(err: unknown): MessageResult {
	const code = (err as { code?: unknown } | null)?.code;
	if (code === 'E_NO_MAIL_TRANSPORT') return { status: 'mail_unconfigured', messageId: null, error: null };
	return { status: 'failed', messageId: null, error: classifyMailError(err) };
}

/** The result of a send through the campaign sender (src/lib/campaignEmail.ts), which answers instead of throwing. */
export function outcomeFromCampaignResult(result: { ok: true; id?: string } | { ok: false; error: string }): MessageResult {
	if (result.ok) return { status: 'sent', messageId: result.id ?? null, error: null };
	if (result.error === 'no_api_key') return { status: 'mail_unconfigured', messageId: null, error: null };
	return { status: 'failed', messageId: null, error: /^http_\d+$/.test(result.error) ? 'provider_refused' : 'send_failed' };
}

/** What one send attempt through the shared mailer came back with, from its answer or its error. */
async function attemptSend(to: string, subject: string, text: string, html?: string): Promise<MessageResult> {
	try {
		return outcomeFromSendResult(await sendMail({ to, subject, text, html }));
	} catch (err) {
		console.error('[accountMessages] send failed', err);
		return outcomeFromError(err);
	}
}

export interface RecordMessageInput {
	/**
	 * The account, and the member it was addressed to. A caller that knows only one gives that one:
	 * the other is the tenant's owner member, or the user's owner tenant, read from tenant_memberships.
	 */
	tenantId?: string | null;
	userId?: string | null;
	kind: MessageKind;
	/** What it is about: an event's row_hash, an alert id, a period key. */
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

export interface DeliverMessageInput extends RecordMessageInput {
	/** The HTML form, when the email has one. The row keeps the text. */
	html?: string;
}

type Membership = { tenant_id?: unknown; user_id?: unknown; role?: unknown };

/** The rows of tenant_memberships for one side, owner first: how a missing tenant or member is filled in. */
async function memberships(where: 'tenant_id' | 'user_id', value: string): Promise<Membership[]> {
	const res = await db.execute({ sql: `SELECT tenant_id, user_id, role FROM tenant_memberships WHERE ${where} = ?`, args: [value] });
	const rows = (res.rows as Membership[]).slice();
	rows.sort((a, b) => Number(b.role === 'owner') - Number(a.role === 'owner'));
	return rows;
}

/**
 * Records one email another mailer already sent (or failed to send): one row, whatever the outcome.
 * Never throws: a database error here is logged, and the send has already happened. Answers the
 * row's id, or null when no row could be written (no account to file it under included).
 */
export async function recordAccountMessage(input: RecordMessageInput, outcome: MessageResult): Promise<string | null> {
	const id = randomUUID();
	const at = new Date((input.now ?? Date.now)()).toISOString();
	try {
		let tenantId = input.tenantId || null;
		let userId = input.userId || null;
		if (!tenantId && !userId) {
			console.error('[accountMessages] no account to record under', { kind: input.kind });
			return null;
		}
		if (!userId) userId = String((await memberships('tenant_id', tenantId!))[0]?.user_id ?? '') || null;
		else if (!tenantId) tenantId = String((await memberships('user_id', userId))[0]?.tenant_id ?? '') || null;
		if (!tenantId || !userId) {
			console.error('[accountMessages] no membership to record under', { kind: input.kind });
			return null;
		}
		await ensureAccountMessagesTable();
		await db.execute({
			sql: `INSERT INTO account_messages
			        (id, tenant_id, user_id, kind, ref, refs_json, subject, body_text, lang, template_version,
			         sent_to, status, created_at, attempted_at, attempt, message_id, error)
			      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
			args: [
				id, tenantId, userId, input.kind, input.ref,
				JSON.stringify(input.refs ?? (input.ref ? [input.ref] : [])),
				input.subject, input.text, input.lang, input.templateVersion,
				input.to, outcome.status, at, at, outcome.messageId, outcome.error,
			],
		});
		return id;
	} catch (err) {
		console.error('[accountMessages] record failed', err);
		return null;
	}
}

/**
 * Sends one email through the shared mailer and records it: one row per email, whatever the
 * outcome. The row is written after the attempt, with the result. Never throws.
 */
export async function deliverAccountMessage(input: DeliverMessageInput): Promise<MessageOutcome> {
	const outcome = await attemptSend(input.to, input.subject, input.text, input.html);
	const id = await recordAccountMessage(input, outcome);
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
 * The retry rule, for the liquidation notice only: every message of the kind whose status is
 * failed or mail_unconfigured, first attempted within MESSAGE_RETRY_WINDOW_DAYS, with fewer than
 * MESSAGE_MAX_ATTEMPTS attempts, is sent again from its stored text to its stored address. A new
 * attempt on the same row, never a new row. Until Dec 3, 2026 a failed notice was lost: the next
 * run saw the event recorded and never tried again.
 */
export async function retryFailedMessages(input: { kind: MessageKind; now?: () => number }): Promise<RetryCounts> {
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
export async function messagesForRefs(tenantId: string, kind: MessageKind, refs: string[]): Promise<MessageForRef[]> {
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
