/** What the page says about cards and loans. Pure, so the sentences can be tested without a browser. */
import type { PetroTin } from '@/components/petro-tins/types';
import { formatDate, formatUsd } from '@/lib/format';
import type { Banner, Change } from './banner';
import { debtKind, yearInterest, yearInterestTotal, type DebtBar, type InterestTotal } from './debts';
import type { SixMonths } from './sixMonths';

const month = (m: string, style: 'monthShort' | 'monthLong') => formatDate(`${m}-01`, 'en', { style, timeZone: 'UTC' });
export const shortMonth = (m: string) => month(m, 'monthShort');
export const longMonth = (m: string) => month(m, 'monthLong');

export const plainPercent = (apr: number) => `${(apr * 100).toFixed(2)}%`;
/** $20 or $20.25. */
export const plainUsd = (n: number) => formatUsd(n, { cents: !Number.isInteger(n) });

export function listOf(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** "↓ $40.00 less than Jan" */
export function changeText({ amount, since }: Change): string {
  if (amount === 0) return `Same as ${shortMonth(since)}`;
  return `${amount < 0 ? '↓' : '↑'} ${formatUsd(Math.abs(amount))} ${amount < 0 ? 'less' : 'more'} than ${shortMonth(since)}`;
}

export const leftText = (left: number, current: string) => `${left} ${left === 1 ? 'balance' : 'balances'} left for ${longMonth(current)}`;

/** "Corner Shop added in January, not in the comparison" */
export function addedText(added: Banner['added'], compares: boolean): string[] {
  return added.map((a) => `${a.name} added in ${longMonth(a.month)}${compares && !a.compared ? ', not in the comparison' : ''}`);
}

/** How much of this month's interest is not yet what was charged. */
export function interestNote({ estimated, unknown, of }: InterestTotal): string | null {
  const parts = [
    estimated > 0 && (estimated === of ? (of === 1 ? 'An estimate' : 'All of it is an estimate') : `Includes ${estimated === 1 ? 'an estimate' : 'estimates'} for ${estimated} of ${of}`),
    unknown > 0 && `${unknown} without an interest rate`,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

export function barText(tin: PetroTin, bar: DebtBar): string {
  const by = formatUsd(Math.abs(bar.room));
  if (debtKind(tin) === 'loan') return bar.room < 0 ? `${by} over the original amount` : `${by} paid off`;
  return bar.room < 0 ? `${by} over the max` : `${by} to the max`;
}

const before = (year: string) => String(Number(year) - 1);

/** "Sample Card has charged you $62.40 in 2027 (2 months entered), and $310.00 in 2026." */
export function yearText(tin: PetroTin, year: string): string | null {
  const now = yearInterest(tin, year);
  const last = yearInterest(tin, before(year));
  const said = (y: NonNullable<typeof now>, of: string) =>
    `${formatUsd(y.amount)} in ${of}${y.months ? ` (${y.months} ${y.months === 1 ? 'month' : 'months'} entered)` : ''}`;
  if (now) return `${tin.name} has charged you ${said(now, year)}${last ? `, and ${said(last, before(year))}` : ''}.`;
  return last ? `${tin.name} charged you ${said(last, before(year))}.` : null;
}

/** Every company together. Says how many have a figure, because a total with some missing reads low. */
export function allYearsText(debts: readonly PetroTin[], year: string): string {
  const said = [year, before(year)].flatMap((y) => {
    const t = yearInterestTotal(debts, y);
    return t.from ? [`${formatUsd(t.amount)} in ${y}${t.from < t.of ? ` (${t.from} of ${t.of} entered)` : ''}`] : [];
  });
  return said.length
    ? `All together, you have been charged ${said.join(', and ')} in interest.`
    : 'Enter the interest from your statements to see what each company charges you in a year.';
}

/** "↓ You owe $90 less than in August." */
export function sixMonthsText({ change }: SixMonths): string {
  if (!change) return 'The comparison starts with the second month.';
  if (change.amount === 0) return `You owe the same as in ${longMonth(change.since)}.`;
  const less = change.amount < 0;
  return `${less ? '↓' : '↑'} You owe ${plainUsd(Math.abs(change.amount))} ${less ? 'less' : 'more'} than in ${longMonth(change.since)}.`;
}

/** What the lighter part of a column is: debts that started after the first month drawn. */
export function laterText({ added, change }: SixMonths): string {
  const names = listOf(added.map((a) => `${a.name} (from ${longMonth(a.month)})`));
  return `The lighter part is ${names}.${change ? ` The comparison leaves ${added.length === 1 ? 'it' : 'them'} out.` : ''}`;
}

/** Said only when there is another debt to tell it apart from. */
export function goingUpText(names: readonly string[], of: number): string | null {
  if (!names.length || of < 2) return null;
  return names.length === 1 ? `${names[0]} is the only one going up.` : `${listOf(names)} are going up.`;
}

export function lineChangeText(change: number | null): string {
  if (change === null) return '';
  if (change === 0) return 'No change';
  return change < 0 ? `↓ Down ${plainUsd(-change)}` : `↑ Up ${plainUsd(change)}`;
}
