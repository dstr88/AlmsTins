/**
 * GET /api/cron/watch-pages
 *
 * Every minute. Reads the watched pages whose turn it is (src/lib/pageWatching/): each page keeps its
 * own next check time, so most minutes there is nothing to do. Every minute because a changed address
 * is read a second time one minute later before its owner is told. Also tries again the emails about
 * changed settings, in every part of Almstins, that no mail server has taken.
 *
 * Started by the Render clock (src/lib/cron/clockSchedule.ts); .github/workflows/watch-pages.yml runs
 * it by hand. The answer is counts only. Protected by CRON_SECRET; never touches sessions.
 */
import type { APIRoute } from 'astro';
import { cronSecretMatches } from '@/lib/agentVault/cronAuth';
import { json } from '@/lib/http';
import { checkDuePages } from '@/lib/pageWatching/server/check';
import { retryChangeEmails } from '@/lib/settingChanges/server/mail';

export const prerender = false;

/** Pages not started after this long keep their turn. One read takes at most 15 seconds. */
const RUN_BUDGET_MS = 180_000;

export const GET: APIRoute = async ({ request }) => {
	if (!cronSecretMatches(process.env.CRON_SECRET, request.headers.get('x-cron-secret'))) {
		return json({ ok: false, error: 'unauthorized' }, 401, { noStore: true });
	}
	const pages = await checkDuePages({ budgetMs: RUN_BUDGET_MS });
	const changes = await retryChangeEmails(Date.now());
	return json({ ok: pages.errors === 0, ...pages, changeEmails: changes.sent, changeEmailsFailed: changes.failed }, 200, { noStore: true });
};
