/**
 * POST /api/verify/plan-keep  { ids: string[] }
 *   -> { ok: true, outcome }  |  { ok: false, error: 'no_notice' | 'not_found' | 'over_limits' }
 *
 * The merchant's pick of which destinations stay when the account's Verify plan has ended or shrunk
 * (src/lib/verifyPlanEnd.ts). Only while a notice runs or a pause is in force; the picks must be the
 * account's own and fit the plan's limits, and they replace any earlier pick. After the pause day
 * the change applies at once.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { setVerifyKeepChoice } from '@/lib/verifyPlanEnd';
import { json } from '@/lib/http';

export const prerender = false;

const STATUS = { no_notice: 409, not_found: 404, over_limits: 400 } as const;

export const POST: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);

  let body: unknown = null;
  try { body = await request.json(); } catch { /* answered below */ }
  const ids = (body as { ids?: unknown } | null)?.ids;
  if (!Array.isArray(ids) || ids.length > 100 || !ids.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 100)) {
    return json({ ok: false, error: 'invalid' }, 400);
  }
  const result = await setVerifyKeepChoice(session.tenantId, ids as string[]);
  if (!result.ok) return json(result, STATUS[result.error]);
  return json(result);
};
