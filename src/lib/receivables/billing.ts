/**
 * Online billing for Receivables Standard: the pure rules (plan file
 * ~/Obsidian/Almstins/Planning/claudeReceivablesBilling-plan.html, approved Dec 5, 2026).
 *
 * One Stripe price, $95 a month, bought with a quantity: the quantity is the number of blocks, each
 * block twelve open contracts (src/lib/receivables/server/entitlements.ts). Blocks are added and
 * removed on Stripe's billing page, an added block charged its prorated share at once. No promotion
 * codes: the Free plan is how anyone tries it.
 *
 * The Stripe account sells every Almstins product and has one webhook. A subscription is
 * Receivables' when its product tag says so, or, with no tag, when its first price is the
 * Receivables price. The tracker's own rules (src/lib/billingProducts.ts) already leave anything
 * tagged for another product alone, so neither side can touch the other's rows.
 *
 * Import-free apart from types, so the tests need no Stripe and no database.
 */

/** The `product` metadata value the Receivables checkout puts on its session and subscription. */
export const RECEIVABLES_PRODUCT = 'receivables';

/**
 * The switch. false: only the accounts named in RECEIVABLES_BILLING_TESTERS (comma-separated tenant
 * ids, a Render setting) see the button and may buy. true: every signed-in account may. The owner's
 * account has no limit and never buys. Opened Dec 6, 2026 (owner decision): every account may buy.
 */
export const RECEIVABLES_BILLING_OPEN = true;

/** The most blocks Stripe's quantity box at checkout allows. More can be set on the billing page. */
export const CHECKOUT_MAX_BLOCKS = 99;

type Metadata = Record<string, unknown> | null | undefined;

/** The tenant ids named in a comma-separated setting. */
export function parseTesters(raw: string | undefined | null): Set<string> {
  return new Set(String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean));
}

export interface BuyerContext {
  tenantId: string;
  isOwner: boolean;
  isDemo: boolean;
  open: boolean;
  testers: Set<string>;
}

/** Whether this account may buy or manage Standard blocks online. */
export function billingAvailable(c: BuyerContext): boolean {
  if (c.isOwner || c.isDemo) return false;
  return c.open || c.testers.has(c.tenantId);
}

/**
 * Whether a Stripe subscription (or checkout session) is Receivables'. A tag decides: "receivables"
 * is, any other tag is not. With no tag anywhere, the first price decides. An unset price setting
 * matches nothing.
 */
export function isReceivablesBilling(priceId: unknown, metadata: Metadata[], receivablesPrice: string | undefined): boolean {
  const tags = metadata.map((m) => m?.product).filter((p) => p !== undefined && p !== null);
  if (tags.length) return tags.every((p) => p === RECEIVABLES_PRODUCT);
  return typeof priceId === 'string' && priceId !== '' && !!receivablesPrice && priceId === receivablesPrice;
}

/** Blocks from a subscription item's quantity: a missing or odd value is one block, never zero. */
export function blocksFromQuantity(raw: unknown): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** What the account's row says about its billing, as the desk needs it. */
export interface BillingState {
  /** May buy or manage online at all (the switch, not the owner, not the demo). */
  available: boolean;
  /** Has a Stripe subscription it can manage on Stripe's billing page. */
  manage: boolean;
}

export function billingState(available: boolean, row: { stripe_customer_id?: unknown; stripe_subscription_id?: unknown } | null): BillingState {
  const manage = available && !!row && typeof row.stripe_subscription_id === 'string' && row.stripe_subscription_id !== ''
    && typeof row.stripe_customer_id === 'string' && row.stripe_customer_id !== '';
  return { available, manage };
}
