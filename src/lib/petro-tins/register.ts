/**
 * The register's rules: which entries of a budget register are on it, in what order, and the
 * balance after each one. Pure: no database, no browser.
 *
 * Donnie's rule: the balance starts over at each deposit. It says what is left of the latest
 * deposit, and each deposit row carries what was left before it.
 *
 * - A bill counts once it is checked as paid, on the day it was checked.
 * - Income counts on its own date. Repeating income that the server copied into a new month waits
 *   until it is checked, because the copy is dated the 1st whether or not the money is there.
 * - Lines stand in the order they were written down, like a paper checkbook: what was just entered or
 *   checked is the last line, whatever its date. So a new deposit is the bottom line and the balance
 *   is its amount, even on a day when bills were checked before it.
 * - Someone paying back a shared expense adds to the balance. It does not start a new one.
 */
import type { PetroTin, PetroTinEntry } from '@/components/petro-tins/types';

export interface RegisterRow {
  entry: PetroTinEntry;
  /** The day it counts: YYYY-MM-DD. */
  date: string;
  /** Dollars in (positive) or out (negative). */
  change: number;
  /** Dollars left after this row. */
  balance: number;
  /** On a deposit that started the balance over: what was left before it. Null on the first one. */
  leftBefore: number | null;
  startsOver: boolean;
  /** Can be deleted here: a one-time line, or any deposit of your own. A bill is unchecked instead. */
  removable: boolean;
}

export interface Register {
  rows: RegisterRow[];
  balance: number;
  /** Repeating income copied into this month and not checked yet. */
  expected: PetroTinEntry[];
}

const COPIED = 'copy-';
const cents = (dollars: number) => Math.round(dollars * 100);

const isCopiedIncome = (e: PetroTinEntry) => e.kind === 'income' && e.id.startsWith(COPIED);

/** The day an entry counts, or null while it does not. */
function countsOn(e: PetroTinEntry, today: string): string | null {
  if (e.kind === 'income' && !isCopiedIncome(e)) return e.entryDate <= today ? e.entryDate : null;
  if (e.kind !== 'income' && e.kind !== 'expense') return null;
  return e.checked ? e.paidOn ?? e.entryDate : null;
}

const inOrder = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * When an entry became a line here: the moment it was checked, or for income typed in, the moment
 * it was typed (its own day, if it was dated ahead). A bill checked before that moment was kept has
 * only its day, so it stands before anything entered later that day.
 */
function writtenDown(e: PetroTinEntry): string {
  const typedIn = e.kind === 'income' ? !isCopiedIncome(e) : !e.isDefault && !e.paidOn;
  if (!typedIn) return e.paidAt ?? e.paidOn ?? e.entryDate;
  const created = e.createdAt ?? '';
  return created > e.entryDate ? created : e.entryDate;
}

export function buildRegister(entries: PetroTinEntry[], today: string): Register {
  const counted = entries
    // A line of 0 moves no money, and a deposit of 0 would wipe the balance.
    .filter((e) => cents(e.amount) !== 0)
    .map((entry) => ({ entry, date: countsOn(entry, today), startsOver: entry.kind === 'income' && !entry.isPayback }))
    .filter((r): r is typeof r & { date: string } => r.date !== null)
    .sort((a, b) =>
      inOrder(writtenDown(a.entry), writtenDown(b.entry))
      || inOrder(a.entry.createdAt ?? '', b.entry.createdAt ?? '')
      // A month's copied bills share one moment, and the database returns ties in any order. Without
      // this they changed places after a save, which moved the list away from its newest line.
      || inOrder(a.entry.id, b.entry.id));

  let balance = 0;
  const rows = counted.map(({ entry, date, startsOver }, i): RegisterRow => {
    const change = cents(entry.amount) * (entry.kind === 'income' ? 1 : -1);
    const before = balance;
    balance = startsOver ? change : balance + change;
    return {
      entry, date, startsOver,
      change: change / 100,
      balance: balance / 100,
      leftBefore: startsOver && i > 0 ? before / 100 : null,
      removable: !entry.isPayback && (entry.kind === 'income' || (!entry.isDefault && !entry.id.startsWith(COPIED))),
    };
  });

  return {
    rows,
    balance: balance / 100,
    expected: entries.filter((e) => isCopiedIncome(e) && !e.checked && e.entryDate <= today && cents(e.amount) !== 0),
  };
}

/** The budget registers, without the slush fund. */
export const registerTins = (tins: PetroTin[]) => tins.filter((t) => t.type === 'budget' && !t.isSlush);

/** An amount as typed: 1,234.50 or $1,234.50. Null when it is not a number of zero or more. */
export function readAmount(typed: string): number | null {
  const plain = typed.replace(/[$,\s]/g, '');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(plain)) return null;
  return cents(Number(plain)) / 100;
}
