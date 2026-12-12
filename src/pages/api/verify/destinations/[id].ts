/**
 * DELETE /api/verify/destinations/:id  — remove one of the tenant's Destinations
 * PATCH  /api/verify/destinations/:id  — set/clear the published-page monitor URL
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { deleteDestination, setMonitorUrl } from '@/lib/verifyRegistry';
import { reconcileVerifyPlan } from '@/lib/verifyPlanEnd';
import { json } from '@/lib/http';

export const prerender = false;

export const DELETE: APIRoute = async ({ request, params }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);
  const id = String(params.id ?? '');
  if (!id) return json({ ok: false, error: 'invalid' }, 400);
  await deleteDestination(session.tenantId, id);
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

  let body: any = {};
  try { body = await request.json(); } catch { /* ignore */ }
  // null / '' clears monitoring; a string sets it.
  const raw = body.monitorUrl;
  const monitorUrl = raw == null ? null : String(raw);

  const result = await setMonitorUrl(session.tenantId, id, monitorUrl);
  if (!result.ok) return json(result, result.error === 'not_found' ? 404 : 400);
  return json(result);
};
