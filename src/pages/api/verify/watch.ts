/**
 * Page watching for the signed-in account (src/lib/pageWatching/).
 *
 * GET /api/verify/watch  the watched pages, the three email switches and the record of changes; only
 *                        `open: false` for an account page watching isn't open to (src/lib/pageWatch.ts)
 * PUT /api/verify/watch  set any of the switches: { changed?, missing?, unreachable? }. Changes sent
 *                        together are one line each in the record and one email.
 */
import type { APIRoute } from 'astro';
import { json } from '@/lib/http';
import { PAGE_WATCH_CLOSED_MESSAGE, maySetWatchedPage } from '@/lib/pageWatch';
import { WATCH_SWITCHES, type WatchSwitches } from '@/lib/pageWatching/rules';
import { emailChange } from '@/lib/settingChanges/server/mail';
import { watchCaller } from '@/lib/pageWatching/server/session';
import { watchView } from '@/lib/pageWatching/server/view';
import { saveSwitches } from '@/lib/pageWatching/server/store';
import { requireTenantSession } from '@/lib/requireTenantSession';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return json({ ok: false }, 401);
	if (session.isDemo || !maySetWatchedPage(session.tenantId)) return json({ ok: true, open: false }, 200, { noStore: true });
	return json(await watchView(session.tenantId), 200, { noStore: true });
};

export const PUT: APIRoute = async ({ request }) => {
	const caller = await watchCaller(request);
	if (caller instanceof Response) return caller;
	if (!maySetWatchedPage(caller.tenantId)) return json({ ok: false, error: 'not_open', message: PAGE_WATCH_CLOSED_MESSAGE }, 403);

	const body: unknown = await request.json().catch(() => null);
	const next: Partial<WatchSwitches> = {};
	if (body && typeof body === 'object') {
		for (const s of WATCH_SWITCHES) {
			const v = (body as Record<string, unknown>)[s];
			if (typeof v === 'boolean') next[s] = v;
			else if (v !== undefined) return json({ ok: false, error: 'invalid' }, 400);
		}
	}
	if (!Object.keys(next).length) return json({ ok: false, error: 'invalid' }, 400);

	const now = Date.now();
	const { batchId } = await saveSwitches(caller.tenantId, next, caller.actor, now);
	await emailChange(caller.tenantId, batchId, now);
	return json(await watchView(caller.tenantId), 200, { noStore: true });
};
