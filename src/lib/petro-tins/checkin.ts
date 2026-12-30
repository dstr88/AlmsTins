/**
 * The rules of the Monthly Bills Check-In. Pure: no database, no browser.
 *
 * A bill is an expense entry in a budget register. "Paid" is the entry's own `checked` mark, the
 * same one the register's boxes and the reminder email use, so the check-in and the register can
 * never disagree. The check-in used to ask "is there an entry with this name this month?" instead.
 * The server copies the bills into each new month by itself, so the answer was always yes: every
 * bill showed as logged and its box was locked.
 *
 * A card payment is not a bill. Logging one is a record: the card's balance is the one typed on its
 * line (debts.ts), which no payment, charge or checked bill changes. It is listed when the same
 * payment was made last month, and is logged once this month has a payment of that name.
 */
import type { PetroTin, PetroTinEntry } from '@/components/petro-tins/types';
import { previousMonth } from './months';
import { registerTins } from './register';

export interface BillRow {
  tin: PetroTin;
  entry: PetroTinEntry;
}

export interface CardPaymentRow {
  /** Stable across reloads: the card and the payment's name. */
  key: string;
  tin: PetroTin;
  description: string;
  /** What was paid last time: the amount offered. */
  amount: number;
  logged: boolean;
}

const nameKey = (description: string | null | undefined) => (description ?? '').toLowerCase().trim();

/** This month's bills in one register. */
export function monthBills(tin: PetroTin, month: string): PetroTinEntry[] {
  return (tin.entries ?? []).filter((e) => e.kind === 'expense' && e.entryDate.startsWith(month));
}

const openFirstThenLargest = (a: BillRow, b: BillRow) =>
  Number(a.entry.checked) - Number(b.entry.checked) || b.entry.amount - a.entry.amount;

const bills = (tins: PetroTin[], keep: (e: PetroTinEntry) => boolean): BillRow[] =>
  registerTins(tins)
    .flatMap((tin) => (tin.entries ?? []).filter((e) => e.kind === 'expense' && keep(e)).map((entry) => ({ tin, entry })))
    .sort(openFirstThenLargest);

/** This month's bills across every register: open ones first, largest first. A one-time expense
 *  typed into the register is money already spent, not a bill. */
export const billRows = (tins: PetroTin[], month: string) =>
  bills(tins, (e) => e.isDefault && e.entryDate.startsWith(month));

/** Bills from earlier months: the open ones, and those paid this month, so a wrong check can be undone. */
export const earlierBillRows = (tins: PetroTin[], month: string) =>
  bills(tins, (e) => e.entryDate.slice(0, 7) < month && (!e.checked || !!e.paidOn?.startsWith(month)));

export const openTotal = (rows: BillRow[]) =>
  rows.reduce((sum, r) => (r.entry.checked ? sum : sum + Math.round(r.entry.amount * 100)), 0) / 100;

/** Card payments made last month, each with whether it is logged this month. */
export function cardPaymentRows(tins: PetroTin[], month: string): CardPaymentRow[] {
  const last = previousMonth(month);
  const rows: CardPaymentRow[] = [];
  for (const tin of tins) {
    if (tin.type !== 'debt') continue;
    const payments = (tin.entries ?? []).filter((e) => e.kind === 'payment');
    const loggedNames = new Set(payments.filter((e) => e.entryDate.startsWith(month)).map((e) => nameKey(e.description)));
    // Two payments with the same name last month are one line, at the larger amount.
    const byName = new Map<string, PetroTinEntry>();
    for (const e of payments) {
      if (!e.entryDate.startsWith(last)) continue;
      const seen = byName.get(nameKey(e.description));
      if (!seen || e.amount > seen.amount) byName.set(nameKey(e.description), e);
    }
    for (const [name, e] of byName) {
      rows.push({ key: `${tin.id}:${name}`, tin, description: e.description ?? '', amount: e.amount, logged: loggedNames.has(name) });
    }
  }
  return rows;
}

/** Whether paying this bill pays the last one open in its register this month. */
export function finishesMonth(tin: PetroTin, entryId: string, month: string): boolean {
  const bills = monthBills(tin, month);
  return bills.some((e) => e.id === entryId) && bills.every((e) => e.checked || e.id === entryId);
}

/** This month's income minus this month's bills in one register. */
export function monthSurplus(tin: PetroTin, month: string): number {
  return (tin.entries ?? [])
    .filter((e) => e.entryDate.startsWith(month))
    .reduce((sum, e) => (e.kind === 'income' ? sum + e.amount : e.kind === 'expense' ? sum - e.amount : sum), 0);
}
