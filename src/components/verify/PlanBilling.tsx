/**
 * The Verify dashboard's plan line, and online billing where it is open to the account (the
 * testers switch in src/lib/verifyBilling.ts): on Free, a button for Business and for Pro,
 * monthly or yearly, that opens Stripe's checkout; on a paid plan, one button that opens Stripe's
 * billing page, where the plan and interval change on the same subscription.
 *
 * The server decides what is offered (src/lib/billing/server/verify.ts) and picks the price; the
 * browser sends only the plan and interval (src/lib/billing/goToStripe.ts follows the answer).
 */
import { useEffect, useState } from 'react';
import { goToStripe } from '@/lib/billing/goToStripe';
import { formatUsd } from '@/lib/format';
import { VERIFY_PLANS } from '@/lib/verifyPlans';
import type { VerifyDashboardLocale } from '@/i18n/dashboard/verify';
import './PlanBilling.css';

export type BillingInterval = 'monthly' | 'yearly';

export interface VerifyBillingView {
  /** buy: checkout; manage: Stripe's billing page; null: billing is not open to this account. */
  action: 'buy' | 'manage' | null;
  /** The intervals with a price set for both plans. */
  intervals: BillingInterval[];
}

type Limits = { address: number | null; qr: number | null; total: number | null };

const PAID = ['business', 'pro'] as const;

export function PlanBilling({ t, planName, held, limits, billing }: {
  t: VerifyDashboardLocale;
  planName: string;
  held: number;
  limits: Limits;
  billing: VerifyBillingView | null;
}) {
  const intervals = billing?.intervals ?? [];
  const [interval, setInterval] = useState<BillingInterval>(intervals[0] ?? 'monthly');
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // Stripe sends the buyer back with ?billing=done or ?billing=canceled.
  useEffect(() => {
    const back = new URLSearchParams(window.location.search).get('billing');
    if (back === 'done') setNote(t.billingDone);
    if (back === 'canceled') setNote(t.billingCanceled);
  }, []);
  useEffect(() => { if (intervals.length && !intervals.includes(interval)) setInterval(intervals[0]); }, [intervals.join()]);

  async function go(url: string, body?: unknown) {
    if (working) return;
    setWorking(true);
    setNote(null);
    if (await goToStripe(url, body)) return;
    setNote(t.billingFailed);
    setWorking(false);
  }

  // The owner's account has no limit: no plan line, nothing to buy.
  if (!planName || (limits.total === null && limits.address === null && limits.qr === null)) return null;

  const line = limits.total !== null
    ? t.planLine.replace('{held}', String(held)).replace('{limit}', t.planLimitTotal.replace('{n}', String(limits.total)))
    : t.planLineFree.replace('{limit}', t.planLimitFree.replace('{a}', String(limits.address ?? 0)).replace('{q}', String(limits.qr ?? 0)));
  const price = (plan: (typeof PAID)[number]) => {
    const usd = formatUsd(interval === 'monthly' ? VERIFY_PLANS[plan].monthlyUsd : VERIFY_PLANS[plan].yearlyUsd, { cents: false });
    return (interval === 'monthly' ? t.billingPerMonth : t.billingPerYear).replace('{price}', usd);
  };
  const buying = billing?.action === 'buy' && intervals.length > 0;

  return (
    <section className="vd-plan">
      <p className="vd-plan__line">{line.replace('{plan}', planName)}</p>
      {billing?.action === 'manage' && (
        <>
          <p className="vd-plan__lede">{t.billingManageLede}</p>
          <button type="button" className="vd-add__btn" aria-disabled={working} onClick={() => go('/api/verify/billing/portal')}>
            {working ? t.billingBusy : t.billingManage}
          </button>
        </>
      )}
      {buying && (
        <>
          <p className="vd-plan__lede">{t.billingBuyLede}</p>
          {intervals.length > 1 && (
            <div className="vd-plan__interval" role="group" aria-label={t.billingIntervalLabel}>
              {intervals.map((i) => (
                <button key={i} type="button" className="vd-plan__toggle" aria-pressed={interval === i} onClick={() => setInterval(i)}>
                  {i === 'monthly' ? t.billingMonthly : t.billingYearly}
                </button>
              ))}
            </div>
          )}
          <div className="vd-plan__buy">
            {PAID.map((plan) => (
              <button key={plan} type="button" className="vd-add__btn" aria-disabled={working}
                onClick={() => go('/api/verify/billing/checkout', { plan, interval })}>
                {t.billingBuy.replace('{plan}', VERIFY_PLANS[plan].name)
                  .replace('{n}', String(VERIFY_PLANS[plan].limits.total)).replace('{price}', price(plan))}
              </button>
            ))}
          </div>
        </>
      )}
      {note && <p className="vd-plan__note" role="status">{note}</p>}
    </section>
  );
}
