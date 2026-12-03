/**
 * messagesInbox.ts: the signed-in user's copy of every email Almstins sent them, read from the
 * account_messages table that src/lib/accountMessages.ts writes (one row per email handed to the
 * mail server, with the subject and text as sent). This module only reads rows and sets read_at;
 * it never writes a message. The Messages pill and dialog in src/layouts/Layout.astro call the
 * four endpoints under src/pages/api/messages/, which are thin wrappers over these functions.
 *
 * Scope: every query is bound to the tenant AND the member the email was addressed to (user_id),
 * so two members of one tenant each see only their own mail. The demo tenant has no rows and no
 * user: it reads the invented sample in src/lib/demoAccountMessages.ts and can mark nothing read.
 *
 * The unread count is cached in memory for 60 seconds per (tenant, user), the one request every
 * signed-in page makes on load. Marking a message read forgets that entry, so the badge is right
 * on the next page.
 */
import { db } from '@/lib/db';
import type { MessageStatus } from '@/lib/accountMessages';
import { getAuthSession } from '@/lib/authSession';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { demoAccountMessages } from '@/lib/demoAccountMessages';
import { getLang, type Lang } from '@/lib/i18n/locale';

export const PAGE_SIZE = 50;
export const UNREAD_CACHE_MS = 60_000;

/** The status column (src/lib/accountMessages.ts): 'sent' means the mail server accepted the email. The rest were never sent. */
export type AccountMessageStatus = MessageStatus;

/** One row of the list: everything but the text. */
export interface AccountMessageSummary {
	id: string;
	kind: string;
	subject: string;
	sentTo: string;
	status: AccountMessageStatus | string;
	attemptedAt: string;
	readAt: string | null;
}

/** One message opened in its own window. */
export interface AccountMessageDetail extends AccountMessageSummary {
	bodyText: string;
	lang: string;
}

export interface MessagesSession {
	tenantId: string;
	/** Null only for the demo tenant, which has no signed-in member. */
	userId: string | null;
	isDemo: boolean;
	/** The page language, so the demo sample reads in the visitor's language. */
	lang: Lang;
}

/**
 * Who is asking: the tenant from the session (or the demo cookie), and the member's user id.
 * Null when nobody is signed in and no demo cookie is set.
 */
export async function resolveMessagesSession(request: Request): Promise<MessagesSession | null> {
	const tenant = await requireTenantSession(request);
	if (!tenant) return null;
	const lang = getLang(request);
	if (tenant.isDemo) return { tenantId: tenant.tenantId, userId: null, isDemo: true, lang };
	const auth = await getAuthSession(request).catch(() => null);
	const userId = auth?.user?.id ? String(auth.user.id) : null;
	if (!userId) return null;
	return { tenantId: tenant.tenantId, userId, isDemo: false, lang };
}

type Row = Record<string, unknown>;

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

function toSummary(r: Row): AccountMessageSummary {
	return {
		id: str(r.id),
		kind: str(r.kind),
		subject: str(r.subject),
		sentTo: str(r.sent_to),
		status: str(r.status),
		attemptedAt: str(r.attempted_at),
		readAt: r.read_at === null || r.read_at === undefined ? null : str(r.read_at),
	};
}

function toDetail(r: Row): AccountMessageDetail {
	return { ...toSummary(r), bodyText: str(r.body_text), lang: str(r.lang) };
}

/** A page number from the query string: 1 or more, whole, else 1. */
export function parsePage(raw: string | null): number {
	const n = Number(raw);
	return Number.isInteger(n) && n >= 1 ? n : 1;
}

export interface MessagesPage {
	messages: AccountMessageSummary[];
	page: number;
	pageSize: number;
	hasMore: boolean;
}

/**
 * Newest first by created_at (when the row was first written; attempted_at moves when a failed
 * send is retried, so a retry does not jump a message to the top), PAGE_SIZE per page. Reads one
 * row past the page to know whether there is another.
 */
export async function listMessages(s: MessagesSession, page: number): Promise<MessagesPage> {
	const offset = (page - 1) * PAGE_SIZE;
	let rows: Row[];
	if (s.isDemo) {
		rows = demoAccountMessages(s.lang).slice(offset, offset + PAGE_SIZE + 1);
	} else {
		const res = await db.execute({
			sql: `SELECT id, kind, subject, sent_to, status, attempted_at, read_at
			        FROM account_messages
			       WHERE tenant_id = ? AND user_id = ?
			       ORDER BY created_at DESC, id DESC
			       LIMIT ? OFFSET ?`,
			args: [s.tenantId, s.userId, PAGE_SIZE + 1, offset],
		});
		rows = res.rows as Row[];
	}
	const hasMore = rows.length > PAGE_SIZE;
	return { messages: rows.slice(0, PAGE_SIZE).map(toSummary), page, pageSize: PAGE_SIZE, hasMore };
}

/**
 * One message, and the read mark: opening it sets read_at for the signed-in member, once (a row
 * already read keeps its first read_at). The demo tenant reads its sample and marks nothing.
 * Null when the id is not this member's.
 */
export async function openMessage(s: MessagesSession, id: string): Promise<AccountMessageDetail | null> {
	if (!id) return null;
	if (s.isDemo) {
		const row = demoAccountMessages(s.lang).find((r) => r.id === id);
		return row ? toDetail(row) : null;
	}
	const res = await db.execute({
		sql: `SELECT id, kind, subject, body_text, lang, sent_to, status, attempted_at, read_at
		        FROM account_messages
		       WHERE id = ? AND tenant_id = ? AND user_id = ?
		       LIMIT 1`,
		args: [id, s.tenantId, s.userId],
	});
	const row = res.rows[0] as Row | undefined;
	if (!row) return null;
	const detail = toDetail(row);
	if (!detail.readAt) {
		const now = new Date().toISOString();
		await db.execute({
			sql: `UPDATE account_messages SET read_at = ?
			       WHERE id = ? AND tenant_id = ? AND user_id = ? AND read_at IS NULL`,
			args: [now, id, s.tenantId, s.userId],
		});
		detail.readAt = now;
		forgetUnread(s);
	}
	return detail;
}

/** Marks every unread message of this member read. Returns how many rows changed. Never for the demo. */
export async function markAllRead(s: MessagesSession): Promise<number> {
	if (s.isDemo) return 0;
	const now = new Date().toISOString();
	const res = await db.execute({
		sql: `UPDATE account_messages SET read_at = ?
		       WHERE tenant_id = ? AND user_id = ? AND read_at IS NULL`,
		args: [now, s.tenantId, s.userId],
	});
	forgetUnread(s);
	return Number(res.rowsAffected ?? 0);
}

// ── Unread count, cached 60 s per (tenant, user) ─────────────────────────────────────────────

const unreadCache = new Map<string, { count: number; expiresAt: number }>();
const cacheKey = (s: MessagesSession) => `${s.tenantId}\u0000${s.userId ?? 'demo'}`;

export function forgetUnread(s: MessagesSession): void {
	unreadCache.delete(cacheKey(s));
}

/** For tests: empties the cache. */
export function resetUnreadCache(): void {
	unreadCache.clear();
}

export async function unreadCount(s: MessagesSession, now = Date.now()): Promise<number> {
	const key = cacheKey(s);
	const hit = unreadCache.get(key);
	if (hit && hit.expiresAt > now) return hit.count;
	let count: number;
	if (s.isDemo) {
		count = demoAccountMessages(s.lang).filter((r) => !r.read_at).length;
	} else {
		const res = await db.execute({
			sql: `SELECT COUNT(*) AS cnt FROM account_messages
			       WHERE tenant_id = ? AND user_id = ? AND read_at IS NULL`,
			args: [s.tenantId, s.userId],
		});
		count = Number((res.rows[0] as Row | undefined)?.cnt ?? 0);
	}
	unreadCache.set(key, { count, expiresAt: now + UNREAD_CACHE_MS });
	return count;
}
