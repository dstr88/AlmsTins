/**
 * The banner's four totals, each with the last three months and the change from the month before.
 * Pure: no database, no browser.
 *
 * A month counts only when every balance is in. A change compares the same debts in both months, so
 * adding a card is called out and never looks like owing more.
 */
import type { PetroTin } from '@/components/petro-tins/types';
import { START_MONTH, balanceIn, cents, debtTins, dollars, interestTotal, joined, monthsBack, owed, type InterestTotal } from './debts';

export interface BannerRow {
  month: string;
  /** Null while balances are missing. */
  value: number | null;
  missing: number;
  /** Some of it is still an estimate. */
  about: boolean;
}

export interface Change { amount: number; since: string }

export interface BannerTile {
  value: number;
  rows: BannerRow[];
  change: Change | null;
}

export interface Banner {
  debt: BannerTile;
  interest: BannerTile;
  annual: BannerTile;
  cash: BannerTile;
  /** Balances still to enter this month. */
  left: number;
  /** Debts that joined after the oldest month shown. `compared`: they are in the change too. */
  added: { name: string; month: string; compared: boolean }[];
  /** How much of this month's interest is an estimate. */
  interestNow: InterestTotal;
}

const SHOWN = 3;
const minus = (a: number, b: number) => (cents(a) - cents(b)) / 100;

function cashIn(tins: readonly PetroTin[], month: string): number | null {
  const moved = tins.flatMap((t) => t.entries ?? [])
    .filter((e) => (e.kind === 'income' || e.kind === 'expense') && e.entryDate.startsWith(month));
  return moved.length ? dollars(moved.map((e) => (e.kind === 'income' ? e.amount : -e.amount))) : null;
}

export function banner(tins: readonly PetroTin[], current: string): Banner {
  const debts = debtTins(tins);
  const months = monthsBack(current, SHOWN).filter((m) => m >= START_MONTH);
  const states = months
    .map((month) => {
      const due = debts.filter((d) => joined(d) <= month);
      return { month, due, missing: due.filter((d) => balanceIn(d, month) === null).length };
    })
    .filter((s) => s.due.length > 0);
  const now = states.find((s) => s.month === current);
  const before = now && !now.missing ? states.find((s) => s.month < current && !s.missing) : undefined;

  const debtsIn = (month: string, of: readonly PetroTin[]) => dollars(of.map((d) => balanceIn(d, month) ?? 0));
  const interest = (month: string, of: readonly PetroTin[]) => interestTotal(of, month, current).amount;
  const tile = (value: number, sum: typeof debtsIn, estimates: boolean): BannerTile => ({
    value,
    rows: states.map(({ month, due, missing }) => ({
      month, missing,
      value: missing ? null : sum(month, due),
      about: estimates && interestTotal(due, month, current).estimated > 0,
    })),
    change: before ? { amount: minus(sum(current, before.due), sum(before.month, before.due)), since: before.month } : null,
  });

  const cashRows = months.flatMap((month): BannerRow[] => {
    const value = cashIn(tins, month);
    return value === null ? [] : [{ month, value, missing: 0, about: false }];
  });
  const cashNow = cashIn(tins, current);
  const cashBefore = cashRows.find((r) => r.month < current);
  const interestNow = interestTotal(debts, current, current);
  const oldest = states.at(-1)?.month ?? current;

  return {
    debt: tile(dollars(debts.map(owed)), debtsIn, false),
    interest: tile(interestNow.amount, interest, true),
    annual: tile(cents(interestNow.amount) * 12 / 100, (month, of) => cents(interest(month, of)) * 12 / 100, true),
    cash: {
      value: cashNow ?? 0,
      rows: cashRows,
      change: cashNow !== null && cashBefore ? { amount: minus(cashNow, cashBefore.value!), since: cashBefore.month } : null,
    },
    left: now?.missing ?? 0,
    added: debts.filter((d) => joined(d) > oldest)
      .map((d) => ({ name: d.name, month: joined(d), compared: !before || joined(d) <= before.month })),
    interestNow,
  };
}
