/**
 * POST /api/billing/agentics/portal: Stripe's billing page for this account's Agentics plan, with
 * Agentics' own setup: move between 20 and 100 wallets or monthly and yearly, update the card, read
 * invoices, cancel.
 *
 * Signed in, not the demo, a verified email, and billing open to this account: the checks in
 * src/lib/billing/server/route.ts. Answers { ok, url } for the browser to follow. Logic:
 * src/lib/billing/server/agentics.ts.
 */
import { billingRoute } from '@/lib/billing/server/route';
import { agenticsBillingAvailableFor, openAgenticsPortal } from '@/lib/billing/server/agentics';

export const prerender = false;

export const POST = billingRoute(
  'billing/agentics/portal',
  (tenantId) => agenticsBillingAvailableFor(tenantId, false),
  ({ stripe, tenantId, origin }) => openAgenticsPortal(stripe, tenantId, origin),
);
