/**
 * The six-month chart of the cards, or of the loans. Pure: no database, no browser.
 *
 * A month is drawn only when every debt that had started by then has a balance in it. A missed month
 * stays blank. A debt that starts part way through is drawn as its own part of the column, and is
 * left out of "less than in August", which compares the same debts.
 */
import type { PetroTin } from '@/components/petro-tins/types';
import { CHART_MONTHS, balanceIn, cents, dollars, firstMonth, joined, monthsBack } from './debts';

export interface ChartColumn {
  month: string;
  /** Balances not entered; the column is blank. */
  missing: number;
  /** Null when there is nothing to draw. */
  total: number | null;
  /** The part of the total owed on debts that started after the first column drawn. */
  added: number;
}

export interface ChartLine {
  id: string;
  name: string;
  /** One per month, oldest first. */
  balances: (number | null)[];
  first: { month: string; balance: number } | null;
  last: { month: string; balance: number } | null;
  /** From the first to the last. Null with fewer than two months. */
  change: number | null;
}

export interface SixMonths {
  months: string[];
  columns: ChartColumn[];
  lines: ChartLine[];
  change: { amount: number; since: string } | null;
  /** Debts that started after the first column drawn. */
  added: { name: string; month: string }[];
  goingUp: string[];
}

const minus = (a: number, b: number) => (cents(a) - cents(b)) / 100;

export function sixMonths(debts: readonly PetroTin[], current: string): SixMonths {
  const months = monthsBack(current, CHART_MONTHS).reverse();
  const start = new Map(debts.map((d) => [d.id, firstMonth(d) ?? joined(d)]));
  const startedBy = (month: string) => debts.filter((d) => start.get(d.id)! <= month);

  const state = months.map((month) => {
    const due = startedBy(month);
    return { month, due, missing: due.filter((d) => balanceIn(d, month) === null).length };
  });
  const full = state.filter((s) => s.due.length > 0 && !s.missing);
  const same = full[0]?.due ?? [];
  const sum = (of: readonly PetroTin[], month: string) => dollars(of.map((d) => balanceIn(d, month) ?? 0));

  const lines = debts.map((d): ChartLine => {
    const balances = months.map((m) => balanceIn(d, m));
    const at = balances.flatMap((balance, i) => (balance === null ? [] : [{ month: months[i], balance }]));
    const [first = null, last = null] = [at[0], at.at(-1)];
    return { id: d.id, name: d.name, balances, first, last, change: at.length > 1 ? minus(last!.balance, first!.balance) : null };
  });

  const [from, to] = [full[0], full.at(-1)];
  return {
    months,
    columns: state.map(({ month, due, missing }) => ({
      month, missing,
      total: due.length > 0 && !missing ? sum(due, month) : null,
      added: missing ? 0 : sum(due.filter((d) => !same.includes(d)), month),
    })),
    lines,
    change: full.length > 1 ? { amount: minus(sum(same, to!.month), sum(same, from.month)), since: from.month } : null,
    added: from ? debts.filter((d) => !same.includes(d) && firstMonth(d)).map((d) => ({ name: d.name, month: start.get(d.id)! })) : [],
    goingUp: lines.filter((l) => (l.change ?? 0) > 0).map((l) => l.name),
  };
}
