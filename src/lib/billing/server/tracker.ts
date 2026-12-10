/**
 * Billing for the almstins.com tracker (Starter, Pro, Unlimited, each monthly or yearly), on the
 * shared core. The page posts the price the buyer picked; checkout sells only a tracker price,
 * with the promotion code box. Once the account has a subscription, a change of plan or of billing
 * interval goes through Stripe's billing page, which moves the one subscription to the new price:
 * a second checkout would start a second subscription and bill both.
 *
 * The tracker keeps its subscriptions table, one row per account; the webhook writes it
 * (src/pages/api/billing/webhook.ts).
 */
import type Stripe from 'stripe';
import { db } from '@/lib/db';
import { ALMSTINS_PRODUCT, almstinsPlanForPrice } from '@/lib/billingProducts';
import type { BillingResult, BillingRow } from '../products';
import { startCheckout } from './checkout';
import { openPortal, type PortalSpec } from './portal';

export async function readTrackerRow(tenantId: string): Promise<BillingRow | null> {
  const r = await db.execute({
    sql: `SELECT status, stripe_customer_id, stripe_subscription_id FROM subscriptions WHERE tenant_id = ? LIMIT 1`,
    args: [tenantId],
  });
  return (r.rows[0] as BillingRow | undefined) ?? null;
}

/** The tracker's prices that are set in this environment (PRICE_TO_PLAN in src/lib/stripe.ts). */
export function trackerPrices(priceToPlan: Record<string, string>): string[] {
  return Object.keys(priceToPlan).filter((p) => almstinsPlanForPrice(p, priceToPlan) !== null).sort();
}

export async function startTrackerCheckout(
  stripe: Stripe,
  priceToPlan: Record<string, string>,
  tenantId: string,
  origin: string,
  priceId: unknown,
): Promise<BillingResult> {
  // The Stripe account sells other products too, and the price id comes from the browser. Only a
  // tracker price may buy through here, or the buyer would pay for something this never grants.
  if (typeof priceId !== 'string' || !almstinsPlanForPrice(priceId, priceToPlan)) return { ok: false, error: 'unknown_price' };
  return startCheckout(stripe, {
    tag: ALMSTINS_PRODUCT,
    tenantId,
    origin,
    row: await readTrackerRow(tenantId),
    price: priceId,
    // Codes and their limits (yearly only, percent off) are made in the Stripe dashboard.
    promotionCodes: true,
    successPath: '/dashboard/billing?success=1',
    cancelPath: '/dashboard/billing?cancelled=1',
  });
}

/**
 * The tracker's billing-page setup: move between its prices. A move up is charged its prorated
 * share at once; a move to a cheaper plan, or from yearly to monthly, waits for the end of the
 * period already paid, so no credit is left over.
 */
const portalSpec = (prices: string[]): PortalSpec => ({
  key: 'stripe:portal:almstins:v1',
  headline: 'Almstins: your plan',
  prices,
  updates: ['price'],
  scheduleAtPeriodEnd: ['decreasing_item_amount', 'shortening_interval'],
});

export async function openTrackerPortal(
  stripe: Stripe,
  priceToPlan: Record<string, string>,
  tenantId: string,
  origin: string,
): Promise<BillingResult> {
  return openPortal(stripe, portalSpec(trackerPrices(priceToPlan)), await readTrackerRow(tenantId), `${origin}/dashboard/billing`);
}
