/**
 * POST /api/verify/receivables/billing/portal: Open Stripe's billing page for this account's Receivables subscription: add or remove blocks, update the card, read invoices, cancel.
 *
 * Signed in, not the demo, a verified email, and billing open to this account (the switch in
 * src/lib/receivables/billing.ts): the checks in src/lib/billing/server/route.ts. Answers
 * { ok, url } for the browser to follow. Logic: src/lib/receivables/server/billing.ts.
 */
import { billingRoute } from '@/lib/billing/server/route';
import { billingAvailableFor, openReceivablesPortal } from '@/lib/receivables/server/billing';

export const prerender = false;

export const POST = billingRoute(
  'receivables/billing/portal',
  (tenantId) => billingAvailableFor(tenantId, false),
  ({ stripe, tenantId, origin }) => openReceivablesPortal(stripe, tenantId, origin),
);
