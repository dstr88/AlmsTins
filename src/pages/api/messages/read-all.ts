/**
 * POST /api/messages/read-all: marks every unread message of the signed-in member read. The demo
 * tenant gets 403 demo_readonly, the way the other demo write paths answer.
 */
import type { APIRoute } from 'astro';
import { json } from '@/lib/http';
import { markAllRead, resolveMessagesSession } from '@/lib/messagesInbox';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const s = await resolveMessagesSession(request);
	if (!s) return json({ ok: false, error: 'unauthorized' }, 401, { noStore: true });
	if (s.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403, { noStore: true });
	try {
		const marked = await markAllRead(s);
		return json({ ok: true, marked }, 200, { noStore: true });
	} catch (err) {
		console.error('[api/messages/read-all] failed', err instanceof Error ? err.message : err);
		return json({ ok: false, error: 'update_failed' }, 500, { noStore: true });
	}
};
