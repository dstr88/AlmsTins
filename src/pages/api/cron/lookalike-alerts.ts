/**
 * GET /api/cron/lookalike-alerts
 *
 * Hourly. Looks for look-alike addresses that turned up since the last look, in the accounts whose
 * wallets or agents' wallets were read since then, and sends each account at most one email about the
 * address book and one about Agentics (src/lib/lookalikeAlerts/). Wallets are read about once a day,
 * so most hours look at few accounts. The first run only starts the watching: what is already stored
 * is never emailed.
 *
 * Started by the Render clock (src/lib/cron/clockSchedule.ts); .github/workflows/lookalike-alerts.yml
 * runs it by hand. The answer is counts only. Protected by CRON_SECRET; never touches sessions.
 */
import type { APIRoute } from 'astro';
import { cronSecretMatches } from '@/lib/agentVault/cronAuth';
import { json } from '@/lib/http';
import { runLookalikeAlerts } from '@/lib/lookalikeAlerts/server/scan';

export const prerender = false;

/** Accounts not looked at within this time are first next hour. */
const RUN_BUDGET_MS = 8 * 60_000;

export const GET: APIRoute = async ({ request }) => {
	if (!cronSecretMatches(process.env.CRON_SECRET, request.headers.get('x-cron-secret'))) {
		return json({ ok: false, error: 'unauthorized' }, 401, { noStore: true });
	}
	const counts = await runLookalikeAlerts({ budgetMs: RUN_BUDGET_MS });
	return json({ ok: counts.errors === 0, ...counts }, 200, { noStore: true });
};
