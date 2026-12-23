import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { verifyPlanCards, agenticsPlanCards, receivablesPlanCards, stripeReturnBanner } from '../../src/lib/billing/productPlanViews';
import { PLAN_PAGES, dashboardPlanPage } from '../../src/lib/billing/planPages';
import { en as t } from '../../src/i18n/dashboard/billing';
import { en as prices, es as pricesEs } from '../../src/i18n/prices';

/**
 * Every product has a Billing & Plan page on the one plan page component, and every Account menu's
 * "Billing & Plan" opens the page of the product it is in.
 */
const read = (f: string) => readFileSync(f, 'utf8');
const both = ['monthly', 'yearly'] as const;

describe('where each product\'s plan page is', () => {
  it('one address per product, and Stripe returns there', () => {
    expect(PLAN_PAGES).toEqual({
      tracker: '/dashboard/billing', verify: '/dashboard/verify/billing', agentics: '/agentics/billing', receivables: '/receivables/billing',
    });
    expect(dashboardPlanPage('/dashboard/verify')).toBe('/dashboard/verify/billing');
    expect(dashboardPlanPage('/dashboard/verify/billing')).toBe('/dashboard/verify/billing');
    expect(dashboardPlanPage('/dashboard/vault')).toBe('/dashboard/billing');
    expect(dashboardPlanPage('/dashboard/verifyx')).toBe('/dashboard/billing');
  });

  it('every plan page is the frame and the plan page component', () => {
    for (const f of ['src/pages/dashboard/billing.astro', 'src/pages/dashboard/verify/billing.astro', 'src/pages/agentics/billing.astro', 'src/pages/receivables/billing.astro']) {
      expect(read(f), f).toContain('<PlanFrame');
      expect(read(f), f).toContain('<PlanPage');
    }
  });

  it('every Account menu links to its own product\'s page', () => {
    expect(read('src/layouts/Layout.astro')).toContain('href: dashboardPlanPage(currentPath)');
    expect(read('src/components/agentics/AgenticsShell.astro')).toContain('href: PLAN_PAGES.agentics');
    expect(read('src/components/verify/AccountMenu.astro')).toContain('href: PLAN_PAGES.receivables');
    expect(read('src/components/VerifyPage.astro')).toContain('planHref={PLAN_PAGES.verify}');
  });
});

describe('Verify\'s cards', () => {
  it('Free, Business and Pro with their prices, the account\'s plan current', () => {
    const cards = verifyPlanCards({ current: 'business', action: 'manage', intervals: both, prices, t });
    expect(cards.map((c) => [c.name, c.price.monthly.amount, c.price.yearly.amount, c.current])).toEqual([
      ['Free', '$0', '$0', false], ['Business', '$99', '$990', true], ['Pro', '$299', '$2,990', false],
    ]);
  });

  it('buy: a checkout for the plan and interval; manage: Stripe\'s billing page; neither: ask by email', () => {
    const buy = verifyPlanCards({ current: 'free', action: 'buy', intervals: both, prices, t });
    expect(buy[1].button).toEqual({ kind: 'checkout', label: 'Upgrade to Business', body: { monthly: { plan: 'business', interval: 'monthly' }, yearly: { plan: 'business', interval: 'yearly' } } });
    expect(buy[0].button).toBeNull();
    const manage = verifyPlanCards({ current: 'pro', action: 'manage', intervals: both, prices, t });
    expect(manage[0].button).toEqual({ kind: 'portal', label: 'Switch to Free' });
    expect(manage[1].button).toEqual({ kind: 'portal', label: 'Switch to Business' });
    expect(manage[2].current).toBe(true);
    const ask = verifyPlanCards({ current: 'free', action: null, intervals: both, prices, t });
    expect(ask[2].button).toMatchObject({ kind: 'link', label: 'Ask by email →' });
    expect((ask[2].button as { href: string }).href).toMatch(/^mailto:hello@almstins\.com\?subject=/);
  });

  it('the words are /prices\' own, numbers filled in, less the "ask by email" line', () => {
    const [free, business] = verifyPlanCards({ current: 'free', action: 'buy', intervals: both, prices, t });
    expect(free.features[0]).toMatch(/^2 wallet addresses and 1 payment QR/);
    expect(business.features[0]).toBe('10 destinations, any mix of wallet addresses and payment QRs or links');
    expect(business.features.join(' ')).not.toMatch(/ask by email/i);
    // In Spanish too.
    const es = verifyPlanCards({ current: 'free', action: 'buy', intervals: both, prices: pricesEs, t });
    expect(es[1].features.join(' ')).not.toMatch(/correo/i);
  });
});

describe('Agentics\' cards', () => {
  it('Free, 20 wallets and 100 wallets, monthly and yearly', () => {
    const cards = agenticsPlanCards({ current: 'wallets20', action: 'manage', intervals: both, prices, t });
    expect(cards.map((c) => [c.name, c.price.monthly.amount, c.price.yearly.amount, c.current])).toEqual([
      ['Free', '$0', '$0', false], ['20 wallets', '$99', '$990', true], ['100 wallets', '$299', '$2,990', false],
    ]);
    expect(cards[2].button).toEqual({ kind: 'portal', label: 'Upgrade to 100 wallets' });
  });

  it('a checkout names the size and interval', () => {
    const [, w20] = agenticsPlanCards({ current: 'free', action: 'buy', intervals: ['monthly'], prices, t });
    expect(w20.button).toEqual({ kind: 'checkout', label: 'Upgrade to 20 wallets', body: { monthly: { size: 'wallets20', interval: 'monthly' } } });
    expect(w20.features.join(' ')).not.toMatch(/ask by email/i);
  });
});

describe('Receivables\' cards', () => {
  const base = { blockUsd: 95, manageLabel: 'Change blocks or cancel', prices, t };
  it('Standard at $95 a block, bought by checkout, blocks changed on Stripe\'s billing page', () => {
    const buy = receivablesPlanCards({ ...base, current: 'free', billing: { available: true, manage: false } });
    expect(buy[1].price.monthly).toEqual({ amount: '$95', per: '/mo a block' });
    expect(buy[1].button).toEqual({ kind: 'checkout', label: 'Upgrade to Standard', body: { monthly: {}, yearly: {} } });
    expect(buy[0].current).toBe(true);
    const manage = receivablesPlanCards({ ...base, current: 'standard', billing: { available: true, manage: true } });
    expect(manage[1]).toMatchObject({ current: true });
    expect(manage[0].button).toEqual({ kind: 'portal', label: 'Switch to Free' });
  });

  it('sold one way only, so no Monthly/Yearly switch', async () => {
    const { sellsYearly } = await import('../../src/lib/billing/planView');
    expect(sellsYearly(receivablesPlanCards({ ...base, current: 'free', billing: { available: true, manage: false } }))).toBe(false);
  });
});

describe('Stripe\'s return', () => {
  it('done is a thank-you, canceled (either spelling) a warning, anything else nothing', () => {
    const words = { done: 'D', canceled: 'C' };
    expect(stripeReturnBanner(new URLSearchParams('billing=done'), words)).toEqual({ kind: 'success', text: 'D' });
    expect(stripeReturnBanner(new URLSearchParams('billing=cancelled'), words)).toEqual({ kind: 'warn', text: 'C' });
    expect(stripeReturnBanner(new URLSearchParams('billing=canceled'), words)).toEqual({ kind: 'warn', text: 'C' });
    expect(stripeReturnBanner(new URLSearchParams(''), words)).toBeNull();
  });
});
