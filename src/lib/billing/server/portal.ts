/**
 * Stripe's billing page, with a setup of each product's own. Without one Stripe shows its
 * default page, where a customer who pays for two products sees both and the changes allowed
 * are whatever the Stripe dashboard says. Each setup lists only the product's own prices.
 */
import type Stripe from 'stripe';
import { getCache, setCache } from '@/lib/tursoCache';
import { str, type BillingResult, type BillingRow } from '../products';

export interface PortalSpec {
  /** Cache key prefix, versioned: a new version makes Stripe build a new setup once. */
  key: string;
  headline: string;
  /** The prices a subscriber may move between (or change the quantity of). */
  prices: string[];
  updates: Array<'price' | 'quantity'>;
  /** Changes that wait for the end of the paid period instead of being charged now. */
  scheduleAtPeriodEnd: Array<'decreasing_item_amount' | 'shortening_interval'>;
}

const PORTAL_TTL_SECONDS = 365 * 24 * 60 * 60;

/** The cache key for a setup: the prefix and the price list, so a new price makes a new setup. */
export const portalKey = (spec: Pick<PortalSpec, 'key' | 'prices'>) => `${spec.key}:${spec.prices.join(',')}`;

/**
 * The product's setup: change what the spec allows (an increase charged its prorated share at
 * once, the listed decreases at period end, so no credit is left over), update the card, read
 * invoices, cancel at the end of the period. Created once per price list, remembered in the cache.
 */
async function portalConfiguration(stripe: Stripe, spec: PortalSpec): Promise<string> {
  const key = portalKey(spec);
  const cached = await getCache<{ id?: unknown }>(key);
  if (cached && typeof cached.id === 'string' && cached.id) return cached.id;

  // Stripe wants the prices grouped under their products.
  const byProduct = new Map<string, string[]>();
  for (const price of spec.prices) {
    const p = await stripe.prices.retrieve(price);
    const product = typeof p.product === 'string' ? p.product : p.product.id;
    byProduct.set(product, [...(byProduct.get(product) ?? []), price]);
  }

  const cfg = await stripe.billingPortal.configurations.create({
    business_profile: {
      headline: spec.headline,
      privacy_policy_url: 'https://almstins.com/privacy',
      terms_of_service_url: 'https://almstins.com/terms',
    },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
      subscription_update: {
        enabled: true,
        default_allowed_updates: spec.updates,
        products: [...byProduct].map(([product, prices]) => ({ product, prices })),
        proration_behavior: 'always_invoice',
        schedule_at_period_end: { conditions: spec.scheduleAtPeriodEnd.map((type) => ({ type })) },
      },
    },
  });
  await setCache(key, { id: cfg.id }, PORTAL_TTL_SECONDS);
  return cfg.id;
}

/** Opens Stripe's billing page for the subscription the product's row names. */
export async function openPortal(stripe: Stripe, spec: PortalSpec, row: BillingRow | null, returnUrl: string): Promise<BillingResult> {
  if (spec.prices.length === 0) return { ok: false, error: 'price_unset' };
  const customer = str(row?.stripe_customer_id);
  if (!customer || !str(row?.stripe_subscription_id)) return { ok: false, error: 'no_subscription' };
  const configuration = await portalConfiguration(stripe, spec);
  const session = await stripe.billingPortal.sessions.create({ customer, configuration, return_url: returnUrl });
  return { ok: true, url: session.url };
}
