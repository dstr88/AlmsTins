/**
 * GET /api/wallets/updating: whether this account's wallets are being brought up to date after
 * time away (src/lib/sync/server/catchUp.ts), and how many are done. Feeds the line on the Vault,
 * Addresses and Bookkeeping pages.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { json } from '@/lib/http';
import { catchUpProgress } from '@/lib/sync/server/catchUp';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return json({ error: 'UNAUTHORIZED' }, 401, { noStore: true });
	const progress = await catchUpProgress(session.tenantId).catch(() => null);
	return json({ ok: true, updating: progress !== null, done: progress?.done ?? 0, total: progress?.total ?? 0 }, 200, { noStore: true });
};
