/**
 * POST /api/billing/portal: Stripe's billing page for the tracker subscription, with the tracker's
 * own setup: change plan or billing interval, update the card, read invoices, cancel.
 *
 * Signed in, not the demo, a verified email: the checks in src/lib/billing/server/route.ts.
 * Answers { ok, url } for the browser to follow. Logic: src/lib/billing/server/tracker.ts.
 */
import { billingRoute } from '@/lib/billing/server/route';
import { openTrackerPortal } from '@/lib/billing/server/tracker';

export const prerender = false;

export const POST = billingRoute('billing/portal', () => true, async ({ stripe, tenantId, origin }) => {
  const { PRICE_TO_PLAN } = await import('@/lib/stripe');
  return openTrackerPortal(stripe, PRICE_TO_PLAN, tenantId, origin);
});
