/**
 * Reads and saves the monthly balances and interest of cards and loans. What they mean is in
 * ../debts.ts. Every read and write is limited to one account. Server only.
 */
import { db } from '@/lib/db';
import type { DebtKind, DebtMonth } from '@/components/petro-tins/types';
import { START_MONTH, estimateInterest, guessDebtKind } from '../debts';
import { momentOf } from '../months';
import { ensureBalances } from './balancesTable';

export interface DebtFacts { id: string; kind: DebtKind; apr: number | null; paysInFull: boolean }

export const balanceId = (tinId: string, period: string) => `${tinId}:${period}`;

export const isDebtKind = (value: unknown): value is DebtKind => value === 'card' || value === 'loan';

/** The choice that was made, or a guess from the name until one is. */
export const kindOf = (stored: unknown, name: string): DebtKind => (isDebtKind(stored) ? stored : guessDebtKind(name));

const number = (value: unknown) => (value == null ? null : Number(value));

/** One of this account's cards or loans. */
export async function findDebt(tenantId: string, tinId: string): Promise<DebtFacts | null> {
  await ensureBalances();
  const res = await db.execute({
    sql: `SELECT id, name, apr, debt_kind, pays_in_full FROM petro_tins WHERE id = ? AND tenant_id = ? AND type = 'debt'`,
    args: [tinId, tenantId],
  });
  const row = res.rows[0] as any;
  return row ? { id: String(row.id), kind: kindOf(row.debt_kind, String(row.name)), apr: number(row.apr), paysInFull: Number(row.pays_in_full) === 1 } : null;
}

const estimateFor = (debt: DebtFacts, balance: number | null) =>
  balance === null ? null : estimateInterest(balance, debt.apr, debt.kind === 'card' && debt.paysInFull);

const saveBalance = (tenantId: string, debt: DebtFacts, month: string, balance: number | null, onConflict: string) => ({
  sql: `INSERT INTO petro_tin_balances (id, tenant_id, tin_id, period, balance, interest_estimate, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) ${onConflict}`,
  args: [balanceId(debt.id, month), tenantId, debt.id, month, balance, estimateFor(debt, balance), momentOf()],
});

/** Saves the balances typed for some months. The debt's own balance becomes the latest month's. */
export async function recordBalances(tenantId: string, debt: DebtFacts, months: Record<string, number | null>): Promise<void> {
  await ensureBalances();
  await db.batch([
    ...Object.entries(months).map(([month, balance]) => saveBalance(tenantId, debt, month, balance,
      'DO UPDATE SET balance = excluded.balance, interest_estimate = excluded.interest_estimate, updated_at = excluded.updated_at WHERE petro_tin_balances.tenant_id = excluded.tenant_id')),
    {
      sql: `UPDATE petro_tins SET updated_at = to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'), balance = COALESCE((
              SELECT b.balance FROM petro_tin_balances b
              WHERE b.tin_id = petro_tins.id AND b.tenant_id = petro_tins.tenant_id AND b.balance IS NOT NULL
              ORDER BY b.period DESC LIMIT 1), balance)
            WHERE id = ? AND tenant_id = ?`,
      args: [debt.id, tenantId],
    },
  ], 'write');
}

/** Saves the interest a statement says was charged in a month (YYYY-MM) or a year (YYYY). Null takes it away. */
export async function recordInterest(tenantId: string, debt: DebtFacts, period: string, charged: number | null): Promise<void> {
  await ensureBalances();
  await db.execute({
    sql: `INSERT INTO petro_tin_balances (id, tenant_id, tin_id, period, interest_charged, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (id) DO UPDATE SET interest_charged = excluded.interest_charged, updated_at = excluded.updated_at
          WHERE petro_tin_balances.tenant_id = excluded.tenant_id`,
    args: [balanceId(debt.id, period), tenantId, debt.id, period, charged, momentOf()],
  });
}

/** After the rate or the paid-in-full setting changes: this month's estimate follows, earlier ones stay. */
export async function refreshEstimate(tenantId: string, tinId: string, month: string): Promise<void> {
  const debt = await findDebt(tenantId, tinId);
  if (!debt) return;
  const id = balanceId(tinId, month);
  const row = (await db.execute({ sql: `SELECT balance FROM petro_tin_balances WHERE id = ? AND tenant_id = ?`, args: [id, tenantId] })).rows[0] as any;
  if (row?.balance == null) return;
  await db.execute({
    sql: `UPDATE petro_tin_balances SET interest_estimate = ? WHERE id = ? AND tenant_id = ?`,
    args: [estimateFor(debt, Number(row.balance)), id, tenantId],
  });
}

export interface DebtHistory { months: DebtMonth[]; yearInterest: Record<string, number> }

export async function readHistory(tenantId: string): Promise<Map<string, DebtHistory>> {
  const res = await db.execute({
    sql: `SELECT tin_id, period, balance, interest_charged, interest_estimate FROM petro_tin_balances WHERE tenant_id = ? ORDER BY period`,
    args: [tenantId],
  });
  const out = new Map<string, DebtHistory>();
  for (const r of res.rows as any[]) {
    const tinId = String(r.tin_id);
    const history = out.get(tinId) ?? { months: [], yearInterest: {} };
    out.set(tinId, history);
    const period = String(r.period);
    const charged = number(r.interest_charged);
    if (period.length === 7) history.months.push({ month: period, balance: number(r.balance), interestCharged: charged, interestEstimate: number(r.interest_estimate) });
    else if (charged !== null) history.yearInterest[period] = charged;
  }
  return out;
}

export interface Unsaved extends DebtFacts { balance: number | null; updatedAt: string }

/**
 * A debt from before balances were saved by month has a balance and no months. That balance becomes
 * its first month: the month it was last changed in, and never before December 2026. Written once,
 * however many tabs are open. Returns whether anything was added.
 */
export async function saveFirstMonths(tenantId: string, debts: readonly Unsaved[], history: ReadonlyMap<string, DebtHistory>): Promise<boolean> {
  const first = debts.filter((d) => d.balance !== null && !history.get(d.id)?.months.length);
  if (!first.length) return false;
  await db.batch(first.map((d) => {
    const changed = d.updatedAt.slice(0, 7);
    return saveBalance(tenantId, d, changed > START_MONTH ? changed : START_MONTH, d.balance, 'DO NOTHING');
  }), 'write');
  return true;
}
