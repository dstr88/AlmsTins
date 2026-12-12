/**
 * Online billing for Receivables Standard: checkout, Stripe's billing page, and the webhook's
 * Receivables branch. Rules in src/lib/receivables/billing.ts; plan file
 * ~/Obsidian/Almstins/Planning/claudeReceivablesBilling-plan.html (approved Dec 5, 2026).
 *
 * The row it writes is the account's receivables_subscriptions row, the one
 * getReceivablesEntitlements reads: plan 'standard', the Stripe status, and blocks = the
 * subscription's quantity. A cancel sets the account back to Free and keeps every record; a write
 * over the new limit is refused, nothing else changes (D15). Never the tracker's subscriptions row.
 *
 * Stripe is passed in, never imported here: the client throws on import without a key, and the
 * tests hand in a stub.
 */
import type Stripe from 'stripe';
import { db } from '@/lib/db';
import { formatUsd } from '@/lib/format';
import { isOwner } from '@/lib/owner';
import { cancelSubscriptionNow } from '@/lib/accountDeleteBilling';
import type { BillingResult } from '@/lib/billing/products';
import { startCheckout } from '@/lib/billing/server/checkout';
import { openPortal, type PortalSpec } from '@/lib/billing/server/portal';
import { firstPriceId, ownerMail, periodEndIso, tenantExists } from '@/lib/billing/server/stripeFacts';
import { PLAN_PAGES } from '@/lib/billing/planPages';
import { ensureSubscriptionsTable } from './entitlements';
import {
  CHECKOUT_MAX_BLOCKS, RECEIVABLES_BILLING_OPEN, RECEIVABLES_PRODUCT,
  billingAvailable, billingState, blocksFromQuantity, isReceivablesBilling, parseTesters,
  type BillingState,
} from '../billing';

/** The Receivables Standard price (Render setting). Unset: billing is off everywhere. */
export const receivablesPriceId = (): string | undefined => process.env.STRIPE_PRICE_RECEIVABLES_STANDARD?.trim() || undefined;

/** A subscription in one of these states still bills and can be managed; a second checkout is refused. */
const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

export function billingAvailableFor(tenantId: string, isDemo: boolean): boolean {
  if (!receivablesPriceId()) return false;
  return billingAvailable({
    tenantId,
    isOwner: isOwner(tenantId),
    isDemo,
    open: RECEIVABLES_BILLING_OPEN,
    testers: parseTesters(process.env.RECEIVABLES_BILLING_TESTERS),
  });
}

interface Row {
  plan?: unknown;
  status?: unknown;
  stripe_customer_id?: unknown;
  stripe_subscription_id?: unknown;
}

async function readRow(tenantId: string): Promise<Row | null> {
  await ensureSubscriptionsTable();
  const r = await db.execute({
    sql: `SELECT plan, status, stripe_customer_id, stripe_subscription_id
            FROM receivables_subscriptions WHERE tenant_id = ? LIMIT 1`,
    args: [tenantId],
  });
  return (r.rows[0] as Row | undefined) ?? null;
}

/** What the desk's plan line offers this account: buy, manage, or nothing. */
export async function getBillingState(tenantId: string, isDemo: boolean): Promise<BillingState> {
  if (!billingAvailableFor(tenantId, isDemo)) return { available: false, manage: false };
  return billingState(true, await readRow(tenantId));
}

// ── Checkout ──────────────────────────────────────────────────────────────────────────────────────

export type { BillingResult };

export async function startReceivablesCheckout(stripe: Stripe, tenantId: string, origin: string): Promise<BillingResult> {
  const price = receivablesPriceId();
  if (!price) return { ok: false, error: 'price_unset' };
  // More blocks on an open subscription are a quantity change on Stripe's billing page.
  return startCheckout(stripe, {
    tag: RECEIVABLES_PRODUCT,
    tenantId,
    origin,
    row: await readRow(tenantId),
    price,
    adjustableQuantity: { minimum: 1, maximum: CHECKOUT_MAX_BLOCKS },
    promotionCodes: false,
    successPath: `${PLAN_PAGES.receivables}?billing=done`,
    cancelPath: `${PLAN_PAGES.receivables}?billing=cancelled`,
  });
}

// ── Stripe's billing page ─────────────────────────────────────────────────────────────────────────

/**
 * Receivables' own billing-page setup: the buyer may change the quantity of the one Receivables
 * price. An added block is charged its prorated share at once; a removed block stays until the
 * end of the paid month, so no credit is ever left over (owner decision, Dec 6, 2026).
 * v2 (Dec 6, 2026): the v1 setup (removal credited at once) is left unused.
 */
const portalSpec = (price: string): PortalSpec => ({
  key: 'stripe:portal:receivables:v2',
  headline: 'Almstins Receivables: your Standard blocks',
  prices: [price],
  updates: ['quantity'],
  scheduleAtPeriodEnd: ['decreasing_item_amount'],
});

export async function openReceivablesPortal(stripe: Stripe, tenantId: string, origin: string): Promise<BillingResult> {
  const price = receivablesPriceId();
  if (!price) return { ok: false, error: 'price_unset' };
  return openPortal(stripe, portalSpec(price), await readRow(tenantId), `${origin}${PLAN_PAGES.receivables}`);
}

// ── Webhook ───────────────────────────────────────────────────────────────────────────────────────

const firstItem = (s: Stripe.Subscription) => s.items?.data?.[0];

/**
 * Whether a webhook event is Receivables'. Decided from the event alone, with no database read, so
 * every other product's events go on to their own handlers untouched.
 */
export function isReceivablesEvent(event: Stripe.Event): boolean {
  const price = receivablesPriceId();
  if (event.type === 'checkout.session.completed') {
    const s = event.data.object as Stripe.Checkout.Session;
    return s.mode === 'subscription' && s.metadata?.product === RECEIVABLES_PRODUCT;
  }
  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Stripe.Subscription;
    return isReceivablesBilling(firstPriceId(sub), [sub.metadata], price);
  }
  return false;
}

/** A tag routes an event here; only the Receivables price itself ever changes a row. */
function onReceivablesPrice(sub: Stripe.Subscription): boolean {
  const price = receivablesPriceId();
  if (price && firstPriceId(sub) === price) return true;
  console.warn(`[webhook] receivables ${sub.id}: price ${firstPriceId(sub) ?? 'none'} is not the Receivables price, ignored`);
  return false;
}

/** Handles a Receivables event (isReceivablesEvent must be true). Throws on a failure Stripe should retry. */
export async function handleReceivablesEvent(stripe: Stripe, event: Stripe.Event): Promise<void> {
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
    await cancelSubscriptionNow(stripe, subscriptionId, 'Receivables checkout completed after the account was deleted.');
    console.warn(`[webhook] receivables checkout for deleted tenant ${tenantId}: subscription canceled, nothing stored`);
    void ownerMail('Almstins Receivables: checkout paid after its account was deleted', [
      'A Receivables checkout completed for an account that had already been deleted.',
      'The subscription was canceled at once and nothing was stored. Refund the first payment in Stripe if it is due.',
      '', `Subscription: ${subscriptionId}`, `Tenant ID: ${tenantId}`,
    ]);
    return;
  }

  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] });
  if (!onReceivablesPrice(sub) || !isReceivablesBilling(firstPriceId(sub), [sub.metadata, session.metadata], receivablesPriceId())) {
    return;
  }
  if (sub.metadata?.tenant_id && sub.metadata.tenant_id !== tenantId) {
    console.warn(`[webhook] receivables checkout ${subscriptionId}: tenant does not match, ignored`);
    return;
  }

  const blocks = blocksFromQuantity(firstItem(sub)?.quantity);
  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
  const at = now();
  await ensureSubscriptionsTable();
  await db.execute({
    sql: `INSERT INTO receivables_subscriptions
            (tenant_id, plan, status, blocks, stripe_customer_id, stripe_subscription_id, stripe_price_id,
             current_period_end, free_locked_at, free_locked_reason_json, created_at, updated_at)
          VALUES (?, 'standard', ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)
          ON CONFLICT (tenant_id) DO UPDATE SET
            plan = 'standard', status = excluded.status, blocks = excluded.blocks,
            stripe_customer_id = excluded.stripe_customer_id,
            stripe_subscription_id = excluded.stripe_subscription_id,
            stripe_price_id = excluded.stripe_price_id,
            current_period_end = excluded.current_period_end,
            free_locked_at = NULL, free_locked_reason_json = NULL,
            updated_at = excluded.updated_at`,
    args: [tenantId, sub.status, blocks, customer, sub.id, firstPriceId(sub) ?? null, periodEndIso(sub), at, at],
  });
  console.log(`[webhook] receivables checkout: tenant ${tenantId} on Standard, ${blocks} block(s)`);

  const email = session.customer_details?.email ?? session.customer_email ?? '';
  void ownerMail(`New Almstins Receivables subscriber: ${blocks} block${blocks === 1 ? '' : 's'}`, [
    'New Receivables Standard subscriber.', '',
    `Blocks: ${blocks} (${blocks * 12} open contracts)`,
    `Amount: ${formatUsd((session.amount_total ?? 0) / 100)}`,
    `Customer: ${email}`, `Tenant ID: ${tenantId}`, '',
    'View in Stripe: https://dashboard.stripe.com/customers',
  ]);
}

async function onUpdated(sub: Stripe.Subscription): Promise<void> {
  if (!onReceivablesPrice(sub)) return;
  const tenantId = sub.metadata?.tenant_id;
  const blocks = blocksFromQuantity(firstItem(sub)?.quantity);
  await ensureSubscriptionsTable();
  // Only the row that names this subscription: a late event for an older subscription changes nothing.
  await db.execute({
    sql: `UPDATE receivables_subscriptions SET status = ?, blocks = ?, stripe_price_id = ?, current_period_end = ?, updated_at = ?
           WHERE stripe_subscription_id = ?${tenantId ? ' AND tenant_id = ?' : ''}`,
    args: [sub.status, blocks, firstPriceId(sub) ?? null, periodEndIso(sub), now(), sub.id, ...(tenantId ? [tenantId] : [])],
  });
  console.log(`[webhook] receivables subscription.updated: ${sub.id} ${sub.status}, ${blocks} block(s)`);
}

async function onDeleted(sub: Stripe.Subscription): Promise<void> {
  if (!onReceivablesPrice(sub)) return;
  const tenantId = sub.metadata?.tenant_id;
  await ensureSubscriptionsTable();
  // Back to Free. Every record stays; only new contracts over the Free limit are refused.
  await db.execute({
    sql: `UPDATE receivables_subscriptions SET plan = 'free', status = 'canceled', blocks = NULL,
                 stripe_subscription_id = NULL, stripe_price_id = NULL, current_period_end = NULL, updated_at = ?
           WHERE stripe_subscription_id = ?${tenantId ? ' AND tenant_id = ?' : ''}`,
    args: [now(), sub.id, ...(tenantId ? [tenantId] : [])],
  });
  console.log(`[webhook] receivables subscription.deleted: ${sub.id}, account back to Free`);
}
