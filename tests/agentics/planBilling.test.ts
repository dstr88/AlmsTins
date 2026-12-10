import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, it, expect } from 'vitest';

/**
 * The account page's Plan card (src/components/agentics/PlanBilling.tsx): what it offers in each
 * state the server can hand it. Prices come from src/lib/agentVault/plans.ts. The unit config compiles
 * JSX with the classic runtime, so React is a global before the component is imported.
 */

let PlanBilling: typeof import('../../src/components/agentics/PlanBilling').default;
beforeAll(async () => {
  (globalThis as { React?: typeof React }).React = React;
  PlanBilling = (await import('../../src/components/agentics/PlanBilling')).default;
});

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const render = (props: import('../../src/components/agentics/PlanBilling').PlanBillingProps) => renderToStaticMarkup(React.createElement(PlanBilling, props));

describe('the Plan card', () => {
  it('on Free, with billing open: both sizes, monthly first, and the choice of interval', () => {
    const t = text(render({ action: 'buy', intervals: ['monthly', 'yearly'] }));
    expect(t).toContain('20 wallets: $99 a month');
    expect(t).toContain('100 wallets: $299 a month');
    expect(t).toContain('Monthly');
    expect(t).toContain('Yearly');
  });

  it('with only yearly prices set, sells yearly and offers no choice', () => {
    const t = text(render({ action: 'buy', intervals: ['yearly'] }));
    expect(t).toContain('20 wallets: $990 a year');
    expect(t).toContain('100 wallets: $2,990 a year');
    expect(t).not.toContain('Monthly');
  });

  it('on a paid size: one button to Stripe\'s billing page', () => {
    const t = text(render({ action: 'manage', intervals: ['monthly', 'yearly'] }));
    expect(t).toContain('Change plan or billing');
    expect(t).not.toContain('$99');
  });

  it('where billing is not open to the account, or nothing is on sale: how to ask, and no price', () => {
    for (const props of [{ action: null, intervals: ['monthly'] }, { action: 'buy', intervals: [] }] as const) {
      const t = text(render({ ...props, intervals: [...props.intervals] }));
      expect(t).toBe('For more wallets, write to hello@almstins.com.');
    }
  });
});
