/**
 * Records by month, for the Bookkeeping page: the month strip under the completeness bar, the
 * year the page opens on, and whether a year comes before the account's first record.
 *
 * A record is a row of import_transactions (exchange CSVs, and the Bitcoin, Litecoin, Solana,
 * Tron and XPR syncs), transactions (the Ethereum, Polygon and Avalanche sync) or sui_transactions.
 *
 * Pure: no database or server imports, so the page's bundled script uses it too. The queries
 * live in ./recordMonthsQuery.ts.
 */

/** The month a stored timestamp falls in, as 1-12, or null when it does not read as `YYYY-MM…`. */
export function monthOf(value: unknown, year: number): number | null {
	const m = /^(\d{4})-(\d{2})/.exec(String(value ?? ''));
	if (!m || Number(m[1]) !== year) return null;
	const month = Number(m[2]);
	return month >= 1 && month <= 12 ? month : null;
}

/** Twelve counts, January first, from rows of `{ ym: 'YYYY-MM', cnt }` for one year. */
export function monthCounts(rows: ReadonlyArray<{ ym: unknown; cnt: unknown }>, year: number): number[] {
	const counts = new Array<number>(12).fill(0);
	for (const r of rows) {
		const month = monthOf(r.ym, year);
		const n = Number(r.cnt);
		if (month !== null && Number.isFinite(n) && n > 0) counts[month - 1] += n;
	}
	return counts;
}

/** The earliest of the stored timestamps, as given, or null when none reads as a date. */
export function earliestOf(values: readonly unknown[]): string | null {
	let best: string | null = null;
	let bestMs = Infinity;
	for (const v of values) {
		if (v == null || v === '') continue;
		const ms = Date.parse(String(v).replace(' ', 'T').replace(/(T\d{2}:\d{2}:\d{2})$/, '$1Z'));
		if (Number.isFinite(ms) && ms < bestMs) { bestMs = ms; best = String(v); }
	}
	return best;
}

/** True when the account's first record is after `year` ends: that year is before the account's history. */
export function yearBeforeFirstRecord(firstRecordAt: string | null, year: number): boolean {
	if (!firstRecordAt) return false;
	const m = /^(\d{4})/.exec(firstRecordAt);
	return !!m && Number(m[1]) > year;
}

/**
 * The year Bookkeeping opens on: last year when the account has records in it (the year most
 * people close), otherwise this year, so someone who started this year lands on their own records.
 */
export function defaultBookkeepingYear(currentYear: number, lastYearHasRecords: boolean): number {
	return lastYearHasRecords ? currentYear - 1 : currentYear;
}

export type MonthState = 'records' | 'empty' | 'before' | 'future';

/**
 * What each month of the strip shows: records, empty (a gap inside the history), before the
 * first record, or not yet come (this year's later months).
 */
export function monthStates(
	counts: readonly number[],
	year: number,
	firstRecordAt: string | null,
	today: { year: number; month: number },
): MonthState[] {
	const firstYear = firstRecordAt ? Number(firstRecordAt.slice(0, 4)) : NaN;
	const firstMonth = firstRecordAt ? Number(firstRecordAt.slice(5, 7)) : NaN;
	return counts.map((n, i) => {
		const month = i + 1;
		if (year > today.year || (year === today.year && month > today.month)) return 'future';
		if (n > 0) return 'records';
		if (!Number.isFinite(firstYear) || year < firstYear || (year === firstYear && month < firstMonth)) return 'before';
		return 'empty';
	});
}

/** Runs of consecutive 'empty' months, as [from, to] (1-12). */
export function gapRanges(states: readonly MonthState[]): Array<[number, number]> {
	const out: Array<[number, number]> = [];
	let start: number | null = null;
	states.forEach((s, i) => {
		if (s === 'empty') { if (start === null) start = i + 1; }
		else if (start !== null) { out.push([start, i]); start = null; }
	});
	if (start !== null) out.push([start, states.length]);
	return out;
}
