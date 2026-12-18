/** Who is asking, for the page-watching routes: the account, and the sign-in the record will name. */
import { requireTenantSession } from '@/lib/requireTenantSession';
import { json } from '@/lib/http';
import { actorOf } from '@/lib/settingChanges/server/actor';
import type { Actor } from '@/lib/settingChanges/server/store';

export type WatchCaller = { tenantId: string; actor: Actor };

export async function watchCaller(request: Request): Promise<WatchCaller | Response> {
	const session = await requireTenantSession(request);
	if (!session) return json({ ok: false }, 401);
	if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);
	return { tenantId: session.tenantId, actor: await actorOf(request) };
}
