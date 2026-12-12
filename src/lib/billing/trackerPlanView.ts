/**
 * Wallet tracking's Billing & Plan page (src/pages/dashboard/billing.astro), in the shared plan
 * page's shape (./planView.ts): Starter, Pro and Unlimited, priced from PLANS
 * (src/lib/subscriptions.ts), with Pro marked "Most popular". Reads nothing: the page passes the plan and the prices.
 */
import { PLANS, type PlanId } from '@/lib/subscriptions';
import type { BillingLocale } from '@/i18n/dashboard/billing';
import { usd, type PlanCardView, type PlanInterval } from './planView';

type PaidId = Exclude<PlanId, 'free'>;
export type TrackerPriceIds = Record<PaidId, Partial<Record<PlanInterval, string | undefined>>>;

/** The six Stripe prices, from the server's settings. */
export function trackerPriceIds(env: Record<string, string | undefined>): TrackerPriceIds {
  return {
    starter: { monthly: env.STRIPE_PRICE_STARTER_MONTHLY, yearly: env.STRIPE_PRICE_STARTER_YEARLY },
    pro: { monthly: env.STRIPE_PRICE_PRO_MONTHLY, yearly: env.STRIPE_PRICE_PRO_YEARLY },
    unlimited: { monthly: env.STRIPE_PRICE_UNLIMITED_MONTHLY, yearly: env.STRIPE_PRICE_UNLIMITED_YEARLY },
  };
}

const ORDER: readonly PaidId[] = ['starter', 'pro', 'unlimited'];

export function trackerPlanCards(input: {
  currentId: PlanId;
  /** With an open subscription, a plan button changes it on Stripe's billing page. */
  action: 'checkout' | 'portal';
  prices: TrackerPriceIds;
  t: BillingLocale;
}): PlanCardView[] {
  const { currentId, action, prices, t } = input;
  const rank = (id: PlanId) => (id === 'free' ? -1 : ORDER.indexOf(id));
  const features: Record<PaidId, string[]> = {
    starter: [t.starterFeat1, t.starterFeat2, t.starterFeat3, t.starterFeat4],
    pro: [t.proFeat1, t.proFeat2, t.proFeat3, t.proFeat4],
    unlimited: [t.unlimitedFeat1, t.unlimitedFeat2, t.unlimitedFeat3, t.unlimitedFeat4],
  };
  const label: Record<PaidId, string> = {
    starter: currentId === 'free' ? t.upgradeToStarter : t.switchToStarter,
    pro: rank(currentId) < rank('pro') ? t.upgradeToPro : t.switchToPro,
    unlimited: t.upgradeToUnlimited,
  };
  return ORDER.map((id) => {
    const plan = PLANS[id];
    const body: Partial<Record<PlanInterval, Record<string, string>>> = {};
    for (const i of ['monthly', 'yearly'] as const) {
      const priceId = prices[id][i];
      if (priceId) body[i] = { priceId };
    }
    return {
      id,
      name: plan.label,
      price: {
        monthly: { amount: usd(plan.monthlyPrice), per: '/mo' },
        yearly: { amount: usd(plan.yearlyPrice), per: '/yr' },
      },
      features: features[id],
      current: currentId === id,
      ribbon: id === 'pro' ? t.mostPopular : undefined,
      primary: id === 'pro',
      button: action === 'portal' ? { kind: 'portal', label: label[id] } : { kind: 'checkout', label: label[id], body },
    };
  });
}
