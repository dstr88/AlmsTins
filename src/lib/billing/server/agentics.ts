/**
 * Billing for the Agentics paid sizes (20 or 100 wallets, monthly or yearly), on the shared core.
 * The vault's account page posts the size and interval; the server picks the price, so the browser
 * never names one. Once the account has a subscription, a change of size or interval goes through
 * Stripe's billing page, on the same subscription. Plan file claudeAgenticsStripe-plan.html.
 *
 * The plan row is agentics_subscriptions (src/lib/agentVault/subscriptionStore.ts); the Vault's
 * limits read it (src/lib/agentVault/entitlements.ts). The webhook hands Agentics events here
 * (./webhookRoutes.ts); this writes only that table.
 */
import type Stripe from 'stripe';
import { db } from '@/lib/db';
import { formatUsd } from '@/lib/format';
import { isOwner } from '@/lib/owner';
import { cancelSubscriptionNow } from '@/lib/accountDeleteBilling';
import {
  AGENTICS_BILLING_OPEN, AGENTICS_PRODUCT, agenticsPriceFor, agenticsPriceMap, isAgenticsBilling,
} from '@/lib/agentVault/billing';
import { AGENTICS_PAID_SIZES } from '@/lib/agentVault/plans';
import { ensureAgenticsSubscriptions, readAgenticsRow } from '@/lib/agentVault/subscriptionStore';
import { billingAvailable, hasOpenSubscription, parseTesters, type BillingResult } from '../products';
import { startCheckout } from './checkout';
import { PLAN_PAGES } from '../planPages';
import { openPortal, type PortalSpec } from './portal';
import { firstPriceId, ownerMail, periodEndIso, tenantExists } from './stripeFacts';

const prices = () => agenticsPriceMap(process.env);

const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

/** Whether this account may buy or manage a paid size online: at least one price set, and the switch. */
export function agenticsBillingAvailableFor(tenantId: string, isDemo: boolean): boolean {
  if (prices().size === 0) return false;
  return billingAvailable({
    tenantId,
    isOwner: isOwner(tenantId),
    isDemo,
    open: AGENTICS_BILLING_OPEN,
    testers: parseTesters(process.env.AGENTICS_BILLING_TESTERS),
  });
}

/** What the account page offers: checkout, Stripe's billing page, or nothing (write to us). */
export type AgenticsBillingAction = 'buy' | 'manage' | null;

export async function agenticsBillingAction(tenantId: string, isDemo: boolean): Promise<AgenticsBillingAction> {
  if (!agenticsBillingAvailableFor(tenantId, isDemo)) return null;
  return hasOpenSubscription(await readAgenticsRow(tenantId)) ? 'manage' : 'buy';
}

/** Which intervals have a price set for every size, so the page offers only what can be bought. */
export function agenticsIntervalsOnSale(): Array<'monthly' | 'yearly'> {
  return (['monthly', 'yearly'] as const).filter((i) =>
    (['wallets20', 'wallets100'] as const).every((s) => agenticsPriceFor(process.env, s, i)));
}

// ── Checkout and Stripe's billing page ────────────────────────────────────────────────────────────

export async function startAgenticsCheckout(
  stripe: Stripe, tenantId: string, origin: string, size: unknown, interval: unknown,
): Promise<BillingResult> {
  const price = agenticsPriceFor(process.env, size, interval);
  if (!price) return { ok: false, error: 'unknown_price' };
  return startCheckout(stripe, {
    tag: AGENTICS_PRODUCT,
    tenantId,
    origin,
    row: await readAgenticsRow(tenantId),
    price,
    // Free is the trial: no promotion codes.
    promotionCodes: false,
    successPath: `${PLAN_PAGES.agentics}?billing=done`,
    cancelPath: `${PLAN_PAGES.agentics}?billing=canceled`,
  });
}

/**
 * Agentics' billing-page setup: move between its prices. A move up (20 to 100 wallets, or monthly
 * to yearly) is charged its prorated share at once; a move down (100 to 20, or yearly to monthly)
 * waits for the end of the period already paid, so no credit is left over.
 */
const portalSpec = (list: string[]): PortalSpec => ({
  key: 'stripe:portal:agentics:v1',
  headline: 'Almstins Agentics: your wallets plan',
  prices: list,
  updates: ['price'],
  scheduleAtPeriodEnd: ['decreasing_item_amount', 'shortening_interval'],
});

export async function openAgenticsPortal(stripe: Stripe, tenantId: string, origin: string): Promise<BillingResult> {
  const list = [...prices().keys()].sort();
  return openPortal(stripe, portalSpec(list), await readAgenticsRow(tenantId), `${origin}${PLAN_PAGES.agentics}`);
}

// ── Webhook ───────────────────────────────────────────────────────────────────────────────────────

/** Whether a webhook event is Agentics'. Decided from the event alone, with no database read. */
export function isAgenticsEvent(event: Stripe.Event): boolean {
  if (event.type === 'checkout.session.completed') {
    const s = event.data.object as Stripe.Checkout.Session;
    return s.mode === 'subscription' && s.metadata?.product === AGENTICS_PRODUCT;
  }
  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Stripe.Subscription;
    return isAgenticsBilling(firstPriceId(sub), [sub.metadata], prices());
  }
  return false;
}

/** The size the subscription's price sells. A tag routes an event here; only an Agentics price changes a row. */
function sizeOf(eventType: string, sub: Stripe.Subscription): 'wallets20' | 'wallets100' | null {
  const p = prices().get(firstPriceId(sub) ?? '');
  if (p) return p.size;
  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
  const who = sub.metadata?.tenant_id ? `tenant ${sub.metadata.tenant_id}` : `customer ${customer ?? 'none'}`;
  console.warn(`[webhook] ${eventType}: not an Agentics price, ignored (${who}, ${sub.id}, price ${firstPriceId(sub) || 'none'})`);
  return null;
}

/** Handles an Agentics event (isAgenticsEvent must be true). Throws on a failure Stripe should retry. */
export async function handleAgenticsEvent(stripe: Stripe, event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed':
      return onCheckout(stripe, event.data.object as Stripe.Checkout.Session);
    case 'customer.subscription.updated':
      return onUpdated(event.data.object as Stripe.Subscription);
    case 'customer.subscription.deleted':
      return onDeleted(event.data.object as Stripe.Subscription);
    default:
      return;
  }
}

async function onCheckout(stripe: Stripe, session: Stripe.Checkout.Session): Promise<void> {
  const tenantId = session.metadata?.tenant_id;
  const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id;
  if (!tenantId || !subscriptionId) return;

  // The account was deleted while Stripe's page was open: cancel, store nothing, tell the owner.
  if (!(await tenantExists(tenantId))) {
    await cancelSubscriptionNow(stripe, subscriptionId, 'Agentics checkout completed after the account was deleted.');
    console.warn(`[webhook] agentics checkout for deleted tenant ${tenantId}: subscription canceled, nothing stored`);
    void ownerMail('Almstins Agentics: checkout paid after its account was deleted', [
      'An Agentics checkout completed for an account that had already been deleted.',
      'The subscription was canceled at once and nothing was stored. Refund the first payment in Stripe if it is due.',
      '', `Subscription: ${subscriptionId}`, `Tenant ID: ${tenantId}`,
    ]);
    return;
  }

  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] });
  if (!isAgenticsBilling(firstPriceId(sub), [sub.metadata, session.metadata], prices())) return;
  const size = sizeOf('checkout.session.completed', sub);
  if (!size) return;
  if (sub.metadata?.tenant_id && sub.metadata.tenant_id !== tenantId) {
    console.warn(`[webhook] agentics checkout ${subscriptionId}: tenant does not match, ignored`);
    return;
  }

  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
  const at = now();
  await ensureAgenticsSubscriptions();
  await db.execute({
    sql: `INSERT INTO agentics_subscriptions
            (tenant_id, plan, status, stripe_customer_id, stripe_subscription_id, stripe_price_id,
             current_period_end, cancel_at_period_end, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (tenant_id) DO UPDATE SET
            plan = excluded.plan, status = excluded.status,
            stripe_customer_id = excluded.stripe_customer_id,
            stripe_subscription_id = excluded.stripe_subscription_id,
            stripe_price_id = excluded.stripe_price_id,
            current_period_end = excluded.current_period_end,
            cancel_at_period_end = excluded.cancel_at_period_end,
            updated_at = excluded.updated_at`,
    args: [tenantId, size, sub.status, customer, sub.id, firstPriceId(sub) ?? null, periodEndIso(sub), sub.cancel_at_period_end ? 1 : 0, at, at],
  });
  console.log(`[webhook] agentics checkout: tenant ${tenantId} on ${size}`);

  const email = session.customer_details?.email ?? session.customer_email ?? '';
  const interval = prices().get(firstPriceId(sub) ?? '')?.interval ?? 'monthly';
  void ownerMail(`New Almstins Agentics subscriber: ${AGENTICS_PAID_SIZES[size].wallets} wallets, ${interval}`, [
    'New Agentics subscriber.', '',
    `Plan: ${AGENTICS_PAID_SIZES[size].wallets} wallets, billed ${interval}`,
    `Amount: ${formatUsd((session.amount_total ?? 0) / 100)}`,
    `Customer: ${email}`, `Tenant ID: ${tenantId}`, '',
    'View in Stripe: https://dashboard.stripe.com/customers',
  ]);
}

async function onUpdated(sub: Stripe.Subscription): Promise<void> {
  const size = sizeOf('customer.subscription.updated', sub);
  if (!size) return;
  const tenantId = sub.metadata?.tenant_id;
  await ensureAgenticsSubscriptions();
  // Only the row that names this subscription: a late event for an older subscription changes nothing.
  await db.execute({
    sql: `UPDATE agentics_subscriptions SET plan = ?, status = ?, stripe_price_id = ?, current_period_end = ?, cancel_at_period_end = ?, updated_at = ?
           WHERE stripe_subscription_id = ?${tenantId ? ' AND tenant_id = ?' : ''}`,
    args: [size, sub.status, firstPriceId(sub) ?? null, periodEndIso(sub), sub.cancel_at_period_end ? 1 : 0, now(), sub.id, ...(tenantId ? [tenantId] : [])],
  });
  console.log(`[webhook] agentics subscription.updated: ${sub.id} ${sub.status}, ${size}`);
}

async function onDeleted(sub: Stripe.Subscription): Promise<void> {
  if (!sizeOf('customer.subscription.deleted', sub)) return;
  const tenantId = sub.metadata?.tenant_id;
  await ensureAgenticsSubscriptions();
  // Back to Free. Nothing is removed: wallets over the Free limit stay, and new ones are refused.
  await db.execute({
    sql: `UPDATE agentics_subscriptions SET plan = 'free', status = 'canceled', stripe_subscription_id = NULL,
                 stripe_price_id = NULL, current_period_end = NULL, cancel_at_period_end = 0, updated_at = ?
           WHERE stripe_subscription_id = ?${tenantId ? ' AND tenant_id = ?' : ''}`,
    args: [now(), sub.id, ...(tenantId ? [tenantId] : [])],
  });
  console.log(`[webhook] agentics subscription.deleted: ${sub.id}, account back to Free`);
}
