/**
 * POST /api/billing/agentics/checkout { size: 'wallets20' | 'wallets100', interval: 'monthly' | 'yearly' }:
 * Stripe checkout for an Agentics paid size. The server picks the price. Refused while the account
 * has an open subscription: a change of size or interval goes through Stripe's billing page
 * (/api/billing/agentics/portal).
 *
 * Signed in, not the demo, a verified email, and billing open to this account (the testers switch
 * in src/lib/agentVault/billing.ts): the checks in src/lib/billing/server/route.ts. Answers
 * { ok, url } for the browser to follow. Logic: src/lib/billing/server/agentics.ts.
 */
import { billingRoute } from '@/lib/billing/server/route';
import { agenticsBillingAvailableFor, startAgenticsCheckout } from '@/lib/billing/server/agentics';

export const prerender = false;

export const POST = billingRoute(
  'billing/agentics/checkout',
  (tenantId) => agenticsBillingAvailableFor(tenantId, false),
  async ({ stripe, tenantId, origin, request }) => {
    const body = (await request.json().catch(() => null)) as { size?: unknown; interval?: unknown } | null;
    return startAgenticsCheckout(stripe, tenantId, origin, body?.size, body?.interval);
  },
);
