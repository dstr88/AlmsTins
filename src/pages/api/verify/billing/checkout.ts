/**
 * POST /api/verify/billing/checkout { plan: 'business' | 'pro', interval: 'monthly' | 'yearly' }:
 * Stripe checkout for a Verify paid plan. The server picks the price. Refused while the account
 * has an open subscription: a change of plan or interval goes through Stripe's billing page
 * (/api/verify/billing/portal).
 *
 * Signed in, not the demo, a verified email, and billing open to this account (the testers switch
 * in src/lib/verifyBilling.ts): the checks in src/lib/billing/server/route.ts. Answers
 * { ok, url } for the browser to follow. Logic: src/lib/billing/server/verify.ts.
 */
import { billingRoute } from '@/lib/billing/server/route';
import { startVerifyCheckout, verifyBillingAvailableFor } from '@/lib/billing/server/verify';

export const prerender = false;

export const POST = billingRoute(
  'verify/billing/checkout',
  (tenantId) => verifyBillingAvailableFor(tenantId, false),
  async ({ stripe, tenantId, origin, request }) => {
    const body = (await request.json().catch(() => null)) as { plan?: unknown; interval?: unknown } | null;
    return startVerifyCheckout(stripe, tenantId, origin, body?.plan, body?.interval);
  },
);
