/**
 * DELETE /api/verify/destinations/:id  — remove one of the tenant's Destinations
 * PATCH  /api/verify/destinations/:id  — { label }: the owner's own label. Null or '' removes it.
 *
 * Watching the page where a destination is shown has its own route, [id]/watch.ts.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { deleteDestination, setDestinationLabel } from '@/lib/verifyRegistry';
import { emailChange } from '@/lib/settingChanges/server/mail';
import { actorOf } from '@/lib/settingChanges/server/actor';
import { logChanges, readTarget, watchOffLine } from '@/lib/pageWatching/server/store';
import { reconcileVerifyPlan } from '@/lib/verifyPlanEnd';
import { json } from '@/lib/http';

export const prerender = false;

export const DELETE: APIRoute = async ({ request, params }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);
  const id = String(params.id ?? '');
  if (!id) return json({ ok: false, error: 'invalid' }, 400);
  // Removing a destination ends the watching of its page, so it leaves the same line and email as
  // turning watching off. A failure here never stops the removal.
  const watched = await readTarget(session.tenantId, id).then((t) => (t ? watchOffLine(t) : null)).catch(() => null);
  await deleteDestination(session.tenantId, id);
  if (watched) {
    const now = Date.now();
    try { await emailChange(session.tenantId, await logChanges(session.tenantId, await actorOf(request), [watched], now), now); }
    catch (err) { console.error('[verify] a removed watched page was not recorded', { name: String((err as { name?: unknown })?.name ?? 'Error') }); }
  }
  // Removing enough destinations to fit the plan ends a running notice and restores any paused one.
  try { await reconcileVerifyPlan(session.tenantId); }
  catch (err) { console.error('[verify] plan check after a removal failed', { name: String((err as { name?: unknown })?.name ?? 'Error') }); }
  return json({ ok: true });
};

export const PATCH: APIRoute = async ({ request, params }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);
  const id = String(params.id ?? '');
  if (!id) return json({ ok: false, error: 'invalid' }, 400);

  let body: any = null;
  try { body = await request.json(); } catch { /* not JSON: refused below */ }
  if (body === null || typeof body !== 'object' || !('label' in body)) return json({ ok: false, error: 'invalid' }, 400);
  if (body.label !== null && typeof body.label !== 'string') return json({ ok: false, error: 'invalid' }, 400);
  const result = await setDestinationLabel(session.tenantId, id, body.label);
  if (!result.ok) return json(result, result.error === 'not_found' ? 404 : 409);
  return json(result);
};
