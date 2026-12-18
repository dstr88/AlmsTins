/**
 * Watching the page where one of the account's addresses or payment links is shown.
 *
 * PUT    /api/verify/destinations/:id/watch  { url, every }  watch a page, or change the page or how
 *                                            often. A new page is read first and refused, with the
 *                                            reason, unless it marks this address.
 * POST   /api/verify/destinations/:id/watch  check it now
 * DELETE /api/verify/destinations/:id/watch  stop watching. Open to every account, always.
 *
 * Setting and checking are open to the accounts maySetWatchedPage() allows (src/lib/pageWatch.ts).
 * Reads are limited per account. Every change is recorded and emailed (src/lib/pageWatching/server).
 */
import type { APIRoute } from 'astro';
import { json } from '@/lib/http';
import { PAGE_WATCH_CLOSED_MESSAGE, maySetWatchedPage } from '@/lib/pageWatch';
import { isWatchEvery, needsPaidPlan } from '@/lib/pageWatching/rules';
import { checkNow, readBeforeSaving } from '@/lib/pageWatching/server/check';
import { emailChange } from '@/lib/settingChanges/server/mail';
import { watchCaller, type WatchCaller } from '@/lib/pageWatching/server/session';
import { readTarget, saveWatch, stopWatch, type WatchTarget } from '@/lib/pageWatching/server/store';
import { watchView } from '@/lib/pageWatching/server/view';
import { createFixedWindowLimiter } from '@/lib/rateLimit';
import { getVerifyEntitlements } from '@/lib/verifyEntitlements';

export const prerender = false;

export const URL_MAX = 512;
/** Reads an account can ask for in an hour, saving and "Check now" together. Scheduled reads don't count. */
export const READS_PER_HOUR = 20;
export const reads = createFixedWindowLimiter({ windowMs: 60 * 60_000, max: READS_PER_HOUR });

const refuse = (error: string, status: number, more: Record<string, unknown> = {}) => json({ ok: false, error, ...more }, status, { noStore: true });

async function target(request: Request, id: string | undefined): Promise<{ caller: WatchCaller; t: WatchTarget } | Response> {
	const caller = await watchCaller(request);
	if (caller instanceof Response) return caller;
	const t = id ? await readTarget(caller.tenantId, id) : null;
	return t ? { caller, t } : refuse('not_found', 404);
}

const closed = () => refuse('not_open', 403, { message: PAGE_WATCH_CLOSED_MESSAGE });

export const PUT: APIRoute = async ({ request, params }) => {
	const found = await target(request, params.id);
	if (found instanceof Response) return found;
	const { caller, t } = found;
	const { tenantId, actor } = caller;
	if (!maySetWatchedPage(tenantId)) return closed();

	const body = (await request.json().catch(() => null)) as { url?: unknown; every?: unknown } | null;
	const url = typeof body?.url === 'string' ? body.url.trim() : '';
	const every = body?.every;
	if (!isWatchEvery(every)) return refuse('invalid', 400);
	if (!/^https:\/\//i.test(url) || url.length > URL_MAX || !URL.canParse(url)) return refuse('invalid_url', 400);
	// A PIX or UPI code is stored as a fingerprint, so a page can't be compared with it.
	if (t.kind === 'qr' && t.rail !== 'url') return refuse('not_watchable', 400);
	if (!t.proven || t.paused) return refuse('not_proven', 409);
	if (needsPaidPlan(every) && every !== t.everyMinutes && (await getVerifyEntitlements(tenantId)).plan === 'free') return refuse('paid_plan', 403);

	let confirmedAt: number | null = null;
	if (url !== t.url) {
		if (reads.hit(tenantId)) return refuse('too_many', 429);
		const read = await readBeforeSaving(tenantId, t, url);
		if (!read.ok) return refuse(read.reason, 422, { found: read.found });
		confirmedAt = Date.now();
	}
	const now = Date.now();
	await emailChange(tenantId, await saveWatch(tenantId, t, { url, everyMinutes: every }, confirmedAt, actor, now), now);
	return json(await watchView(tenantId), 200, { noStore: true });
};

export const POST: APIRoute = async ({ request, params }) => {
	const found = await target(request, params.id);
	if (found instanceof Response) return found;
	const { caller: { tenantId }, t } = found;
	if (!maySetWatchedPage(tenantId)) return closed();
	if (!t.url) return refuse('not_watched', 409);
	if (reads.hit(tenantId)) return refuse('too_many', 429);
	await checkNow(tenantId, t.id);
	return json(await watchView(tenantId), 200, { noStore: true });
};

export const DELETE: APIRoute = async ({ request, params }) => {
	const found = await target(request, params.id);
	if (found instanceof Response) return found;
	const { caller: { tenantId, actor }, t } = found;
	const now = Date.now();
	await emailChange(tenantId, await stopWatch(tenantId, t, actor, now), now);
	return json(maySetWatchedPage(tenantId) ? await watchView(tenantId) : { ok: true, open: false }, 200, { noStore: true });
};
