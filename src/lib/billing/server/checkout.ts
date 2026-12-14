/**
 * Stripe checkout for any product. The product says what is sold (one price, with or without a
 * buyer-chosen quantity), whether the promotion code box shows, and where the buyer lands after.
 * The core adds what every product shares: one subscription per product per account, one Stripe
 * customer per account, Managed Payments, and the product tag the webhook routes by.
 */
import type Stripe from 'stripe';
import { hasOpenSubscription, type BillingResult, type BillingRow, type BillingTag } from '../products';
import { existingCustomer, ownerEmail } from './customer';

export interface CheckoutSpec {
  tag: BillingTag;
  tenantId: string;
  origin: string;
  /** The product's own row for this account, already read. */
  row: BillingRow | null;
  price: string;
  /** When set, the buyer picks the quantity on Stripe's page within these bounds. */
  adjustableQuantity?: { minimum: number; maximum: number };
  /** Show Stripe's "Add promotion code" box. Codes themselves are made in the Stripe dashboard. */
  promotionCodes: boolean;
  /** A coupon applied to the subscription at checkout (Verify's founding price). Stripe takes a
   *  coupon or the promotion code box, never both, so a coupon hides the box. A coupon Stripe
   *  refuses is dropped and checkout goes on at full price. */
  coupon?: string;
  successPath: string;
  cancelPath: string;
}

/**
 * The stored customer, if Stripe still has it. A customer deleted in the Stripe dashboard stays
 * named in the account's rows, and a checkout for it is refused ("No such customer"): it is
 * treated as none, so checkout fills in the owner's email and Stripe makes a new one. Any other
 * error is thrown, so the route answers stripe_error as before.
 */
async function liveCustomer(stripe: Stripe, id: string | null): Promise<string | null> {
  if (!id) return null;
  try {
    const c = await stripe.customers.retrieve(id);
    return (c as { deleted?: boolean }).deleted ? null : id;
  } catch (err) {
    if ((err as { code?: unknown })?.code === 'resource_missing') return null;
    throw err;
  }
}

/** Whether Stripe refused the request because of its coupon, not for any other reason. */
export function isCouponRefusal(err: unknown): boolean {
  const e = err as { type?: unknown; rawType?: unknown; param?: unknown; message?: unknown } | null;
  if (!e) return false;
  const invalid = e.type === 'StripeInvalidRequestError' || e.rawType === 'invalid_request_error';
  if (!invalid) return false;
  if (typeof e.param === 'string' && e.param.startsWith('discounts')) return true;
  return typeof e.message === 'string' && /coupon/i.test(e.message);
}

export async function startCheckout(stripe: Stripe, spec: CheckoutSpec): Promise<BillingResult> {
  // One subscription per product per account: a change goes through Stripe's billing page.
  if (hasOpenSubscription(spec.row)) return { ok: false, error: 'already_subscribed' };

  const customer = await liveCustomer(stripe, await existingCustomer(spec.tenantId, spec.tag, spec.row));
  const email = customer ? undefined : await ownerEmail(spec.tenantId);

  // Managed Payments is off unless each session turns it on. Stripe is then the merchant of
  // record and handles sales tax, VAT and GST, and it picks the payment methods itself: a session
  // that also sends payment_method_types is rejected outright. The installed Stripe types
  // predate this field, so it is passed through a variable.
  const managedPayments = { managed_payments: { enabled: true } };
  // The product tag tells the webhook whose subscription this is.
  const metadata = { tenant_id: spec.tenantId, product: spec.tag };
  const params = (coupon: string | undefined) => ({
    ...managedPayments,
    mode: 'subscription',
    ...(coupon ? { discounts: [{ coupon }] } : spec.promotionCodes ? { allow_promotion_codes: true } : {}),
    customer: customer ?? undefined,
    customer_email: customer ? undefined : email,
    line_items: [{
      price: spec.price,
      quantity: 1,
      ...(spec.adjustableQuantity ? { adjustable_quantity: { enabled: true, ...spec.adjustableQuantity } } : {}),
    }],
    success_url: `${spec.origin}${spec.successPath}`,
    cancel_url: `${spec.origin}${spec.cancelPath}`,
    metadata,
    subscription_data: { metadata },
  } as Stripe.Checkout.SessionCreateParams);
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.create(params(spec.coupon));
  } catch (err) {
    // A coupon Stripe refuses (its last day has passed, it was used up or deleted) must not stop
    // the sale: the buyer goes on at full price, and the log says so.
    if (!spec.coupon || !isCouponRefusal(err)) throw err;
    console.warn(`[checkout] coupon ${spec.coupon} refused by Stripe; going on at full price:`, (err as Error).message);
    session = await stripe.checkout.sessions.create(params(undefined));
  }
  if (!session.url) throw new Error('Stripe returned no checkout address');
  return { ok: true, url: session.url };
}
