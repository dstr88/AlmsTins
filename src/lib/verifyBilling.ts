/**
 * Online billing for the Verify paid plans (Business, Pro): the pure rules. Plan file
 * ~/Obsidian/Almstins/Planning/claudeVerifyBilling-plan.html (Dec 10, 2026), PR 2.
 *
 * Four Stripe prices, one per plan and billing interval, each set in its own environment setting.
 * A subscription holds one of them; moving between them (Business to Pro, monthly to yearly) is
 * done on Stripe's billing page, on the same subscription. The founding price is a Stripe coupon,
 * applied at checkout while STRIPE_COUPON_VERIFY_FOUNDING is set; Stripe shows the full price with
 * the discount under it on every invoice. Behind a switch: only the accounts named in
 * VERIFY_BILLING_TESTERS can buy until it is opened.
 *
 * What a plan holds is in ./verifyPlans.ts; what happens when one ends is in ./verifyPlanEnd.ts.
 * Server side: src/lib/billing/server/verify.ts.
 */
import type { VerifyPaidPlanId } from './verifyPlans';

/** The `product` metadata value checkout puts on every Verify session and subscription. */
export const VERIFY_PRODUCT = 'verify';

/** Open to every account since Dec 13, 2026; before it, only the accounts in VERIFY_BILLING_TESTERS could buy. */
export const VERIFY_BILLING_OPEN = true;

export type BillingInterval = 'monthly' | 'yearly';

/** Which environment setting holds the Stripe price for each plan and interval. */
export const VERIFY_PRICE_ENV: Record<VerifyPaidPlanId, Record<BillingInterval, string>> = {
  business: { monthly: 'STRIPE_PRICE_VERIFY_BUSINESS', yearly: 'STRIPE_PRICE_VERIFY_BUSINESS_YEARLY' },
  pro: { monthly: 'STRIPE_PRICE_VERIFY_PRO', yearly: 'STRIPE_PRICE_VERIFY_PRO_YEARLY' },
};

/** The environment setting that holds the founding coupon's id. Unset: no discount. */
export const VERIFY_COUPON_ENV = 'STRIPE_COUPON_VERIFY_FOUNDING';

export interface VerifyPrice {
  plan: VerifyPaidPlanId;
  interval: BillingInterval;
}

type Env = Record<string, string | undefined>;

/** Each set price and what it sells. An unset or empty setting sells nothing. */
export function verifyPriceMap(env: Env): Map<string, VerifyPrice> {
  const map = new Map<string, VerifyPrice>();
  for (const [plan, byInterval] of Object.entries(VERIFY_PRICE_ENV) as Array<[VerifyPaidPlanId, Record<BillingInterval, string>]>) {
    for (const [interval, name] of Object.entries(byInterval) as Array<[BillingInterval, string]>) {
      const price = env[name]?.trim();
      if (price) map.set(price, { plan, interval });
    }
  }
  return map;
}

/** The Stripe price for a plan and interval, or undefined when it is not set. */
export function verifyPriceFor(env: Env, plan: unknown, interval: unknown): string | undefined {
  if (plan !== 'business' && plan !== 'pro') return undefined;
  if (interval !== 'monthly' && interval !== 'yearly') return undefined;
  return env[VERIFY_PRICE_ENV[plan][interval]]?.trim() || undefined;
}

/** The founding coupon to apply at checkout, or undefined when none is set. */
export function verifyCouponFor(env: Env): string | undefined {
  return env[VERIFY_COUPON_ENV]?.trim() || undefined;
}

type Metadata = Record<string, unknown> | null | undefined;

/**
 * Whether a Stripe subscription (or checkout session) is Verify's. A tag decides: "verify" is, any
 * other tag is not. With no tag anywhere, the first price decides.
 */
export function isVerifyBilling(priceId: unknown, metadata: Metadata[], prices: Map<string, VerifyPrice>): boolean {
  const tags = metadata.map((m) => m?.product).filter((t) => t !== undefined && t !== null);
  if (tags.length) return tags.every((t) => t === VERIFY_PRODUCT);
  return typeof priceId === 'string' && prices.has(priceId);
}
