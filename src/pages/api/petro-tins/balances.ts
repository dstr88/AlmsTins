/**
 * POST /api/petro-tins/balances — what is typed on a card's or loan's line, one of:
 *   { tinId, month, balance }            this month's balance
 *   { tinId, month, interestCharged }    this month's interest from the statement; null takes it away
 *   { tinId, months: { '2026-08': n } }  a loan's balances from the past months; null takes one away
 *   { tinId, year, interestCharged }     the interest charged in the whole of 2026
 *
 * Rules: src/lib/petro-tins/debts.ts. Saving: src/lib/petro-tins/server/balances.ts.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { json } from '@/lib/http';
import { STATEMENT_YEAR, cents, pastMonths } from '@/lib/petro-tins/debts';
import { monthOf } from '@/lib/petro-tins/months';
import { findDebt, recordBalances, recordInterest } from '@/lib/petro-tins/server/balances';

export const prerender = false;

const LARGEST = 1_000_000_000;
const isAmount = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= LARGEST;
const toCents = (value: number | null) => (value === null ? null : cents(value) / 100);

export const POST: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);
  const { tenantId } = session;

  let body: any = {};
  try { body = (await request.json()) ?? {}; } catch { /* refused below */ }

  const debt = typeof body.tinId === 'string' ? await findDebt(tenantId, body.tinId) : null;
  if (!debt) return json({ ok: false, error: 'that card or loan is not there anymore' }, 400);

  const interest = body.interestCharged;
  const isInterest = interest === null || isAmount(interest);

  if (body.year !== undefined) {
    if (body.year !== STATEMENT_YEAR || !isInterest) return json({ ok: false, error: 'invalid' }, 400);
    await recordInterest(tenantId, debt, STATEMENT_YEAR, toCents(interest));
    return json({ ok: true });
  }

  const current = monthOf();
  if (body.months !== undefined) {
    const typed = Object.entries(body.months ?? {});
    const allowed = pastMonths(current);
    if (debt.kind !== 'loan' || !typed.length || typed.some(([m, b]) => !allowed.includes(m) || (b !== null && !isAmount(b)))) {
      return json({ ok: false, error: 'invalid' }, 400);
    }
    await recordBalances(tenantId, debt, Object.fromEntries(typed.map(([m, b]) => [m, toCents(b as number | null)])));
    return json({ ok: true });
  }

  // The page was open when the month changed: the figure was typed under the old month's name.
  if (body.month !== current) return json({ ok: false, error: 'new_month' }, 409);
  if (body.balance !== undefined) {
    if (!isAmount(body.balance)) return json({ ok: false, error: 'invalid' }, 400);
    await recordBalances(tenantId, debt, { [current]: toCents(body.balance) });
    return json({ ok: true });
  }
  if (!isInterest) return json({ ok: false, error: 'invalid' }, 400);
  await recordInterest(tenantId, debt, current, toCents(interest));
  return json({ ok: true });
};
