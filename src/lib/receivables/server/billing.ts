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
import nodemailer from 'nodemailer';
import { db } from '@/lib/db';
import { formatUsd } from '@/lib/format';
import { isOwner } from '@/lib/owner';
import { getCache, setCache } from '@/lib/tursoCache';
import { cancelSubscriptionNow } from '@/lib/accountDeleteBilling';
import { receivablesPath } from '../paths';
import { ensureSubscriptionsTable } from './entitlements';
import {
  CHECKOUT_MAX_BLOCKS, RECEIVABLES_BILLING_OPEN, RECEIVABLES_PRODUCT,
  billingAvailable, billingState, blocksFromQuantity, isReceivablesBilling, parseTesters,
  type BillingState,
} from '../billing';

/** The Receivables Standard price (Render setting). Unset: billing is off everywhere. */
export const receivablesPriceId = (): string | undefined => process.env.STRIPE_PRICE_RECEIVABLES_STANDARD?.trim() || undefined;

/** A subscription in one of these states still bills and can be managed; a second checkout is refused. */
const OPEN_STATUSES = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete']);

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

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** What the desk's plan line offers this account: buy, manage, or nothing. */
export async function getBillingState(tenantId: string, isDemo: boolean): Promise<BillingState> {
  if (!billingAvailableFor(tenantId, isDemo)) return { available: false, manage: false };
  return billingState(true, await readRow(tenantId));
}

// ── Checkout ──────────────────────────────────────────────────────────────────────────────────────

export type BillingResult =
  | { ok: true; url: string }
  | { ok: false; error: 'already_subscribed' | 'no_subscription' | 'price_unset' };

export async function startReceivablesCheckout(stripe: Stripe, tenantId: string, origin: string): Promise<BillingResult> {
  const price = receivablesPriceId();
  if (!price) return { ok: false, error: 'price_unset' };

  // One subscription per account: more blocks are a quantity change on Stripe's billing page,
  // never a second subscription.
  const row = await readRow(tenantId);
  if (row && str(row.stripe_subscription_id) && OPEN_STATUSES.has(String(row.status ?? ''))) {
    return { ok: false, error: 'already_subscribed' };
  }

  // One Stripe customer per account: this product's own, else the tracker's, else a new one.
  let customer = str(row?.stripe_customer_id);
  if (!customer) {
    const t = await db.execute({ sql: `SELECT stripe_customer_id FROM subscriptions WHERE tenant_id = ? LIMIT 1`, args: [tenantId] });
    customer = str((t.rows[0] as Record<string, unknown> | undefined)?.stripe_customer_id);
  }
  let email: string | undefined;
  if (!customer) {
    const u = await db.execute({
      sql: `SELECT au.email FROM tenant_memberships tm JOIN auth_users au ON au.id = tm.user_id
             WHERE tm.tenant_id = ? AND tm.role = 'owner' LIMIT 1`,
      args: [tenantId],
    });
    email = str((u.rows[0] as Record<string, unknown> | undefined)?.email) ?? undefined;
  }

  // Managed Payments, as the tracker's checkout: Stripe is the seller of record and handles sales
  // tax; it also picks the payment methods. The installed Stripe types predate the field.
  const managedPayments = { managed_payments: { enabled: true } };
  const metadata = { tenant_id: tenantId, product: RECEIVABLES_PRODUCT };
  const session = await stripe.checkout.sessions.create({
    ...managedPayments,
    mode: 'subscription',
    customer: customer ?? undefined,
    customer_email: customer ? undefined : email,
    line_items: [{
      price,
      quantity: 1,
      adjustable_quantity: { enabled: true, minimum: 1, maximum: CHECKOUT_MAX_BLOCKS },
    }],
    success_url: `${origin}${receivablesPath('desk', '?billing=done')}`,
    cancel_url: `${origin}${receivablesPath('desk', '?billing=cancelled')}`,
    metadata,
    subscription_data: { metadata },
  } as Stripe.Checkout.SessionCreateParams);
  if (!session.url) throw new Error('Stripe returned no checkout address');
  return { ok: true, url: session.url };
}

// ── Stripe's billing page ─────────────────────────────────────────────────────────────────────────

// v2 (Dec 6, 2026): a removed block waits for the end of the paid month. A new key makes Stripe build
// the new setup once; the v1 setup (removal credited at once) is left unused.
const PORTAL_KEY = (price: string) => `stripe:portal:receivables:v2:${price}`;
const PORTAL_TTL_SECONDS = 365 * 24 * 60 * 60;

/**
 * Receivables' own billing-page setup: the buyer may change the quantity of the one Receivables
 * price (an added block charged its prorated share at once; a removed block kept until the end of
 * the paid month, so no credit is ever left over: owner decision, Dec 6, 2026), update the card,
 * read invoices and cancel at the end of the period. Created once per price and remembered in the cache table.
 */
async function portalConfiguration(stripe: Stripe, price: string): Promise<string> {
  const cached = await getCache<{ id?: unknown }>(PORTAL_KEY(price));
  if (cached && typeof cached.id === 'string' && cached.id) return cached.id;
  const p = await stripe.prices.retrieve(price);
  const product = typeof p.product === 'string' ? p.product : p.product.id;
  const cfg = await stripe.billingPortal.configurations.create({
    business_profile: {
      headline: 'Almstins Receivables: your Standard blocks',
      privacy_policy_url: 'https://almstins.com/privacy',
      terms_of_service_url: 'https://almstins.com/terms',
    },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ['quantity'],
        products: [{ product, prices: [price] }],
        proration_behavior: 'always_invoice',
        // A decrease waits for the period's end: the block stays until the month paid for runs out.
        schedule_at_period_end: { conditions: [{ type: 'decreasing_item_amount' }] },
      },
    },
  });
  await setCache(PORTAL_KEY(price), { id: cfg.id }, PORTAL_TTL_SECONDS);
  return cfg.id;
}

export async function openReceivablesPortal(stripe: Stripe, tenantId: string, origin: string): Promise<BillingResult> {
  const price = receivablesPriceId();
  if (!price) return { ok: false, error: 'price_unset' };
  const row = await readRow(tenantId);
  const customer = str(row?.stripe_customer_id);
  if (!customer || !str(row?.stripe_subscription_id)) return { ok: false, error: 'no_subscription' };
  const configuration = await portalConfiguration(stripe, price);
  const session = await stripe.billingPortal.sessions.create({
    customer,
    configuration,
    return_url: `${origin}${receivablesPath('desk')}`,
  });
  return { ok: true, url: session.url };
}

// ── Webhook ───────────────────────────────────────────────────────────────────────────────────────

const firstItem = (s: Stripe.Subscription) => s.items?.data?.[0];
const firstPriceId = (s: Stripe.Subscription) => firstItem(s)?.price?.id;

function periodEndIso(s: Stripe.Subscription): string | null {
  const secs = (firstItem(s) as { current_period_end?: unknown } | undefined)?.current_period_end;
  return typeof secs === 'number' && Number.isFinite(secs) ? new Date(secs * 1000).toISOString() : null;
}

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

async function tenantExists(tenantId: string): Promise<boolean> {
  const r = await db.execute({ sql: `SELECT 1 AS ok FROM tenant_memberships WHERE tenant_id = ? LIMIT 1`, args: [tenantId] });
  return r.rows.length > 0;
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

async function ownerMail(subject: string, lines: string[]): Promise<void> {
  try {
    const server = process.env.EMAIL_SERVER;
    const from = process.env.EMAIL_FROM;
    if (!server || !from) return;
    await nodemailer.createTransport(server).sendMail({
      to: process.env.OWNER_ALERT_EMAIL || 'donnie@almstins.com',
      from,
      subject,
      text: lines.join('\n'),
    });
  } catch (err) {
    console.error('[webhook] receivables owner email failed:', err);
  }
}
