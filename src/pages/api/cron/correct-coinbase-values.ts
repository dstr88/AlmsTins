/**
 * GET /api/cron/correct-coinbase-values
 *
 * The one-time pass over stored Coinbase rows from files in a currency other than the US dollar
 * (src/lib/import/server/coinbaseStoredPass.ts). Started by hand, never on a schedule.
 *
 *   (no parameter)  counts only; changes nothing
 *   ?apply=1        corrects the rows the count found, then rebuilds cost basis for those accounts
 *   ?from=N         continues where the call before stopped (its `next`)
 *
 * The response holds numbers and true/false only. Protected by the x-cron-secret header.
 */

import type { APIRoute } from 'astro';
import { json } from '@/lib/http';
import { runCoinbaseStoredPass } from '@/lib/import/server/coinbaseStoredPass';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const secret = process.env.CRON_SECRET;
	if (!secret || request.headers.get('x-cron-secret') !== secret) {
		console.warn('[cron/correct-coinbase-values] Unauthorized');
		return json({ error: 'Unauthorized' }, 401);
	}
	const params = new URL(request.url).searchParams;
	const from = Number(params.get('from') ?? '0');
	const result = await runCoinbaseStoredPass({
		apply: params.get('apply') === '1',
		from: Number.isInteger(from) && from > 0 ? from : 0,
	});
	return json(result, result.ok ? 200 : 503);
};
