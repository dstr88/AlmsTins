/**
 * POST /api/billing/checkout { priceId }: Stripe checkout for a tracker plan (Starter, Pro,
 * Unlimited; monthly or yearly). Refused while the account has an open subscription: a change of
 * plan goes through Stripe's billing page (/api/billing/portal).
 *
 * Signed in, not the demo, a verified email: the checks in src/lib/billing/server/route.ts.
 * Answers { ok, url } for the browser to follow. Logic: src/lib/billing/server/tracker.ts.
 */
import { billingRoute } from '@/lib/billing/server/route';
import { startTrackerCheckout } from '@/lib/billing/server/tracker';

export const prerender = false;

export const POST = billingRoute('billing/checkout', () => true, async ({ stripe, tenantId, origin, request }) => {
  const { PRICE_TO_PLAN } = await import('@/lib/stripe');
  const body = (await request.json().catch(() => null)) as { priceId?: unknown } | null;
  return startTrackerCheckout(stripe, PRICE_TO_PLAN, tenantId, origin, body?.priceId);
});
