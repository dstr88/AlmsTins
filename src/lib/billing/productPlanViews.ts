/**
 * Verify's, Agentics' and Receivables' Billing & Plan pages, in the shared plan page's shape
 * (./planView.ts). Prices and limits come from each product's own plan file; the words on the
 * cards are the ones /prices already uses (src/i18n/prices.ts), less its last line (how the plan is
 * bought), which here is the button. Reads nothing: each page passes the account's plan and what its
 * billing allows.
 *
 * What a plan button does, per product (the same rule as each product's checkout):
 *   - 'buy':    no open subscription, billing open to the account: a checkout for that plan.
 *   - 'manage': an open subscription: Stripe's billing page changes or ends it.
 *   - null:     not sold online to this account: ask by email.
 */
import { VERIFY_PLANS, VERIFY_PLAN_ORDER, type VerifyPlanId } from '@/lib/verifyPlans';
import { AGENTICS_PAID_ORDER, AGENTICS_PAID_SIZES, FREE_LIMITS as AGENTICS_FREE, FREE_LOGGED_CHECKS_PER_DAY, type AgenticsPaidSizeId } from '@/lib/agentVault/plans';
import type { PricesCopy } from '@/i18n/prices';
import type { BillingLocale } from '@/i18n/dashboard/billing';
import { askByEmailHref } from './planPages';
import { usd, type PlanButton, type PlanCardView, type PlanInterval, type PlanPageCopy } from './planView';

export type BillingAction = 'buy' | 'manage' | null;

const fill = (s: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((out, [k, v]) => out.split(`{${k}}`).join(String(v)), s);

/** /prices' items for a paid card, less the last (how it is bought), which is the button here. */
const withoutSalesLine = (items: readonly string[]) => items.slice(0, -1);

function paidButton(opts: {
  action: BillingAction;
  label: string;
  body: Partial<Record<PlanInterval, Record<string, string>>>;
  askLabel: string;
  product: string;
}): PlanButton {
  if (opts.action === 'manage') return { kind: 'portal', label: opts.label };
  if (opts.action === 'buy') return { kind: 'checkout', label: opts.label, body: opts.body };
  return { kind: 'link', label: opts.askLabel, href: askByEmailHref(opts.product) };
}

const intervalBody = (intervals: readonly PlanInterval[], body: (i: PlanInterval) => Record<string, string>) =>
  Object.fromEntries(intervals.map((i) => [i, body(i)])) as Partial<Record<PlanInterval, Record<string, string>>>;

// ── Verify ───────────────────────────────────────────────────────────────────────────────────────

export function verifyPlanCards(input: {
  /** The account's plan; 'unlimited' (the owner) is none of the cards. */
  current: VerifyPlanId | 'unlimited';
  action: BillingAction;
  intervals: readonly PlanInterval[];
  prices: PricesCopy;
  t: BillingLocale;
}): PlanCardView[] {
  const { current, action, intervals, prices, t } = input;
  const rank = (id: string) => VERIFY_PLAN_ORDER.indexOf(id as VerifyPlanId);
  return VERIFY_PLAN_ORDER.map((id) => {
    const plan = VERIFY_PLANS[id];
    const isFree = id === 'free';
    const features = isFree
      ? prices.verify.storeFree.items.map((s) => fill(s, { address: plan.limits.address ?? 0, qr: plan.limits.qr ?? 0 }))
      : withoutSalesLine(prices.verify.paid.items).map((s) => fill(s, { n: plan.limits.total ?? 0 }));
    const label = rank(id) > rank(current) ? t.upgradeTo(plan.name) : t.switchTo(plan.name);
    return {
      id,
      name: plan.name,
      price: {
        monthly: { amount: usd(plan.monthlyUsd), per: '/mo' },
        yearly: { amount: usd(plan.yearlyUsd), per: '/yr' },
      },
      features,
      current: current === id,
      primary: id === 'business',
      // Free has nothing to buy: leaving a paid plan is done on Stripe's billing page.
      button: isFree
        ? (action === 'manage' && current !== 'unlimited' ? { kind: 'portal', label } : null)
        : paidButton({ action, label, body: intervalBody(intervals, (i) => ({ plan: id, interval: i })), askLabel: prices.verify.paid.ask, product: 'Verify' }),
    };
  });
}

// ── Agentics ─────────────────────────────────────────────────────────────────────────────────────

export type AgenticsPlanId = 'free' | AgenticsPaidSizeId;

export function agenticsPlanName(id: AgenticsPlanId): string {
  return id === 'free' ? 'Free' : `${AGENTICS_PAID_SIZES[id].wallets} wallets`;
}

export function agenticsPlanCards(input: {
  current: AgenticsPlanId | 'unlimited';
  action: BillingAction;
  intervals: readonly PlanInterval[];
  prices: PricesCopy;
  t: BillingLocale;
}): PlanCardView[] {
  const { current, action, intervals, prices, t } = input;
  const order: AgenticsPlanId[] = ['free', ...AGENTICS_PAID_ORDER];
  const rank = (id: string) => order.indexOf(id as AgenticsPlanId);
  return order.map((id) => {
    const name = agenticsPlanName(id);
    const label = rank(id) > rank(current) ? t.upgradeTo(name) : t.switchTo(name);
    if (id === 'free') {
      return {
        id,
        name,
        price: { monthly: { amount: usd(0), per: '/mo' }, yearly: { amount: usd(0), per: '/yr' } },
        features: prices.agentics.free.items.map((s) => fill(s, {
          bots: AGENTICS_FREE.bots ?? 0, addresses: AGENTICS_FREE.addresses ?? 0, wallets: AGENTICS_FREE.wallets ?? 0,
          checks: FREE_LOGGED_CHECKS_PER_DAY.toLocaleString(prices.lang),
        })),
        current: current === id,
        button: action === 'manage' && current !== 'unlimited' ? { kind: 'portal', label } : null,
      };
    }
    const size = AGENTICS_PAID_SIZES[id];
    return {
      id,
      name,
      price: {
        monthly: { amount: usd(size.monthlyUsd), per: '/mo' },
        yearly: { amount: usd(size.yearlyUsd), per: '/yr' },
      },
      features: withoutSalesLine(prices.agentics.paid.items).map((s) => fill(s, { n: size.wallets, checks: FREE_LOGGED_CHECKS_PER_DAY.toLocaleString(prices.lang) })),
      current: current === id,
      primary: id === 'wallets20',
      button: paidButton({ action, label, body: intervalBody(intervals, (i) => ({ size: id, interval: i })), askLabel: prices.agentics.paid.ask, product: 'Agentics' }),
    };
  });
}

// ── Receivables ──────────────────────────────────────────────────────────────────────────────────

export function receivablesPlanCards(input: {
  current: 'free' | 'standard' | 'unlimited';
  /** May buy or manage online, and whether there is a subscription to manage (the desk's billing state). */
  billing: { available: boolean; manage: boolean };
  /** Standard's price a block a month, in whole dollars. */
  blockUsd: number;
  /** The Standard button with a subscription: Stripe's billing page, where blocks are added or removed. */
  manageLabel: string;
  prices: PricesCopy;
  t: BillingLocale;
}): PlanCardView[] {
  const { current, billing, blockUsd, manageLabel, prices, t } = input;
  const action: BillingAction = !billing.available ? null : billing.manage ? 'manage' : 'buy';
  const std = prices.receivables.standard;
  const one = (amount: string, per: string) => ({ monthly: { amount, per }, yearly: { amount, per } });
  return [
    {
      id: 'free',
      name: 'Free',
      price: one(usd(0), '/mo'),
      features: [...prices.receivables.free.items],
      current: current === 'free',
      button: action === 'manage' && current === 'standard' ? { kind: 'portal', label: t.switchTo('Free') } : null,
    },
    {
      id: 'standard',
      name: 'Standard',
      price: one(usd(blockUsd), std.unit),
      // /prices' last line says where to buy ("from the Financing Desk"); here the button is the place.
      features: withoutSalesLine(std.items),
      current: current === 'standard',
      primary: true,
      button: action === null
        ? { kind: 'link', label: prices.verify.paid.cta, href: askByEmailHref('Receivables') }
        : action === 'manage' ? { kind: 'portal', label: manageLabel } : { kind: 'checkout', label: t.upgradeTo('Standard'), body: { monthly: {}, yearly: {} } },
    },
  ];
}

/** The plan page's own words, from the shared billing copy (src/i18n/dashboard/billing.ts). */
export function planPageCopy(t: BillingLocale): PlanPageCopy {
  return {
    monthly: t.intervalMonthly, yearly: t.intervalYearly, yearlySave: t.yearlySave, currentBadge: t.currentPlanBadge,
    redirecting: t.redirecting, checkoutError: t.checkoutError, openingPortal: t.openingPortal, portalError: t.portalError,
  };
}

/** The banner Stripe's return leaves: ?billing=done, or ?billing=canceled / cancelled. */
export function stripeReturnBanner(search: URLSearchParams, words: { done: string; canceled: string }): { kind: 'success' | 'warn'; text: string } | null {
  const back = search.get('billing');
  if (back === 'done') return { kind: 'success', text: words.done };
  if (back === 'canceled' || back === 'cancelled') return { kind: 'warn', text: words.canceled };
  return null;
}
