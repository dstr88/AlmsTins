/**
 * GET /api/messages/unread: how many of the signed-in member's messages have no read mark. The
 * Messages pill badge asks once per page load; the count is cached 60 seconds in memory per
 * (tenant, user) in src/lib/messagesInbox.ts, and forgotten when a message is marked read.
 * Answers { ok: false, unread: 0 } with no session, like /api/support/unread, so the badge
 * script never has to tell the two apart.
 */
import type { APIRoute } from 'astro';
import { json } from '@/lib/http';
import { resolveMessagesSession, unreadCount } from '@/lib/messagesInbox';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const s = await resolveMessagesSession(request);
	if (!s) return json({ ok: false, unread: 0 }, 200, { noStore: true });
	try {
		const unread = await unreadCount(s);
		return json({ ok: true, unread }, 200, { noStore: true });
	} catch (err) {
		console.error('[api/messages/unread] failed', err instanceof Error ? err.message : err);
		return json({ ok: false, unread: 0 }, 200, { noStore: true });
	}
};
