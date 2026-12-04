/**
 * GET /api/messages/:id: one email as sent (subject and text), and the read mark. Opening a
 * message sets read_at for the signed-in member the first time; the demo tenant reads its
 * sample and marks nothing. 404 when the id is not this member's.
 */
import type { APIRoute } from 'astro';
import { json } from '@/lib/http';
import { openMessage, resolveMessagesSession } from '@/lib/messagesInbox';

export const prerender = false;

export const GET: APIRoute = async ({ request, params }) => {
	const s = await resolveMessagesSession(request);
	if (!s) return json({ ok: false, error: 'unauthorized' }, 401, { noStore: true });
	const id = String(params.id ?? '').trim();
	if (!id || id.length > 128) return json({ ok: false, error: 'not_found' }, 404, { noStore: true });
	try {
		const message = await openMessage(s, id);
		if (!message) return json({ ok: false, error: 'not_found' }, 404, { noStore: true });
		return json({ ok: true, message }, 200, { noStore: true });
	} catch (err) {
		console.error('[api/messages/:id] read failed', err instanceof Error ? err.message : err);
		return json({ ok: false, error: 'read_failed' }, 500, { noStore: true });
	}
};
