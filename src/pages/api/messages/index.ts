/**
 * GET /api/messages?page=N: the signed-in member's copy of the emails Almstins sent them, newest
 * first, 50 per page, without the text (GET /api/messages/:id has it). Tenant- and user-scoped
 * through the session; the demo tenant reads its invented sample (src/lib/messagesInbox.ts).
 */
import type { APIRoute } from 'astro';
import { json } from '@/lib/http';
import { listMessages, parsePage, resolveMessagesSession } from '@/lib/messagesInbox';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const s = await resolveMessagesSession(request);
	if (!s) return json({ ok: false, error: 'unauthorized' }, 401, { noStore: true });
	try {
		const page = parsePage(new URL(request.url).searchParams.get('page'));
		const result = await listMessages(s, page);
		return json({ ok: true, ...result }, 200, { noStore: true });
	} catch (err) {
		console.error('[api/messages] list failed', err instanceof Error ? err.message : err);
		return json({ ok: false, error: 'list_failed' }, 500, { noStore: true });
	}
};
