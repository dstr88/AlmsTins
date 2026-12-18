import { describe, it, expect } from 'vitest';
import { buildRegister, readAmount, registerTins } from '@/lib/petro-tins/register';
import { isPastOrToday, localDay, paidOnDay } from '@/lib/petro-tins/months';
import { entry, tin } from './fixtures';

/** The register's balance: it starts over at each deposit (Donnie's rule). Invented figures. */
const TODAY = '2026-12-18';
const income = (day: string, amount: number, over = {}) =>
  entry({ kind: 'income', isDefault: false, entryDate: day, amount, description: 'Paycheck', ...over });
const spent = (day: string, amount: number, over = {}) =>
  entry({ kind: 'expense', isDefault: false, checked: true, entryDate: day, amount, ...over });
const bill = (paidOn: string | null, amount: number, over = {}) =>
  entry({ kind: 'expense', checked: paidOn !== null, paidOn, amount, ...over });
const balances = (entries: ReturnType<typeof entry>[]) => buildRegister(entries, TODAY).rows.map((r) => r.balance);

describe('the balance', () => {
  it('starts over at each deposit, and the deposit says what was left before it', () => {
    const { rows, balance } = buildRegister([
      income('2026-12-01', 3000), bill('2026-12-02', 1000), bill('2026-12-05', 120),
      income('2026-12-15', 1500), spent('2026-12-16', 90),
    ], TODAY);
    expect(rows.map((r) => r.balance)).toEqual([3000, 2000, 1880, 1500, 1410]);
    expect(rows.map((r) => r.leftBefore)).toEqual([null, null, null, 1880, null]);
    expect(rows.map((r) => r.startsOver)).toEqual([true, false, false, true, false]);
    expect(balance).toBe(1410);
  });

  it('goes below zero, and a deposit says so', () => {
    const { rows } = buildRegister([income('2026-12-01', 100), spent('2026-12-02', 130), income('2026-12-03', 50)], TODAY);
    expect(rows.map((r) => r.balance)).toEqual([100, -30, 50]);
    expect(rows[2].leftBefore).toBe(-30);
  });

  it('a payback on a shared sheet adds to it, with no new start', () => {
    const { rows } = buildRegister([income('2026-12-01', 500), income('2026-12-04', 40, { isPayback: true })], TODAY);
    expect(rows[1]).toMatchObject({ balance: 540, startsOver: false, leftBefore: null, removable: false });
  });

  it('a deposit just entered is the bottom line and the balance is its amount, after a day of checking bills', () => {
    const before = [
      income('2026-12-01', 3000, { createdAt: '2026-12-01 09:00:00' }),
      bill('2026-12-18', 1000), // checked before the moment was kept
      bill('2026-12-18', 120, { paidAt: '2026-12-18 15:00:00.000' }), bill('2026-12-18', 60, { paidAt: '2026-12-18 15:01:00.000' }),
    ];
    const { rows, balance } = buildRegister([...before, income(TODAY, 1500, { id: 'new', createdAt: '2026-12-18 17:30:00' })], TODAY);
    expect(rows.at(-1)).toMatchObject({ entry: { id: 'new' }, balance: 1500, leftBefore: 1820, startsOver: true });
    expect(balance).toBe(1500);
  });

  it('also when it carries an earlier date: the line keeps its date and stays at the bottom', () => {
    const { rows, balance } = buildRegister([
      bill('2026-12-17', 80, { paidAt: '2026-12-17 12:00:00.000' }), income('2026-12-15', 1500, { createdAt: '2026-12-18 17:30:00' }),
    ], TODAY);
    expect(rows.at(-1)).toMatchObject({ date: '2026-12-15', balance: 1500 });
    expect(balance).toBe(1500);
  });

  it('what is checked or bought after the deposit comes out of it, on the same day too', () => {
    expect(balances([
      spent(TODAY, 25, { createdAt: '2026-12-18 18:00:00' }), bill(TODAY, 100, { paidAt: '2026-12-18 17:45:00.250' }),
      income(TODAY, 1500, { createdAt: '2026-12-18 17:30:00' }),
    ])).toEqual([1500, 1400, 1375]);
  });

  it('lines with nothing to tell them apart keep their places, however the server sends them', () => {
    const same = ['c', 'a', 'b'].map((id) => bill(TODAY, 10, { id, createdAt: '2026-12-01 00:00:10' }));
    const ids = (list: typeof same) => buildRegister(list, TODAY).rows.map((r) => r.entry.id);
    expect(ids(same)).toEqual(ids([...same].reverse()));
  });

  it('income typed ahead takes its place on its own day', () => {
    expect(balances([income('2026-12-15', 900, { createdAt: '2026-12-01 09:00:00' }), bill('2026-12-10', 40, { paidAt: '2026-12-10 09:00:00.000' })])).toEqual([-40, 900]);
  });

  it('runs on from one month into the next', () => {
    expect(balances([income('2026-11-28', 800), bill('2026-12-03', 300)])).toEqual([800, 500]);
  });

  it('counts in cents', () => {
    expect(balances([income('2026-12-01', 0.3), spent('2026-12-02', 0.1), spent('2026-12-02', 0.2)])).toEqual([0.3, 0.2, 0]);
  });

  it('a line of 0 changes nothing: a deposit of 0 would wipe the balance', () => {
    expect(balances([income('2026-12-01', 100), income('2026-12-02', 0)])).toEqual([100]);
  });
});

describe('when an entry counts', () => {
  it('a bill: once it is paid, on the day it was paid', () => {
    const { rows } = buildRegister([bill(null, 70), bill('2026-12-09', 80)], TODAY);
    expect(rows.map((r) => [r.date, r.change])).toEqual([['2026-12-09', -80]]);
  });

  it('a bill paid before that day was kept: on its own date', () => {
    expect(buildRegister([entry({ checked: true, entryDate: '2026-11-05' })], TODAY).rows[0].date).toBe('2026-11-05');
  });

  it('income dated ahead waits for its day', () => {
    expect(buildRegister([income('2026-12-20', 900)], TODAY).rows).toEqual([]);
  });

  it('repeating income copied into the month waits until it is checked', () => {
    const copy = income('2026-12-01', 900, { id: 'copy-abc', isDefault: true });
    expect(buildRegister([copy], TODAY)).toMatchObject({ rows: [], expected: [{ id: 'copy-abc' }] });
    const { rows, expected } = buildRegister([{ ...copy, checked: true, paidOn: '2026-12-04' }], TODAY);
    expect(rows.map((r) => r.date)).toEqual(['2026-12-04']);
    expect(expected).toEqual([]);
  });

  it('next month\'s copies are not expected yet', () => {
    expect(buildRegister([income('2027-01-01', 900, { id: 'copy-x' })], TODAY).expected).toEqual([]);
  });

  it('only one-time lines can be deleted here: a bill is unchecked instead', () => {
    const { rows } = buildRegister([income('2026-12-01', 5), bill('2026-12-02', 5), spent('2026-12-03', 5)], TODAY);
    expect(rows.map((r) => r.removable)).toEqual([true, false, true]);
  });
});

it('the slush fund and cards are not registers', () => {
  expect(registerTins([tin({}), tin({ id: 's', isSlush: true }), tin({ id: 'c', type: 'debt' })]).map((t) => t.id)).toEqual(['home']);
});

it('reads an amount as it is typed, and refuses the rest', () => {
  expect(['84.5', '$1,234.56', ' .99 ', '0'].map(readAmount)).toEqual([84.5, 1234.56, 0.99, 0]);
  expect(['', '-5', '1.2.3', 'ten', '.', '5e3'].map(readAmount)).toEqual([null, null, null, null, null, null]);
});

describe('days', () => {
  const now = new Date('2026-12-19T02:00:00Z');

  it('the page never sends a day the server has not reached', () => {
    expect(localDay(now) <= '2026-12-19').toBe(true);
  });

  it('the day a bill was paid is the reader\'s own, when it is today or yesterday for the server', () => {
    expect(paidOnDay('2026-12-18', now)).toBe('2026-12-18');
    expect(['2026-12-20', '2026-01-01', 'yesterday', null, 5].map((d) => paidOnDay(d, now))).toEqual(Array(5).fill('2026-12-19'));
  });

  it('a one-time line is never dated ahead', () => {
    expect(['2026-12-19', '2026-10-02', '2026-12-20', '2026-13-40', ''].map((d) => isPastOrToday(d, now))).toEqual([true, true, false, false, false]);
  });
});
