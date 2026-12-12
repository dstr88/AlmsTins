/**
 * The shared billing core: what every paid product sold through the one Stripe account has in
 * common. Pure, so tests and pages can import it with no Stripe client and no database.
 *
 * Each product keeps its own table of subscriptions and its own rules (the tracker's six plan
 * prices, Receivables' blocks); the core only knows which tables exist, which statuses still
 * count as a live subscription, and the answers its checkout and billing page give.
 *
 * Server code: src/lib/billing/server/. The browser's button helper: src/lib/billing/goToStripe.ts.
 */

/** Every product sold through the one Stripe account, with the table that holds its subscriptions. */
export const BILLING_TABLES = [
  { tag: 'almstins', table: 'subscriptions' },
  { tag: 'receivables', table: 'receivables_subscriptions' },
  { tag: 'agentics', table: 'agentics_subscriptions' },
  { tag: 'verify', table: 'verify_subscriptions' },
] as const;

export type BillingTag = (typeof BILLING_TABLES)[number]['tag'];

/** Statuses of a subscription Stripe may still bill: the account must not start a second one. */
export const OPEN_STATUSES: ReadonlySet<string> = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete']);

/** A product's own row, as far as the core reads it. */
export interface BillingRow {
  status?: unknown;
  stripe_customer_id?: unknown;
  stripe_subscription_id?: unknown;
}

export const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/**
 * Whether the row names a subscription Stripe may still bill. A change of plan or of quantity then
 * goes through Stripe's billing page, never a second checkout, which would start a second
 * subscription and bill both.
 */
export function hasOpenSubscription(row: BillingRow | null | undefined): boolean {
  return !!row && !!str(row.stripe_subscription_id) && OPEN_STATUSES.has(String(row.status ?? ''));
}

/** The account ids named in a product's testers setting (comma separated). */
export function parseTesters(raw: string | undefined | null): Set<string> {
  return new Set(String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean));
}

export interface BuyerContext {
  tenantId: string;
  isOwner: boolean;
  isDemo: boolean;
  /** The product's switch: open to every account. */
  open: boolean;
  /** Accounts that may buy while the switch is off. */
  testers: Set<string>;
}

/**
 * Whether this account may buy or manage a product online: the named testers while the product's
 * switch is off, every account once it is on. Never the owner's account (no limit, never buys) or
 * the demo.
 */
export function billingAvailable(c: BuyerContext): boolean {
  if (c.isOwner || c.isDemo) return false;
  return c.open || c.testers.has(c.tenantId);
}

export type BillingError = 'already_subscribed' | 'no_subscription' | 'price_unset' | 'unknown_price';

export type BillingResult = { ok: true; url: string } | { ok: false; error: BillingError };
