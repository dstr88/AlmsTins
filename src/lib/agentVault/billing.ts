/**
 * Online billing for the Agentics paid sizes: the pure rules. Plan file
 * ~/Obsidian/Almstins/Planning/claudeAgenticsStripe-plan.html (Dec 9, 2026).
 *
 * Four Stripe prices, one per size and billing interval, each set in its own environment setting.
 * A subscription holds one of them; moving between them (20 to 100 wallets, monthly to yearly) is
 * done on Stripe's billing page, on the same subscription. No promotion codes: Free is the trial.
 * Behind a switch: only the accounts named in AGENTICS_BILLING_TESTERS can buy until it is opened.
 *
 * Server side: src/lib/billing/server/agentics.ts.
 */
import type { AgenticsPaidSizeId } from './plans';

/** The `product` metadata value checkout puts on every Agentics session and subscription. */
export const AGENTICS_PRODUCT = 'agentics';

/** Open to every account since Dec 13, 2026; before it, only the accounts in AGENTICS_BILLING_TESTERS could buy. */
export const AGENTICS_BILLING_OPEN = true;

export type BillingInterval = 'monthly' | 'yearly';

/** Which environment setting holds the Stripe price for each size and interval. */
export const AGENTICS_PRICE_ENV: Record<AgenticsPaidSizeId, Record<BillingInterval, string>> = {
  wallets20: { monthly: 'STRIPE_PRICE_AGENTICS_20', yearly: 'STRIPE_PRICE_AGENTICS_20_YEARLY' },
  wallets100: { monthly: 'STRIPE_PRICE_AGENTICS_100', yearly: 'STRIPE_PRICE_AGENTICS_100_YEARLY' },
};

export interface AgenticsPrice {
  size: AgenticsPaidSizeId;
  interval: BillingInterval;
}

type Env = Record<string, string | undefined>;

/** Each set price and what it sells. An unset or empty setting sells nothing. */
export function agenticsPriceMap(env: Env): Map<string, AgenticsPrice> {
  const map = new Map<string, AgenticsPrice>();
  for (const [size, byInterval] of Object.entries(AGENTICS_PRICE_ENV) as Array<[AgenticsPaidSizeId, Record<BillingInterval, string>]>) {
    for (const [interval, name] of Object.entries(byInterval) as Array<[BillingInterval, string]>) {
      const price = env[name]?.trim();
      if (price) map.set(price, { size, interval });
    }
  }
  return map;
}

/** The Stripe price for a size and interval, or undefined when it is not set. */
export function agenticsPriceFor(env: Env, size: unknown, interval: unknown): string | undefined {
  if (size !== 'wallets20' && size !== 'wallets100') return undefined;
  if (interval !== 'monthly' && interval !== 'yearly') return undefined;
  return env[AGENTICS_PRICE_ENV[size][interval]]?.trim() || undefined;
}

type Metadata = Record<string, unknown> | null | undefined;

/**
 * Whether a Stripe subscription (or checkout session) is Agentics'. A tag decides: "agentics" is,
 * any other tag is not. With no tag anywhere, the first price decides.
 */
export function isAgenticsBilling(priceId: unknown, metadata: Metadata[], prices: Map<string, AgenticsPrice>): boolean {
  const tags = metadata.map((m) => m?.product).filter((t) => t !== undefined && t !== null);
  if (tags.length) return tags.every((t) => t === AGENTICS_PRODUCT);
  return typeof priceId === 'string' && prices.has(priceId);
}
