/**
 * What a product's Billing & Plan page shows, in one shape for every product (wallet tracking,
 * Verify, Agentics, Receivables). Each page builds this from its own plans and copy; the one
 * component (src/components/billing/PlanPage/PlanPage.astro) draws it, so every product's plan
 * page looks and works the same: the current plan at the top, a Monthly/Yearly switch when the
 * product sells both, and a card per plan, the current one bordered.
 *
 * Pure: no database, no Stripe. A button names what it does; the page's script posts to the
 * product's own checkout or opens its own Stripe billing page.
 */
import { formatUsd } from '@/lib/format';

export type PlanInterval = 'monthly' | 'yearly';

export interface PlanPrice {
  /** "$99" */
  amount: string;
  /** "/mo", "/yr", "/mo a block" */
  per: string;
}

export type PlanButton =
  /** Start a checkout: the product's checkout route gets this body for the chosen interval. */
  | { kind: 'checkout'; label: string; body: Partial<Record<PlanInterval, Record<string, string>>> }
  /** Change or cancel the current subscription on Stripe's billing page. */
  | { kind: 'portal'; label: string }
  /** Not sold online to this account: a link (an email, a page). */
  | { kind: 'link'; label: string; href: string };

export interface PlanCardView {
  id: string;
  name: string;
  /** Monthly and yearly prices; a product sold one way only gives the same for both. */
  price: Record<PlanInterval, PlanPrice>;
  features: string[];
  /** The account is on this plan: the card is bordered and shows the current-plan badge. */
  current: boolean;
  /** A label above the card, e.g. "Most popular". It never borders the card. */
  ribbon?: string;
  /** The filled button. */
  primary?: boolean;
  /** Null on the current plan, and on a plan with nothing to do. */
  button: PlanButton | null;
}

export interface PlanCurrentView {
  label: string;
  plan: string;
  detail?: string;
  /** "Renews 1/12/2027", "Cancels on …" */
  renewal?: string;
  /** The button to Stripe's billing page, when there is a subscription to manage. It sits on the
   *  current plan's card (manageOnCard), or here when no card is current. */
  manageLabel?: string;
}

export interface PlanPageCopy {
  monthly: string;
  yearly: string;
  /** Next to Yearly, e.g. "Save ~17%". */
  yearlySave?: string;
  currentBadge: string;
  redirecting: string;
  checkoutError: string;
  openingPortal: string;
  portalError: string;
}

/** The product's own billing routes. */
export interface PlanEndpoints {
  checkout: string;
  portal: string;
}

/**
 * Where the button to Stripe's billing page goes: on the current plan's card, in place of its
 * "Current plan" mark, so changing or cancelling sits on the plan you pay for (Dec 13, 2026). Only
 * when no card is current (a plan set by hand that no card sells) does it stay in the summary.
 */
export function manageOnCard(current: PlanCurrentView, cards: readonly PlanCardView[]): boolean {
  return !!current.manageLabel && cards.some((c) => c.current);
}

/** Whether the switch is shown: only when some plan's yearly price differs from its monthly one. */
export function sellsYearly(cards: readonly PlanCardView[]): boolean {
  return cards.some((c) => c.price.yearly.amount !== c.price.monthly.amount || c.price.yearly.per !== c.price.monthly.per);
}

/** "$1,234" from a whole number of US dollars. */
export function usd(n: number): string {
  return formatUsd(n, { cents: false });
}
