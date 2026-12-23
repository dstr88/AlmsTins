/**
 * POST /api/verify/billing/portal: Stripe's billing page for this account's Verify plan, with
 * Verify's own setup: move between Business and Pro or monthly and yearly, update the card, read
 * invoices, cancel.
 *
 * Signed in, not the demo, a verified email, and billing open to this account: the checks in
 * src/lib/billing/server/route.ts. Answers { ok, url } for the browser to follow. Logic:
 * src/lib/billing/server/verify.ts.
 */
import { billingRoute } from '@/lib/billing/server/route';
import { openVerifyPortal, verifyBillingAvailableFor } from '@/lib/billing/server/verify';

export const prerender = false;

export const POST = billingRoute(
  'verify/billing/portal',
  (tenantId) => verifyBillingAvailableFor(tenantId, false),
  ({ stripe, tenantId, origin }) => openVerifyPortal(stripe, tenantId, origin),
);
