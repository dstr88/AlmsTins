/**
 * POST /api/verify/receivables/billing/checkout: Start Stripe checkout for Receivables Standard blocks (quantity = blocks). Refused while the account already has an open subscription: more blocks are a quantity change on Stripe's billing page.
 *
 * Signed in, not the demo, a verified email, and billing open to this account (the switch in
 * src/lib/receivables/billing.ts): the checks in src/lib/billing/server/route.ts. Answers
 * { ok, url } for the browser to follow. Logic: src/lib/receivables/server/billing.ts.
 */
import { billingRoute } from '@/lib/billing/server/route';
import { billingAvailableFor, startReceivablesCheckout } from '@/lib/receivables/server/billing';

export const prerender = false;

export const POST = billingRoute(
  'receivables/billing/checkout',
  (tenantId) => billingAvailableFor(tenantId, false),
  ({ stripe, tenantId, origin }) => startReceivablesCheckout(stripe, tenantId, origin),
);
