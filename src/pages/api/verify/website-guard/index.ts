/**
 * /api/verify/website-guard: one account per website (src/lib/websiteGuard/).
 *
 * GET   this account's websites and the ones it is setting up or asking for.
 * POST  { action, ... }  one step (server/actions.ts), answered with { ok, error?, view } where view
 *       is the GET answer read again. A refusal is an ordinary answer: the screen words its code.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { websiteGuardAction } from '@/lib/websiteGuard/server/actions';
import { websiteGuardView } from '@/lib/websiteGuard/server/views';
import { isLang } from '@/lib/i18n/locale';
import { json } from '@/lib/http';

export const prerender = false;
const noStore = { noStore: true };

export const GET: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401, noStore);
  if (session.isDemo) return json({ ok: true, view: { mainEmail: null, websites: [], setups: [] } }, 200, noStore);
  return json({ ok: true, view: await websiteGuardView(session.tenantId) }, 200, noStore);
};

export const POST: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401, noStore);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403, noStore);
  const body = await request.json().catch(() => null);
  try {
    const result = await websiteGuardAction(session.tenantId, body, isLang(body?.lang) ? body.lang : 'en');
    return json({ ...result, view: await websiteGuardView(session.tenantId) }, 200, noStore);
  } catch (e) {
    console.error('[verify/website-guard] not done:', e instanceof Error ? e.name : e);
    return json({ ok: false, error: 'failed' }, 500, noStore);
  }
};
