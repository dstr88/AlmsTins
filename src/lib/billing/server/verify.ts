/**
 * Billing for the Verify paid plans (Business or Pro, monthly or yearly), on the shared core.
 * The Verify dashboard posts the plan and interval; the server picks the price, so the browser
 * never names one. Once the account has a subscription, a change of plan or interval goes through
 * Stripe's billing page, on the same subscription. Plan file claudeVerifyBilling-plan.html, PR 2.
 *
 * The plan row is verify_subscriptions (src/lib/verifyEntitlements.ts); the registry's caps read
 * it. The webhook hands Verify events here (./webhookRoutes.ts); this writes only that table, then
 * asks src/lib/verifyPlanEnd.ts what the change means: a plan that ended or shrank starts the
 * 14-day notice, a plan that holds everything again restores every paused destination.
 *
 * A Stripe row keeps paid_through empty: Stripe's status says whether the plan is live, and a
 * plan Stripe has ended arrives as a deleted subscription. paid_through is for plans set by hand.
 */
import type Stripe from 'stripe';
import { db } from '@/lib/db';
import { formatUsd } from '@/lib/format';
import { isOwner } from '@/lib/owner';
import { cancelSubscriptionNow } from '@/lib/accountDeleteBilling';
import {
  VERIFY_BILLING_OPEN, VERIFY_PRODUCT, checkoutUsesCoupon, isVerifyBilling, verifyCouponFor, verifyPriceFor, verifyPriceMap,
  type BillingInterval,
} from '@/lib/verifyBilling';
import { VERIFY_PLANS, type VerifyPaidPlanId } from '@/lib/verifyPlans';
import { ensureVerifySubscriptionsTable } from '@/lib/verifyEntitlements';
import { reconcileVerifyPlan, sendDueVerifyPlanNotice } from '@/lib/verifyPlanEnd';
import { billingAvailable, hasOpenSubscription, parseTesters, type BillingResult, type BillingRow } from '../products';
import { startCheckout } from './checkout';
import { foundingCoupon } from './foundingCoupon';
import { PLAN_PAGES } from '../planPages';
import { openPortal, type PortalSpec } from './portal';
import { firstPriceId, ownerMail, tenantExists } from './stripeFacts';

const prices = () => verifyPriceMap(process.env);

const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

async function readVerifyRow(tenantId: string): Promise<BillingRow | null> {
  await ensureVerifySubscriptionsTable();
  const r = await db.execute({
    sql: `SELECT status, stripe_customer_id, stripe_subscription_id FROM verify_subscriptions WHERE tenant_id = ? LIMIT 1`,
    args: [tenantId],
  });
  return (r.rows[0] as BillingRow | undefined) ?? null;
}

/** Whether this account may buy or manage a paid plan online: at least one price set, and the switch. */
export function verifyBillingAvailableFor(tenantId: string, isDemo: boolean): boolean {
  if (prices().size === 0) return false;
  return billingAvailable({
    tenantId,
    isOwner: isOwner(tenantId),
    isDemo,
    open: VERIFY_BILLING_OPEN,
    testers: parseTesters(process.env.VERIFY_BILLING_TESTERS),
  });
}

/** What the dashboard offers: checkout, Stripe's billing page, or nothing (write to us). */
export type VerifyBillingAction = 'buy' | 'manage' | null;

export async function verifyBillingAction(tenantId: string, isDemo: boolean): Promise<VerifyBillingAction> {
  if (!verifyBillingAvailableFor(tenantId, isDemo)) return null;
  return hasOpenSubscription(await readVerifyRow(tenantId)) ? 'manage' : 'buy';
}

/** Which intervals have a price set for both plans, so the dashboard offers only what can be bought. */
export function verifyIntervalsOnSale(): BillingInterval[] {
  return (['monthly', 'yearly'] as const).filter((i) =>
    (['business', 'pro'] as const).every((p) => verifyPriceFor(process.env, p, i)));
}

// ── Checkout and Stripe's billing page ────────────────────────────────────────────────────────────

export async function startVerifyCheckout(
  stripe: Stripe, tenantId: string, origin: string, plan: unknown, interval: unknown,
): Promise<BillingResult> {
  const price = verifyPriceFor(process.env, plan, interval);
  if (!price) return { ok: false, error: 'unknown_price' };
  // The founding coupon goes in unless Stripe has said it is ended (./foundingCoupon.ts). When
  // Stripe could not be asked it still goes in, and a refusal falls back to full price (./checkout.ts).
  const founding = await foundingCoupon(stripe);
  return startCheckout(stripe, {
    tag: VERIFY_PRODUCT,
    tenantId,
    origin,
    row: await readVerifyRow(tenantId),
    price,
    // Free is the trial; the founding price, while it runs, is a coupon applied here.
    promotionCodes: false,
    coupon: founding && checkoutUsesCoupon(founding) ? verifyCouponFor(process.env) : undefined,
    successPath: `${PLAN_PAGES.verify}?billing=done`,
    cancelPath: `${PLAN_PAGES.verify}?billing=canceled`,
  });
}

/**
 * Verify's billing-page setup: move between its prices. A move up (Business to Pro, or monthly to
 * yearly) is charged its prorated share at once; a move down waits for the end of the period
 * already paid, so no credit is left over.
 */
const portalSpec = (list: string[]): PortalSpec => ({
  key: 'stripe:portal:verify:v1',
  headline: 'Almstins Verify: your plan',
  prices: list,
  updates: ['price'],
  scheduleAtPeriodEnd: ['decreasing_item_amount', 'shortening_interval'],
});

export async function openVerifyPortal(stripe: Stripe, tenantId: string, origin: string): Promise<BillingResult> {
  const list = [...prices().keys()].sort();
  return openPortal(stripe, portalSpec(list), await readVerifyRow(tenantId), `${origin}${PLAN_PAGES.verify}`);
}

// ── Webhook ───────────────────────────────────────────────────────────────────────────────────────

/** Whether a webhook event is Verify's. Decided from the event alone, with no database read. */
export function isVerifyEvent(event: Stripe.Event): boolean {
  if (event.type === 'checkout.session.completed') {
    const s = event.data.object as Stripe.Checkout.Session;
    return s.mode === 'subscription' && s.metadata?.product === VERIFY_PRODUCT;
  }
  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Stripe.Subscription;
    return isVerifyBilling(firstPriceId(sub), [sub.metadata], prices());
  }
  return false;
}

/** The plan the subscription's price sells. A tag routes an event here; only a Verify price changes a row. */
function planOf(eventType: string, sub: Stripe.Subscription): VerifyPaidPlanId | null {
  const p = prices().get(firstPriceId(sub) ?? '');
  if (p) return p.plan;
  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
  const who = sub.metadata?.tenant_id ? `tenant ${sub.metadata.tenant_id}` : `customer ${customer ?? 'none'}`;
  console.warn(`[webhook] ${eventType}: not a Verify price, ignored (${who}, ${sub.id}, price ${firstPriceId(sub) || 'none'})`);
  return null;
}

/**
 * After a row changes: what it means for the account's destinations. A plan that just ended or
 * shrank sends the first notice email at once, as the /admin switch does. A failure here is logged
 * and not retried by Stripe: the row is written, and the Verify cron reconciles every six hours.
 */
async function afterChange(tenantId: string | null | undefined): Promise<void> {
  if (!tenantId) return;
  try {
    const outcome = await reconcileVerifyPlan(tenantId);
    if (outcome === 'notice_started') await sendDueVerifyPlanNotice(tenantId);
  } catch (err) {
    console.error(`[webhook] verify plan reconcile failed for tenant ${tenantId}:`, err instanceof Error ? err.message : err);
  }
}

/** The account a subscription's row belongs to, when the subscription's metadata does not say. */
async function tenantOfSubscription(subscriptionId: string): Promise<string | null> {
  const r = await db.execute({
    sql: `SELECT tenant_id FROM verify_subscriptions WHERE stripe_subscription_id = ? LIMIT 1`,
    args: [subscriptionId],
  });
  const id = (r.rows[0] as Record<string, unknown> | undefined)?.tenant_id;
  return typeof id === 'string' && id ? id : null;
}

/** Handles a Verify event (isVerifyEvent must be true). Throws on a failure Stripe should retry. */
export async function handleVerifyEvent(stripe: Stripe, event: Stripe.Event): Promise<void> {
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
    await cancelSubscriptionNow(stripe, subscriptionId, 'Verify checkout completed after the account was deleted.');
    console.warn(`[webhook] verify checkout for deleted tenant ${tenantId}: subscription canceled, nothing stored`);
    void ownerMail('Almstins Verify: checkout paid after its account was deleted', [
      'A Verify checkout completed for an account that had already been deleted.',
      'The subscription was canceled at once and nothing was stored. Refund the first payment in Stripe if it is due.',
      '', `Subscription: ${subscriptionId}`, `Tenant ID: ${tenantId}`,
    ]);
    return;
  }

  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] });
  if (!isVerifyBilling(firstPriceId(sub), [sub.metadata, session.metadata], prices())) return;
  const plan = planOf('checkout.session.completed', sub);
  if (!plan) return;
  if (sub.metadata?.tenant_id && sub.metadata.tenant_id !== tenantId) {
    console.warn(`[webhook] verify checkout ${subscriptionId}: tenant does not match, ignored`);
    return;
  }

  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
  const at = now();
  await ensureVerifySubscriptionsTable();
  // A plan set by hand before is replaced: its paid_through and note go, the subscription decides.
  await db.execute({
    sql: `INSERT INTO verify_subscriptions
            (tenant_id, plan, status, paid_through, stripe_customer_id, stripe_subscription_id, note, set_by, created_at, updated_at)
          VALUES (?, ?, ?, NULL, ?, ?, NULL, ?, ?, ?)
          ON CONFLICT (tenant_id) DO UPDATE SET
            plan = excluded.plan, status = excluded.status, paid_through = NULL,
            stripe_customer_id = excluded.stripe_customer_id,
            stripe_subscription_id = excluded.stripe_subscription_id,
            note = NULL, set_by = excluded.set_by, updated_at = excluded.updated_at`,
    args: [tenantId, plan, sub.status, customer, sub.id, 'stripe', at, at],
  });
  console.log(`[webhook] verify checkout: tenant ${tenantId} on ${plan}`);
  await afterChange(tenantId);

  const email = session.customer_details?.email ?? session.customer_email ?? '';
  const interval = prices().get(firstPriceId(sub) ?? '')?.interval ?? 'monthly';
  void ownerMail(`New Almstins Verify subscriber: ${VERIFY_PLANS[plan].name}, ${interval}`, [
    'New Verify subscriber.', '',
    `Plan: ${VERIFY_PLANS[plan].name}, billed ${interval}`,
    `Amount: ${formatUsd((session.amount_total ?? 0) / 100)}`,
    `Customer: ${email}`, `Tenant ID: ${tenantId}`, '',
    'View in Stripe: https://dashboard.stripe.com/customers',
  ]);
}

async function onUpdated(sub: Stripe.Subscription): Promise<void> {
  const plan = planOf('customer.subscription.updated', sub);
  if (!plan) return;
  const tenantId = sub.metadata?.tenant_id;
  await ensureVerifySubscriptionsTable();
  // Only the row that names this subscription: a late event for an older subscription changes nothing.
  await db.execute({
    sql: `UPDATE verify_subscriptions SET plan = ?, status = ?, updated_at = ?
           WHERE stripe_subscription_id = ?${tenantId ? ' AND tenant_id = ?' : ''}`,
    args: [plan, sub.status, now(), sub.id, ...(tenantId ? [tenantId] : [])],
  });
  console.log(`[webhook] verify subscription.updated: ${sub.id} ${sub.status}, ${plan}`);
  await afterChange(tenantId || (await tenantOfSubscription(sub.id)));
}

async function onDeleted(sub: Stripe.Subscription): Promise<void> {
  if (!planOf('customer.subscription.deleted', sub)) return;
  await ensureVerifySubscriptionsTable();
  const tenantId = sub.metadata?.tenant_id || (await tenantOfSubscription(sub.id));
  // The plan ended. The row stays, so the plan-end rule acts on it: 14 days' notice, then the
  // destinations over Free's limits pause. Nothing is deleted.
  await db.execute({
    sql: `UPDATE verify_subscriptions SET status = 'canceled', stripe_subscription_id = NULL, updated_at = ?
           WHERE stripe_subscription_id = ?${tenantId ? ' AND tenant_id = ?' : ''}`,
    args: [now(), sub.id, ...(tenantId ? [tenantId] : [])],
  });
  console.log(`[webhook] verify subscription.deleted: ${sub.id}, plan ended`);
  await afterChange(tenantId);
}
