import { describe, expect, it } from 'vitest';
import { banner } from '@/lib/petro-tins/banner';
import { addedText, allYearsText, barText, changeText, goingUpText, interestNote, laterText, leftText, lineChangeText, sixMonthsText, yearText } from '@/lib/petro-tins/debtText';
import { debtBar, estimateInterest, guessDebtKind, interestIn, interestTotal, joined, monthsBack, owed, pastMonths, paysInFull } from '@/lib/petro-tins/debts';
import { sixMonths } from '@/lib/petro-tins/sixMonths';
import { debt, entry, tin } from './fixtures';

/** The rules for cards and loans (Donnie, Dec 30, 2026). Every name and figure is invented. */
const FEB = '2027-02';

describe('months', () => {
  it('count back across a year', () => {
    expect(monthsBack(FEB, 4)).toEqual(['2027-02', '2027-01', '2026-12', '2026-11']);
    expect(pastMonths('2026-12')).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
  });
});

describe('card or loan', () => {
  it.each([['Sample Student Loan', 'loan'], ['Honda', 'loan'], ['Sample Auto', 'loan'], ['Bluebird Visa', 'card'], ['Carson Store', 'card'], ['Auto Club Card', 'card'], ['Corner Shop', 'card']])(
    'before one is chosen, %s is a %s', (name, kind) => expect(guessDebtKind(name)).toBe(kind));
});

describe('what is owed', () => {
  it('is the last balance typed, and no payment or charge changes it', () => {
    const entries = [entry({ kind: 'payment', amount: 100 }), entry({ kind: 'charge', amount: 40 })];
    expect(owed(debt('Card', { balance: 1, entries }, { '2026-12': 900, '2027-01': 850 }))).toBe(850);
    expect(owed(debt('Card', { balance: 500, entries }))).toBe(500);
  });

  it('a balance of zero counts as a balance', () => {
    expect(owed(debt('Card', { balance: 500 }, { '2026-12': 500, '2027-01': 0 }))).toBe(0);
  });
});

describe('the bar', () => {
  const bar = (kind: 'card' | 'loan', balance: number, creditLimit?: number) => {
    const t = debt('X', { debtKind: kind, balance, creditLimit });
    const b = debtBar(t);
    return b && [b.percent, b.tone, barText(t, b)];
  };
  it.each([
    ['card', 810, 1000, [81, 'fine', '$190.00 to the max']],
    ['card', 900, 1000, [90, 'near', '$100.00 to the max']],
    ['card', 1000, 1000, [100, 'near', '$0.00 to the max']],
    ['card', 1000.01, 1000, [100, 'over', '$0.01 over the max']],
    ['loan', 950, 1000, [95, 'fine', '$50.00 paid off']],
    ['loan', 1200, 1000, [120, 'over', '$200.00 over the original amount']],
  ] as const)('%s, %d of %d', (kind, balance, max, said) => expect(bar(kind, balance, max)).toEqual(said));
  it('needs a max', () => expect(bar('loan', 950)).toBeNull());
});

describe('interest', () => {
  it('is an estimate until the statement figure is typed', () => {
    const card = (charged: number | null) => debt('Card', { apr: 0.24 }, { [FEB]: [1000, charged, 20] });
    expect(interestIn(card(null), FEB, FEB)).toEqual({ amount: 20, kind: 'estimate' });
    expect(interestIn(card(18.37), FEB, FEB)).toEqual({ amount: 18.37, kind: 'charged' });
    expect(interestIn(card(0), FEB, FEB)).toEqual({ amount: 0, kind: 'charged' });
  });

  it('an earlier month keeps the estimate it had, whatever the rate is now', () => {
    expect(interestIn(debt('Card', { apr: 0.3 }, { '2027-01': [1000, null, 20], [FEB]: 900 }), '2027-01', FEB).amount).toBe(20);
  });

  it('a card paid in full has none; a loan has it even with that setting on', () => {
    expect(interestIn(debt('Card', { apr: 0.24, paysInFull: true, balance: 1000 }), FEB, FEB)).toEqual({ amount: 0, kind: 'none' });
    expect(paysInFull(debt('Loan', { debtKind: 'loan', paysInFull: true }))).toBe(false);
    expect(estimateInterest(1000, 0.24, false)).toBe(20);
  });

  it('says how much of the total is a guess', () => {
    const tins = [debt('A', { apr: 0.24, balance: 1000 }), debt('B', { apr: 0.12 }, { [FEB]: [500, 4.1, 5] }), debt('C', { balance: 70 })];
    const total = interestTotal(tins, FEB, FEB);
    expect(total).toEqual({ amount: 24.1, estimated: 1, unknown: 1, of: 3 });
    expect(interestNote(total)).toBe('Includes an estimate for 1 of 3, 1 without an interest rate');
    expect(interestNote(interestTotal(tins.slice(0, 1), FEB, FEB))).toBe('An estimate');
    expect(interestNote(interestTotal(tins.slice(1, 2), FEB, FEB))).toBeNull();
  });

  it('adds up the year for each company and for all of them', () => {
    const a = debt('Bluebird', { yearInterest: { '2026': 310 } }, { '2027-01': [900, 31.2, 30], [FEB]: [850, 31.2, 30] });
    const b = debt('Corner Shop');
    expect(yearText(a, '2027')).toBe('Bluebird has charged you $62.40 in 2027 (2 months entered), and $310.00 in 2026.');
    expect(yearText(b, '2027')).toBeNull();
    expect(allYearsText([a, b], '2027')).toBe('All together, you have been charged $62.40 in 2027 (1 of 2 entered), and $310.00 in 2026 (1 of 2 entered) in interest.');
    expect(allYearsText([b], '2027')).toMatch(/^Enter the interest/);
  });
});

describe('the banner', () => {
  const a = debt('A', { apr: 0.24 }, { '2026-12': [1000, null, 20], '2027-01': [900, 17, 18], [FEB]: [800, null, 16] });
  const b = debt('B', { apr: 0.12 }, { '2026-12': [500, 5, 5], '2027-01': [450, 4.5, 4.5], [FEB]: [475, 4.75, 4.75] });

  it('shows three months and the change from the month before', () => {
    const { debt: d, interest, annual, left, added } = banner([a, b], FEB);
    expect(d.rows.map((r) => r.value)).toEqual([1275, 1350, 1500]);
    expect(changeText(d.change!)).toBe('↓ $75.00 less than Jan');
    expect(interest.rows.map((r) => [r.value, r.about])).toEqual([[20.75, true], [21.5, false], [25, true]]);
    expect(annual.value).toBe(249);
    expect([left, added]).toEqual([0, []]);
  });

  it('starts in December 2026 with one month and no comparison', () => {
    const { debt: d } = banner([debt('A', {}, { '2026-09': 1200, '2026-12': 1000 })], '2026-12');
    expect(d.rows).toEqual([{ month: '2026-12', value: 1000, missing: 0, about: false }]);
    expect(d.change).toBeNull();
  });

  it('a month counts only when every balance is in', () => {
    const { debt: d, left } = banner([a, debt('B', {}, { '2026-12': 500, '2027-01': 450 })], FEB);
    expect(d.value).toBe(1250); // the last balance known
    expect(d.rows[0]).toMatchObject({ value: null, missing: 1 });
    expect(d.change).toBeNull();
    expect(leftText(left, FEB)).toBe('1 balance left for February');
  });

  it('compares with the last full month when one was missed', () => {
    const missed = debt('B', {}, { '2026-12': 500, [FEB]: 400 });
    const { debt: d } = banner([a, missed], FEB);
    expect(d.rows.map((r) => r.value)).toEqual([1200, null, 1500]);
    expect(d.change).toEqual({ amount: -300, since: '2026-12' });
  });

  it('a card added this month is called out and is not counted as owing more', () => {
    const shop = debt('Shop', { createdAt: '2027-02-03 09:00:00' }, { [FEB]: 700 });
    const { debt: d, added } = banner([a, b, shop], FEB);
    expect(d.value).toBe(1975);
    expect(d.change).toEqual({ amount: -75, since: '2027-01' });
    expect(addedText(added, true)).toEqual(['Shop added in February, not in the comparison']);
    const next = banner([a, b, { ...shop, createdAt: '2027-01-03 09:00:00', months: debt('x', {}, { '2027-01': 650, [FEB]: 700 }).months }], FEB);
    expect(next.debt.change).toEqual({ amount: -25, since: '2027-01' });
    expect(addedText(next.added, true)).toEqual(['Shop added in January']);
  });

  it('cash flow counts income and expenses, and more of it is better', () => {
    const home = tin({ entries: [entry({ entryDate: '2027-01-04', kind: 'income', amount: 1000 }), entry({ entryDate: '2027-02-04', kind: 'income', amount: 1000 }), entry({ entryDate: '2027-02-05', amount: 300.1 })] });
    expect(banner([home], FEB).cash).toMatchObject({ value: 699.9, change: { amount: -300.1, since: '2027-01' } });
  });

  it('has nothing to add up without debts', () => {
    expect(banner([], FEB).debt).toEqual({ value: 0, rows: [], change: null });
  });
});

describe('the six-month chart', () => {
  const loan = (name: string, months: Record<string, number | null>) => debt(name, { debtKind: 'loan' }, months);

  it('totals each month and says which way it is going', () => {
    const s = sixMonths([loan('North', { '2026-10': 5000, '2026-11': 4900, '2026-12': 4800 }), loan('South', { '2026-10': 2000, '2026-11': 2010, '2026-12': 2020 })], '2026-12');
    expect(s.columns.map((c) => c.total)).toEqual([null, null, null, 7000, 6910, 6820]);
    expect(sixMonthsText(s)).toBe('↓ You owe $180 less than in October.');
    expect(goingUpText(s.goingUp, 2)).toBe('South is the only one going up.');
    expect(s.lines.map((l) => lineChangeText(l.change))).toEqual(['↓ Down $200', '↑ Up $20']);
  });

  it('leaves a missed month blank and never guesses it', () => {
    const s = sixMonths([loan('North', { '2026-10': 5000, '2026-12': 4800 })], '2026-12');
    expect(s.columns[4]).toEqual({ month: '2026-11', missing: 1, total: null, added: 0 });
    expect(s.lines[0].balances.slice(3)).toEqual([5000, null, 4800]);
  });

  it('a debt that starts later is drawn apart and is not in the comparison', () => {
    const s = sixMonths([loan('North', { '2026-10': 5000, '2026-11': 4900, '2026-12': 4800 }), loan('Car', { '2026-12': 9000 })], '2026-12');
    expect(s.columns.at(-1)).toMatchObject({ total: 13800, added: 9000 });
    expect(s.change).toEqual({ amount: -200, since: '2026-10' });
    expect(laterText(s)).toBe('The lighter part is Car (from December). The comparison leaves it out.');
  });

  it('a first month has no comparison, and one debt alone is not "the only one"', () => {
    expect(sixMonthsText(sixMonths([loan('North', { '2026-12': 1 })], '2026-12'))).toBe('The comparison starts with the second month.');
    expect(goingUpText(['North'], 1)).toBeNull();
  });
});

it("a loan's earlier balances do not put it alone into the banner's months", () => {
  expect(joined(debt('North', {}, { '2026-08': 5000 }))).toBe('2026-12');
});
