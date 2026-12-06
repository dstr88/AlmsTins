/**
 * POST /api/verify/receivables/billing/checkout: Start Stripe checkout for Receivables Standard blocks (quantity = blocks). Refused while the account already has an open subscription: more blocks are a quantity change on Stripe's billing page.
 *
 * Signed in, not the demo, a verified email, and billing open to this account (the switch in
 * src/lib/receivables/billing.ts). Answers { ok, url } for the browser to follow. Logic:
 * src/lib/receivables/server/billing.ts.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { getAuthSession } from '@/lib/authSession';
import { isVerifiedUser } from '@/lib/sessionGate';
import { billingAvailableFor, startReceivablesCheckout } from '@/lib/receivables/server/billing';
import { json } from '@/lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false, error: 'unauthenticated' }, 401, { noStore: true });
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403, { noStore: true });
  if (!billingAvailableFor(session.tenantId, false)) return json({ ok: false, error: 'not_available' }, 403, { noStore: true });

  const auth = await getAuthSession(request);
  if (!(await isVerifiedUser(auth?.user?.id))) return json({ ok: false, error: 'email_unverified' }, 403, { noStore: true });

  try {
    const { stripe } = await import('@/lib/stripe');
    const r = await startReceivablesCheckout(stripe, session.tenantId, new URL(request.url).origin);
    if (!r.ok) return json(r, r.error === 'price_unset' ? 503 : 409, { noStore: true });
    return json(r, 200, { noStore: true });
  } catch (err) {
    console.error('[receivables/billing/checkout]', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'stripe_error' }, 502, { noStore: true });
  }
};
