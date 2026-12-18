/**
 * GET  /api/verify/destinations  — list the tenant's registered Destinations (with the
 *                                  owner-only needsReproof flag; see listDestinationsForOwner)
 *                                  the plan the account is on (id and name) and its limits:
 *                                  per kind, and in total over both kinds (verifyEntitlements.ts),
 *                                  the plan-end notice when one is running (verifyPlanEnd.ts),
 *                                  and what online billing offers this account (billing/server/verify.ts)
 * POST /api/verify/destinations  — register a new Destination (capped by the plan; 403 limit_reached)
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { listDestinationsForOwner, createDestination } from '@/lib/verifyRegistry';
import { getVerifyEntitlements } from '@/lib/verifyEntitlements';
import { getVerifyPlanNotice } from '@/lib/verifyPlanEnd';
import { verifyBillingAction, verifyIntervalsOnSale } from '@/lib/billing/server/verify';
import { json } from '@/lib/http';
import { getLang } from '@/lib/i18n/locale';
import { registerRefusalText, wrongNetworkText } from '@/i18n/components/addressFormat';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  const [destinations, entitlements, notice, action] = await Promise.all([
    listDestinationsForOwner(session.tenantId),
    getVerifyEntitlements(session.tenantId),
    getVerifyPlanNotice(session.tenantId),
    // Billing is a side line: a failure to read it shows no buttons, never a failed list.
    verifyBillingAction(session.tenantId, session.isDemo ?? false).catch(() => null),
  ]);
  // The plan and its caps (null: no limit), so the dashboard words the same rule the write enforces.
  return json({
    ok: true,
    destinations,
    plan: { id: entitlements.plan, name: entitlements.label },
    limits: entitlements.limits,
    notice,
    billing: { action, intervals: action ? verifyIntervalsOnSale() : [] },
  });
};

export const POST: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);

  let body: any = {};
  try { body = await request.json(); } catch { /* ignore */ }

  const result = await createDestination(session.tenantId, {
    kind: body.kind === 'qr' ? 'qr' : 'address',
    rail: String(body.rail ?? ''),
    value: String(body.value ?? ''),
    label: body.label ?? null,
  });

  if (!result.ok) {
    // An address refused for its format or its network: the sentence in the account's language
    // (registerDestination shows `message` as it comes).
    if (result.error === 'address_format') {
      return json({ ...result, message: registerRefusalText(result.verdict, getLang(request)) }, 400);
    }
    if (result.error === 'wrong_network') {
      return json({ ...result, message: wrongNetworkText(result.networks, getLang(request)) }, 400);
    }
    const status = result.error === 'limit_reached' ? 403
      : result.error === 'claimed_elsewhere' || result.error === 'name_taken' ? 409
      : 400;
    return json(result, status);
  }
  return json(result);
};
