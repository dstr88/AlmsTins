/**
 * GET  /api/petro-tins/deleted — everything deleted in PetroTins and not deleted forever
 * POST /api/petro-tins/deleted — { action: 'bring_back' | 'delete_forever', id }
 *
 * Rules: src/lib/petro-tins/server/deleted.ts.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { json } from '@/lib/http';
import { bringBack, deleteForever, listDeleted } from '@/lib/petro-tins/server/deleted';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  return json({ ok: true, items: await listDeleted(session.tenantId) });
};

export const POST: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);

  let body: any = {};
  try { body = await request.json(); } catch { /* refused below */ }
  const id = typeof body?.id === 'string' ? body.id : '';

  if (id && body.action === 'bring_back') {
    const result = await bringBack(session.tenantId, id);
    return json(result, result.ok ? 200 : 409);
  }
  if (id && body.action === 'delete_forever') {
    await deleteForever(session.tenantId, id);
    return json({ ok: true });
  }
  return json({ ok: false, error: 'invalid' }, 400);
};
