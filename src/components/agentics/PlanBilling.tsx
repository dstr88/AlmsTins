/**
 * The account page's Plan card. Where online billing is open to the account (the testers switch,
 * src/lib/agentVault/billing.ts): on Free, a button for each paid size, monthly or yearly, that
 * opens Stripe's checkout; on a paid size, one button that opens Stripe's billing page, where the
 * size and interval are changed on the same subscription. Where it is not open, how to ask.
 *
 * The server decides what is offered (src/lib/billing/server/agentics.ts) and picks the price; the
 * browser sends only the size and interval (src/lib/billing/goToStripe.ts follows the answer).
 */
import { useEffect, useState } from 'react';
import { goToStripe } from '@/lib/billing/goToStripe';
import { AGENTICS_PAID_ORDER, AGENTICS_PAID_SIZES, type AgenticsPaidSizeId } from '@/lib/agentVault/plans';
import { copy } from './copy';

export type BillingInterval = 'monthly' | 'yearly';

export interface PlanBillingProps {
  /** buy: checkout; manage: Stripe's billing page; null: billing is not open to this account. */
  action: 'buy' | 'manage' | null;
  /** The intervals with a price set for every size. */
  intervals: BillingInterval[];
}

const priceOf = (size: AgenticsPaidSizeId, interval: BillingInterval) =>
  interval === 'monthly' ? AGENTICS_PAID_SIZES[size].monthlyUsd : AGENTICS_PAID_SIZES[size].yearlyUsd;

export default function PlanBilling({ action, intervals }: PlanBillingProps) {
  const [interval, setInterval] = useState<BillingInterval>(intervals[0] ?? 'monthly');
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // Stripe sends the buyer back with ?billing=done or ?billing=canceled.
  useEffect(() => {
    const back = new URLSearchParams(window.location.search).get('billing');
    if (back === 'done') setNote(copy.billing.done);
    if (back === 'canceled') setNote(copy.billing.canceled);
  }, []);

  async function go(url: string, body?: unknown) {
    if (working) return;
    setWorking(true);
    setNote(null);
    if (await goToStripe(url, body)) return;
    setNote(copy.billing.failed);
    setWorking(false);
  }

  if (action === null || (action === 'buy' && intervals.length === 0)) {
    return <p className="ag-hint">{copy.billing.ask}</p>;
  }

  return (
    <div className="ag-billing">
      {action === 'manage' ? (
        <>
          <p className="ag-hint">{copy.billing.manageLede}</p>
          <div className="ag-form">
            <button type="button" className="ag-btn ag-btn--primary" aria-disabled={working} onClick={() => go('/api/billing/agentics/portal')}>
              {working ? copy.billing.busy : copy.billing.manage}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="ag-hint">{copy.billing.buyLede}</p>
          {intervals.length > 1 ? (
            <div className="ag-billing__interval" role="group" aria-label={copy.billing.intervalLabel}>
              {intervals.map((i) => (
                <button key={i} type="button" className="ag-btn ag-btn--small" aria-pressed={interval === i} onClick={() => setInterval(i)}>
                  {i === 'monthly' ? copy.billing.monthly : copy.billing.yearly}
                </button>
              ))}
            </div>
          ) : null}
          <div className="ag-form">
            {AGENTICS_PAID_ORDER.map((size) => (
              <button
                key={size}
                type="button"
                className="ag-btn ag-btn--primary"
                aria-disabled={working}
                onClick={() => go('/api/billing/agentics/checkout', { size, interval })}
              >
                {copy.billing.buy(AGENTICS_PAID_SIZES[size].wallets, priceOf(size, interval), interval)}
              </button>
            ))}
          </div>
        </>
      )}
      {note ? <p className="ag-hint" role="status">{note}</p> : null}
    </div>
  );
}
