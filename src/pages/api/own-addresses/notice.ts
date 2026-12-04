/**
 * GET and POST /api/own-addresses/notice: the Vault's reminder that an address found by "Find my
 * other addresses" was not added because the plan's tins are in use (plan of Dec 4, 2026, at
 * Donnie's request). GET answers { ok, notice: null | { count, address, chain, foundFromWalletId } }
 * from own_address_suggestions; the Vault asks once on load, outside the net-worth cache so it is
 * never stale. POST { action: 'close' } closes the open notices; they reopen if an add is refused
 * again. The notice is a line on the page, not an email: nothing is sent.
 */

import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { json } from '@/lib/http';
import { closeLimitNotices, openLimitNotice } from '@/lib/ownAddresses/store';
import { getActivePlan } from '@/lib/subscriptions';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return json({ error: 'UNAUTHORIZED' }, 401, { noStore: true });
	try {
		const notice = await openLimitNotice(session.tenantId);
		if (!notice) return json({ ok: true, notice: null }, 200, { noStore: true });
		const plan = await getActivePlan(session.tenantId);
		return json({ ok: true, notice: { ...notice, planLabel: plan.label, limit: plan.walletLimit } }, 200, { noStore: true });
	} catch (err) {
		console.warn('[own-addresses] notice read failed', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
		return json({ ok: true, notice: null }, 200, { noStore: true });
	}
};

export const POST: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return json({ error: 'UNAUTHORIZED' }, 401, { noStore: true });
	if (session.isDemo) return json({ error: 'DEMO_READONLY' }, 403, { noStore: true });
	const body = await request.json().catch(() => ({}));
	if (String(body?.action ?? '') !== 'close') return json({ error: 'BAD_ACTION' }, 400, { noStore: true });
	await closeLimitNotices(session.tenantId);
	return json({ ok: true }, 200, { noStore: true });
};
