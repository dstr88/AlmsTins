/**
 * What the "Deleted" list says about each thing: its name, and a line on what it was. Written once,
 * when it is deleted, so the list never has to open the copy. Pure.
 */
import { formatDate, formatUsd } from '@/lib/format';

export type DeletedKind = 'sheet' | 'person' | 'row' | 'register' | 'slush' | 'card' | 'business' | 'entry' | 'shared_card' | 'receipt';

export interface DeletedText { name: string; detail: string }

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? formatDate(d.slice(0, 10), 'en', { style: 'medium', timeZone: 'UTC' }) : d);
const named = (name: string | null | undefined, fallback: string) => (name ?? '').trim() || fallback;

export const sheetText = (name: string, people: readonly string[], rows: number): DeletedText => ({
  name: named(name, 'Shared sheet'),
  detail: `Shared sheet: ${[...people, count(rows, 'row')].join(', ')}`,
});

export const personText = (name: string, sheet: string, rows: number): DeletedText => ({
  name: named(name, 'Person'),
  detail: `On ${sheet}: ${count(rows, 'row')}`,
});

export const rowText = (name: string, amount: number, sheet: string, person: string | null): DeletedText => ({
  name: `${named(name, 'Row')}, ${formatUsd(amount)}`,
  detail: person ? `${person}'s row on ${sheet}` : `Row on ${sheet}`,
});

export interface TinFacts { type: string; isSlush: boolean; name: string; balance: number | null; entries: number }

export function tinKind(t: Pick<TinFacts, 'type' | 'isSlush'>): DeletedKind {
  return t.isSlush ? 'slush' : t.type === 'budget' ? 'register' : t.type === 'business' ? 'business' : 'card';
}

export function tinText(t: TinFacts): DeletedText {
  const entries = count(t.entries, 'entry', 'entries');
  const what = { slush: 'Slush fund', register: 'Bills and register', business: 'Business', card: 'Card or loan' }[tinKind(t) as 'card'];
  return { name: named(t.name, what), detail: tinKind(t) === 'card' ? `${what}: ${formatUsd(t.balance ?? 0)} balance, ${entries}` : `${what}: ${entries}` };
}

export interface EntryFacts { kind: string; amount: number; description: string | null; entryDate: string; isDefault: boolean; checked: boolean }

export function entryText(e: EntryFacts, tin: Pick<TinFacts, 'type' | 'isSlush' | 'name'>): DeletedText {
  const where = tinKind(tin);
  let detail: string;
  if (where === 'card') detail = `${e.kind === 'payment' ? 'Payment' : 'Charge'} on ${tin.name}, ${day(e.entryDate)}`;
  else if (where !== 'register') detail = `${tin.name}, ${day(e.entryDate)}`;
  else if (e.kind === 'income') detail = `Deposit, ${day(e.entryDate)}${e.isDefault ? ', repeats monthly' : ''}`;
  else if (e.isDefault) detail = `Bill for ${formatDate(`${e.entryDate.slice(0, 7)}-01`, 'en', { style: 'monthYearLong', timeZone: 'UTC' })}${e.checked ? ', paid' : ''}`;
  else detail = `Register line, ${day(e.entryDate)}`;
  return { name: `${named(e.description, 'No description')}, ${formatUsd(e.amount)}`, detail };
}

export const sharedCardText = (description: string, amount: number): DeletedText => ({
  name: `${named(description, 'No description')}, ${formatUsd(amount)}`,
  detail: 'Shared card expense',
});

export const receiptText = (description: string | null, amount: number, date: string, photo: boolean): DeletedText => ({
  name: `${named(description, 'Receipt')}, ${formatUsd(amount)}`,
  detail: `Receipt, ${day(date)}${photo ? ', with its photo' : ''}`,
});
