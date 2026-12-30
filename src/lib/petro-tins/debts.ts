/**
 * The rules for cards and loans. Pure: no database, no browser.
 *
 * - Only the balance Donnie types counts (Dec 30, 2026). Payments and charges are a record.
 * - The last balance typed in a month is that month's saved balance. A month with none stays blank.
 * - Interest is what the company charged, typed from the statement. Until then it is an estimate,
 *   balance x APR / 12, and is always shown as one.
 */
import type { DebtKind, DebtMonth, PetroTin } from '@/components/petro-tins/types';
import { previousMonth } from './months';

/** The first month balances were saved. Cards have nothing before it. */
export const START_MONTH = '2026-12';
/** The year before interest was typed month by month: its total comes from the statements. */
export const STATEMENT_YEAR = '2026';
/** Months on the charts, this one included. */
export const CHART_MONTHS = 6;

export const cents = (dollars: number) => Math.round(dollars * 100);
export const dollars = (amounts: readonly number[]) => amounts.reduce((sum, n) => sum + cents(n), 0) / 100;

/** This month and the ones before it, newest first. */
export function monthsBack(month: string, count: number): string[] {
  const out = [month];
  while (out.length < count) out.push(previousMonth(out[out.length - 1]));
  return out;
}

/** The earlier months a loan's balances can still be typed into, oldest first. */
export const pastMonths = (current: string) => monthsBack(current, CHART_MONTHS).slice(1).reverse();

const CARD = /card|visa|amex|american express/i;
const LOAN = /loan|mortgage|student|sallie ?mae|navient|nelnet|mohela|aidvantage|heloc|\b(car|auto|truck|vehicle|honda|toyota|ford|chevrolet|chevy|nissan|hyundai|kia|subaru|mazda|jeep|tesla)\b/i;

/** Card or loan, for a debt added before the choice existed. It can be changed under Edit. */
export const guessDebtKind = (name: string): DebtKind => (!CARD.test(name) && LOAN.test(name) ? 'loan' : 'card');

export const debtTins = (tins: readonly PetroTin[]) => tins.filter((t) => t.type === 'debt');
export const debtKind = (tin: PetroTin): DebtKind => tin.debtKind ?? guessDebtKind(tin.name);
/** A card paid off every month is charged no interest. A loan always is. */
export const paysInFull = (tin: PetroTin) => debtKind(tin) === 'card' && tin.paysInFull === true;

const rowOf = (tin: PetroTin, month: string): DebtMonth | undefined => tin.months?.find((m) => m.month === month);
export const balanceIn = (tin: PetroTin, month: string): number | null => rowOf(tin, month)?.balance ?? null;

/** The months that have a balance, oldest first. */
const saved = (tin: PetroTin) => (tin.months ?? []).filter((m) => m.balance !== null).sort((a, b) => (a.month < b.month ? -1 : 1));

/** What is owed now: the last balance typed. */
export const owed = (tin: PetroTin): number => saved(tin).at(-1)?.balance ?? tin.balance ?? 0;

/** Whether any balance was ever typed. */
export const hasBalance = (tin: PetroTin) => tin.balance != null || saved(tin).length > 0;

/** The first month with a balance, or null. */
export const firstMonth = (tin: PetroTin): string | null => saved(tin)[0]?.month ?? null;

/**
 * The month a debt joined the page's totals. Balances typed into earlier months of a loan are for its
 * chart: they do not put that loan alone into a month the cards have nothing for.
 */
export function joined(tin: PetroTin): string {
  return [START_MONTH, (tin.createdAt ?? '').slice(0, 7), firstMonth(tin) ?? ''].reduce((a, b) => (a > b ? a : b));
}

/** A month's interest before the statement comes: balance x APR / 12. Null without a rate. */
export function estimateInterest(balance: number, apr: number | null | undefined, inFull: boolean): number | null {
  if (inFull) return 0;
  return apr == null ? null : cents(balance * apr / 12) / 100;
}

export interface Interest {
  amount: number;
  /** 'none': nothing to charge, because it is paid in full or nothing is owed. 'unknown': there is no interest rate to work it out with. */
  kind: 'charged' | 'estimate' | 'none' | 'unknown';
}

/** The interest for one month. An earlier month keeps the estimate it had. */
export function interestIn(tin: PetroTin, month: string, current: string): Interest {
  const row = rowOf(tin, month);
  if (row?.interestCharged != null) return { amount: row.interestCharged, kind: 'charged' };
  const estimate = month === current ? estimateInterest(owed(tin), tin.apr, paysInFull(tin)) : row?.interestEstimate ?? null;
  if (estimate === null) return { amount: 0, kind: 'unknown' };
  return { amount: estimate, kind: estimate === 0 ? 'none' : 'estimate' };
}

export interface InterestTotal { amount: number; estimated: number; unknown: number; of: number }

export function interestTotal(tins: readonly PetroTin[], month: string, current: string): InterestTotal {
  const all = tins.map((t) => interestIn(t, month, current));
  return {
    amount: dollars(all.map((i) => i.amount)),
    estimated: all.filter((i) => i.kind === 'estimate').length,
    unknown: all.filter((i) => i.kind === 'unknown').length,
    of: all.length,
  };
}

export interface DebtBar {
  max: number;
  percent: number;
  tone: 'fine' | 'near' | 'over';
  /** Dollars to the max; below zero, dollars over it. */
  room: number;
}

/** How far the balance is to the max: a card's credit limit, a loan's original amount. Null without one. */
export function debtBar(tin: PetroTin): DebtBar | null {
  const max = tin.creditLimit ?? 0;
  if (max <= 0) return null;
  const room = (cents(max) - cents(owed(tin))) / 100;
  const percent = Math.round((owed(tin) / max) * 100);
  return { max, percent, room, tone: room < 0 ? 'over' : debtKind(tin) === 'card' && percent >= 90 ? 'near' : 'fine' };
}

export interface YearInterest {
  amount: number;
  /** Months added up; null when the year's own total was typed. */
  months: number | null;
}

/** What a company charged in a year: the total typed from its statements, or the months typed so far. */
export function yearInterest(tin: PetroTin, year: string): YearInterest | null {
  const typed = tin.yearInterest?.[year];
  if (typed != null) return { amount: typed, months: null };
  const charged = (tin.months ?? []).flatMap((m) => (m.month.startsWith(year) && m.interestCharged !== null ? [m.interestCharged] : []));
  return charged.length ? { amount: dollars(charged), months: charged.length } : null;
}

/** Every company together, and how many of them have a figure for that year. */
export function yearInterestTotal(tins: readonly PetroTin[], year: string): { amount: number; from: number; of: number } {
  const years = tins.flatMap((t) => yearInterest(t, year) ?? []);
  return { amount: dollars(years.map((y) => y.amount)), from: years.length, of: tins.length };
}
