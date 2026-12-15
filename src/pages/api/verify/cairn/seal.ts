/**
 * POST /api/verify/cairn/seal — the deliberate act (authenticated).
 *
 * Body: { projectId }
 *
 * Signs the whole schedule at once: every milestone gets its signed manifest, the project
 * manifest embeds every milestone digest and is signed over the lot, and the project
 * digest is stamped to Bitcoin. After this the schedule is read-only and inspectors can
 * be invited. Owner-scoped; refuses an empty or already-sealed schedule.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { sealProject } from '@/lib/cairnRegistry';
import { json } from '@/lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false, error: 'unauthenticated' }, 401);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);

  let body: any = {};
  try { body = await request.json(); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }

  const result = await sealProject(session.tenantId, String(body.projectId ?? ''));
  // 409 plan_limit / free_plan_locked: the account holds its plan's open contracts already
  // (src/lib/receivables/server/entitlements.ts); a sealed project is one of them.
  const conflict = result.ok ? false
    : result.error === 'already_sealed' || result.error === 'plan_limit' || result.error === 'free_plan_locked' || result.error === 'contract_busy';
  return result.ok ? json(result)
    : json(result, result.error === 'not_found' ? 404 : conflict ? 409 : 400);
};
