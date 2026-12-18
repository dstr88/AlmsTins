/**
 * DELETE /api/verify/destinations/:id  — remove one of the tenant's Destinations
 * PATCH  /api/verify/destinations/:id  — one change per request, whichever field the body names:
 *                                        `label` (the owner's own label) or `monitorUrl` (the
 *                                        published-page monitor). Null or '' clears that field;
 *                                        a field the body leaves out is never touched.
 *                                        Setting a page to watch is open to the deployment owner
 *                                        only, until PAGE_WATCH_OPEN (src/lib/pageWatch.ts).
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { deleteDestination, setDestinationLabel, setMonitorUrl } from '@/lib/verifyRegistry';
import { PAGE_WATCH_CLOSED_MESSAGE, maySetWatchedPage } from '@/lib/pageWatch';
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

  let body: any = null;
  try { body = await request.json(); } catch { /* not JSON: refused below */ }
  const has = (field: string) => body !== null && typeof body === 'object' && field in body;
  if (has('label') === has('monitorUrl')) return json({ ok: false, error: 'invalid' }, 400);

  if (has('label')) {
    if (body.label !== null && typeof body.label !== 'string') return json({ ok: false, error: 'invalid' }, 400);
    const result = await setDestinationLabel(session.tenantId, id, body.label);
    if (!result.ok) return json(result, result.error === 'not_found' ? 404 : 409);
    return json(result);
  }

  const monitorUrl = body.monitorUrl == null ? null : String(body.monitorUrl);
  if (monitorUrl !== null && monitorUrl.trim() !== '' && !maySetWatchedPage(session.tenantId)) {
    return json({ ok: false, error: 'not_open', message: PAGE_WATCH_CLOSED_MESSAGE }, 403);
  }
  const result = await setMonitorUrl(session.tenantId, id, monitorUrl);
  if (!result.ok) return json(result, result.error === 'not_found' ? 404 : 400);
  return json(result);
};
