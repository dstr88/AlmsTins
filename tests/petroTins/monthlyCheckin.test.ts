import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { billRows, cardPaymentRows, finishesMonth, monthSurplus } from '@/lib/petro-tins/checkin';
import { monthOf, previousMonth } from '@/lib/petro-tins/months';
import { dueTin, entry, tin } from './fixtures';

/**
 * The Monthly Bills Check-In. Its boxes could not be checked: the server copies last month's bills
 * into each new month, the check-in took "has an entry this month" to mean "already logged", and
 * locked every row. The boxes were also never connected to a save. Every figure here is invented.
 */
const MONTH = '2026-12';

describe('months', () => {
  it('counts in UTC and crosses a year', () => {
    expect(monthOf(new Date('2026-12-31T23:59:00Z'))).toBe('2026-12');
    expect(monthOf(new Date('2026-12-31T12:00:00Z'), 1)).toBe('2027-01');
    expect(monthOf(new Date('2027-01-31T12:00:00Z'), 1)).toBe('2027-02');
    expect(previousMonth('2027-01')).toBe('2026-12');
  });
});

describe('bills', () => {
  it('a bill the server copied into this month is listed, and is not paid', () => {
    const home = dueTin();
    const rows = billRows([home], MONTH);
    expect(rows.map((r) => [r.entry.description, r.entry.checked])).toEqual([['Rent', false], ['Electric', false]]);
  });

  it('leaves out income, other months, cards and the slush fund', () => {
    const home = tin({ entries: [entry({ kind: 'income' }), entry({ entryDate: '2026-11-01' }), entry({ id: 'x' })] });
    const slush = tin({ id: 's', isSlush: true, entries: [entry({})] });
    const card = tin({ id: 'c', type: 'debt', entries: [entry({})] });
    expect(billRows([home, slush, card], MONTH).map((r) => r.entry.id)).toEqual(['x']);
  });

  it('two bills with the same name stay two lines', () => {
    const home = tin({ entries: [entry({ id: 'a', description: 'Insurance' }), entry({ id: 'b', description: 'Insurance' })] });
    expect(billRows([home], MONTH)).toHaveLength(2);
  });
});

describe('the last bill of the month', () => {
  it('is the one that leaves none open', () => {
    const home = dueTin();
    expect(finishesMonth(home, 'rent', MONTH)).toBe(false);
    home.entries.find((e) => e.id === 'electric')!.checked = true;
    expect(finishesMonth(home, 'rent', MONTH)).toBe(true);
  });

  it('an unpaid bill from an earlier month does not finish this one', () => {
    const home = tin({ entries: [entry({ id: 'old', entryDate: '2026-11-01' }), entry({ id: 'now', checked: true })] });
    expect(finishesMonth(home, 'old', MONTH)).toBe(false);
  });

  it('the surplus is this month only', () => {
    const home = tin({
      entries: [
        entry({ kind: 'income', amount: 900 }), entry({ amount: 250 }),
        entry({ kind: 'income', amount: 5000, entryDate: '2026-11-01' }),
      ],
    });
    expect(monthSurplus(home, MONTH)).toBe(650);
  });
});

describe('card payments', () => {
  const card = (entries: ReturnType<typeof entry>[]) => tin({ id: 'c', type: 'debt', name: 'Sample Card', entries });

  it('offers last month\'s payment until this month has one', () => {
    const last = entry({ kind: 'payment', amount: 75, description: 'Card payment', entryDate: '2026-11-12' });
    expect(cardPaymentRows([card([last])], MONTH)).toMatchObject([{ description: 'Card payment', amount: 75, logged: false }]);
    const now = entry({ kind: 'payment', amount: 80, description: 'card payment ', entryDate: '2026-12-10' });
    expect(cardPaymentRows([card([last, now])], MONTH)).toMatchObject([{ logged: true }]);
  });

  it('a charge with the same name does not count as the payment', () => {
    const last = entry({ kind: 'payment', description: 'Sample', entryDate: '2026-11-12' });
    const charge = entry({ kind: 'charge', description: 'Sample', entryDate: '2026-12-02' });
    expect(cardPaymentRows([card([last, charge])], MONTH)).toMatchObject([{ logged: false }]);
  });
});

const read = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');

describe('the check-in on the page', () => {
  const page = read('src/pages/dashboard/petro-tins.astro');
  const tsx = read('src/components/petro-tins/MonthlyCheckin.tsx');
  const css = read('src/components/petro-tins/MonthlyCheckin.css');

  it('is the component, and the page has no second copy of it', () => {
    expect(page).toContain('<MonthlyCheckin client:load />');
    expect(page).not.toMatch(/dt-monthly-(panel|body|row)|buildMonthlyCheckin|dt-mrow/);
  });

  it('never locks a line', () => {
    expect(css).not.toContain('pointer-events');
  });

  it('a box shows the paid mark and saves it', () => {
    expect(tsx).toContain('checked={row.entry.checked} onChange={(e) => setPaid(row, e.target.checked)}');
    expect(tsx).toContain('markPaid(tin, entry.id, paid, month)');
  });

  it('every write reports a refusal, shown as an alert', () => {
    expect(tsx).not.toMatch(/\bfetch\(/);
    expect(tsx).toContain('role="alert"');
  });

  it('uses design tokens only', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });

  it('the banner follows every load of the tins', () => {
    expect(page).toContain("window.addEventListener('petro-tins-loaded'");
  });
});
