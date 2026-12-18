/**
 * The switch for the address book's look-alike email (src/lib/lookalikeAlerts/), one per account, on
 * unless turned off. GET answers it with the record of its changes; POST { enabled } sets it. Every
 * change is recorded and emailed.
 */
import type { APIRoute } from 'astro';
import { json } from '@/lib/http';
import { areaOf, readSwitch, saveSwitch } from '@/lib/lookalikeAlerts/server/store';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { actorOf } from '@/lib/settingChanges/server/actor';
import { emailChange } from '@/lib/settingChanges/server/mail';
import { readChanges } from '@/lib/settingChanges/server/store';

export const prerender = false;

const LOG_SHOWN = 20;

async function view(tenantId: string) {
	const [enabled, log] = await Promise.all([readSwitch(tenantId, 'book'), readChanges(tenantId, areaOf('book'), LOG_SHOWN)]);
	return json({ ok: true, enabled, log }, 200, { noStore: true });
}

export const GET: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return json({ ok: false }, 401);
	if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);
	return view(session.tenantId);
};

export const POST: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return json({ ok: false }, 401);
	if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);
	const body = (await request.json().catch(() => null)) as { enabled?: unknown } | null;
	if (typeof body?.enabled !== 'boolean') return json({ ok: false, error: 'invalid' }, 400);
	const now = Date.now();
	await emailChange(session.tenantId, await saveSwitch(session.tenantId, 'book', body.enabled, await actorOf(request), now), now);
	return view(session.tenantId);
};
