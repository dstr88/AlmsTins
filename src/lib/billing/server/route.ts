/**
 * The checks every billing route makes before it calls Stripe, and the answer it gives: signed in,
 * not the demo, billing available to this account, a confirmed email. Answers { ok, url } for the
 * browser to follow (src/lib/billing/goToStripe.ts), or { ok: false, error }.
 */
import type { APIRoute } from 'astro';
import { stripeModeProblem } from '@/lib/siteMode';
import type Stripe from 'stripe';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { getAuthSession } from '@/lib/authSession';
import { isVerifiedUser } from '@/lib/sessionGate';
import { json } from '@/lib/http';
import { siteOrigin } from '@/lib/siteOrigin';
import type { BillingError, BillingResult } from '../products';

export interface BillingCall {
  stripe: Stripe;
  tenantId: string;
  origin: string;
  request: Request;
}

const STATUS: Record<BillingError, number> = {
  already_subscribed: 409,
  no_subscription: 409,
  price_unset: 503,
  unknown_price: 400,
};

export function billingRoute(
  name: string,
  available: (tenantId: string) => boolean,
  run: (c: BillingCall) => Promise<BillingResult>,
): APIRoute {
  return async ({ request }) => {
    const session = await requireTenantSession(request);
    if (!session) return json({ ok: false, error: 'unauthenticated' }, 401, { noStore: true });
    if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403, { noStore: true });
    if (!available(session.tenantId)) return json({ ok: false, error: 'not_available' }, 403, { noStore: true });

    // A Stripe key of the wrong mode for this copy of the site (src/lib/siteMode.ts): stop here.
    const wrongMode = stripeModeProblem();
    if (wrongMode) {
      console.error(`[${name}] ${wrongMode}`);
      return json({ ok: false, error: 'stripe_mode' }, 503, { noStore: true });
    }

    const auth = await getAuthSession(request);
    if (!(await isVerifiedUser(auth?.user?.id))) return json({ ok: false, error: 'email_unverified' }, 403, { noStore: true });

    try {
      // The return address Stripe sends the buyer back to is the site's own (src/lib/siteOrigin.ts),
      // never the request's: behind Render's proxy that is localhost.
      // Loaded here, not at the top: the client throws on import without a key.
      const { stripe } = await import('@/lib/stripe');
      const r = await run({ stripe, tenantId: session.tenantId, origin: siteOrigin(), request });
      return json(r, r.ok ? 200 : STATUS[r.error], { noStore: true });
    } catch (err) {
      console.error(`[${name}]`, err instanceof Error ? err.message : err);
      return json({ ok: false, error: 'stripe_error' }, 502, { noStore: true });
    }
  };
}
