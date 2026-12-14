import { describe, it, expect, vi } from 'vitest';

// PLANS lives beside the plan lookups, which import the database; nothing here reads it.
vi.mock('@/lib/db', () => ({ db: { execute: vi.fn() } }));
import { readFileSync } from 'node:fs';
import { trackerPlanCards, trackerPriceIds } from '../../src/lib/billing/trackerPlanView';
import { manageOnCard, sellsYearly } from '../../src/lib/billing/planView';
import { en } from '../../src/i18n/dashboard/billing';

/**
 * One plan page for every product (src/components/billing/PlanPage/PlanPage.astro): the current
 * plan's card is the bordered one, and a ribbon such as "Most popular" never borders a card.
 */
const read = (f: string) => readFileSync(f, 'utf8');
const prices = trackerPriceIds({
  STRIPE_PRICE_STARTER_MONTHLY: 'p_sm', STRIPE_PRICE_STARTER_YEARLY: 'p_sy',
  STRIPE_PRICE_PRO_MONTHLY: 'p_pm', STRIPE_PRICE_PRO_YEARLY: 'p_py',
  STRIPE_PRICE_UNLIMITED_MONTHLY: 'p_um', STRIPE_PRICE_UNLIMITED_YEARLY: 'p_uy',
});

describe('wallet tracking\'s cards', () => {
  it('price Starter, Pro and Unlimited from PLANS, monthly and yearly', () => {
    const cards = trackerPlanCards({ currentId: 'free', action: 'checkout', prices, t: en });
    expect(cards.map((c) => [c.name, c.price.monthly.amount, c.price.yearly.amount])).toEqual([
      ['Starter', '$7', '$70'], ['Pro', '$20', '$200'], ['Unlimited', '$39', '$400'],
    ]);
    expect(sellsYearly(cards)).toBe(true);
  });

  it('mark the account\'s plan as current, and only that one', () => {
    const cards = trackerPlanCards({ currentId: 'unlimited', action: 'portal', prices, t: en });
    expect(cards.filter((c) => c.current).map((c) => c.id)).toEqual(['unlimited']);
    // "Most popular" stays on Pro, as a ribbon.
    expect(cards.find((c) => c.id === 'pro')?.ribbon).toBe('Most popular');
  });

  it('on Free, each button starts a checkout with its own price for each interval', () => {
    const starter = trackerPlanCards({ currentId: 'free', action: 'checkout', prices, t: en })[0];
    expect(starter.button).toEqual({ kind: 'checkout', label: 'Upgrade to Starter', body: { monthly: { priceId: 'p_sm' }, yearly: { priceId: 'p_sy' } } });
  });

  it('with a subscription, every button goes to Stripe\'s billing page', () => {
    const cards = trackerPlanCards({ currentId: 'starter', action: 'portal', prices, t: en });
    expect(cards.map((c) => c.button?.kind)).toEqual(['portal', 'portal', 'portal']);
    expect(cards.map((c) => c.button?.label)).toEqual(['Switch to Starter', 'Upgrade to Pro', 'Upgrade to Unlimited']);
  });
});

describe('the component', () => {
  const css = read('src/components/billing/PlanPage/PlanPage.css');
  const astro = read('src/components/billing/PlanPage/PlanPage.astro');

  it('borders the current plan\'s card, and gives a ribbon no border of its own', () => {
    expect(css).toMatch(/\.plan-card--current \{\s*border: 2px solid var\(--accent\);/);
    expect(css).not.toMatch(/\.plan-card--ribbon\s*\{/);
    expect(astro).toContain("card.current && 'plan-card--current'");
  });

  it('shows the Monthly/Yearly switch only for a product sold both ways', () => {
    expect(astro).toContain('const showSwitch = sellsYearly(cards);');
    const one = { id: 'x', name: 'X', price: { monthly: { amount: '$95', per: '/mo' }, yearly: { amount: '$95', per: '/mo' } }, features: [], current: false, button: null };
    expect(sellsYearly([one])).toBe(false);
  });

  // Dec 13, 2026: the button to Stripe's billing page sits on the plan you pay for, where the
  // "Current plan" mark was, so changing or cancelling is found on that card.
  const card = (id: string, current: boolean) =>
    ({ id, name: id, price: { monthly: { amount: '$1', per: '/mo' }, yearly: { amount: '$1', per: '/mo' } }, features: [], current, button: null });

  it('puts the billing-page button on the current card when there is a subscription', () => {
    expect(manageOnCard({ label: 'Current plan', plan: 'Standard', manageLabel: 'Change blocks or cancel' }, [card('free', false), card('standard', true)])).toBe(true);
  });

  it('keeps the mark on Free, with nothing to manage', () => {
    expect(manageOnCard({ label: 'Current plan', plan: 'Free' }, [card('free', true), card('standard', false)])).toBe(false);
  });

  it('leaves the button in the summary when no card is the current plan', () => {
    expect(manageOnCard({ label: 'Current plan', plan: 'Custom', manageLabel: 'Change plan or cancel' }, [card('a', false), card('b', false)])).toBe(false);
  });

  it('draws one billing-page button: on the card, or in the summary, never both', () => {
    expect(astro).toContain('const onCard = manageOnCard(current, cards);');
    expect(astro).toContain('current.manageLabel && !onCard && <button type="button" class="plan-current__manage" data-plan-portal>');
    expect(astro).toContain('<button type="button" class="plan-card__btn plan-card__btn--manage" data-plan-portal>{current.manageLabel}</button>');
    expect(astro).toContain('card.current && onCard && <div class="plan-card__tag">{copy.currentBadge}</div>');
  });

  it('keeps its text sizes in rem', () => {
    expect(css).not.toMatch(/font-size:\s*[\d.]+px/);
  });
});
