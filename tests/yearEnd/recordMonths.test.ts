import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
	monthOf, monthCounts, earliestOf, yearBeforeFirstRecord, defaultBookkeepingYear, monthStates, gapRanges,
} from '@/lib/yearEnd/recordMonths';

describe('records by month', () => {
	it('reads the month of either stored format, only for the asked year', () => {
		expect(monthOf('2026-09-17 16:01:33', 2026)).toBe(9);
		expect(monthOf('2026-09-17T21:01:33.000Z', 2026)).toBe(9);
		expect(monthOf('2025-09-17', 2026)).toBeNull();
		expect(monthOf('garbage', 2026)).toBeNull();
	});

	it('adds the counts of every table month by month', () => {
		const c = monthCounts([{ ym: '2026-09', cnt: 3 }, { ym: '2026-09', cnt: '2' }, { ym: '2026-12', cnt: 1 }, { ym: '2025-09', cnt: 9 }], 2026);
		expect(c).toHaveLength(12);
		expect(c[8]).toBe(5);
		expect(c[11]).toBe(1);
		expect(c.reduce((a, b) => a + b, 0)).toBe(6);
	});

	it('finds the earliest record across tables and formats', () => {
		expect(earliestOf([null, '2026-09-17 16:01:33', '2026-03-02T10:00:00.000Z', ''])).toBe('2026-03-02T10:00:00.000Z');
		expect(earliestOf([null, undefined])).toBeNull();
	});
});

describe('B: a year before the first record is not a gap', () => {
	it('is before the history only when the first record is after the year ends', () => {
		expect(yearBeforeFirstRecord('2026-09-17 16:01:33', 2025)).toBe(true);
		expect(yearBeforeFirstRecord('2026-09-17 16:01:33', 2026)).toBe(false);
		expect(yearBeforeFirstRecord('2024-01-01', 2025)).toBe(false);
		expect(yearBeforeFirstRecord(null, 2025)).toBe(false);
	});

	it('the endpoint marks that year not applicable with full marks', () => {
		const src = readFileSync('src/pages/api/yearEnd/completeness.ts', 'utf8');
		expect(src).toContain('yearBeforeFirstRecord(firstRecordAt, year)');
		expect(src).toMatch(/beforeHistory \? \{[\s\S]*?score: PILLAR_MAX[\s\S]*?status: 'na'[\s\S]*?issueCount: 0/);
	});
});

describe('A: the year Bookkeeping opens on', () => {
	it('is last year when it has records, otherwise this year', () => {
		expect(defaultBookkeepingYear(2026, true)).toBe(2025);
		expect(defaultBookkeepingYear(2026, false)).toBe(2026);
	});
	it('the page asks whether last year has records', () => {
		const src = readFileSync('src/pages/dashboard/bookkeeping.astro', 'utf8');
		expect(src).toContain('defaultBookkeepingYear(currentYear, await yearHasRecords(tenantId, currentYear - 1))');
	});
});

describe('the month strip', () => {
	const today = { year: 2026, month: 12 };
	it('shows a year before the history as empty of expectations, not as gaps', () => {
		const s = monthStates(new Array(12).fill(0), 2025, '2026-09-17 16:01:33', today);
		expect(s.every((x) => x === 'before')).toBe(true);
		expect(gapRanges(s)).toEqual([]);
	});
	it('marks the months before the first record, the records, and the gaps after it', () => {
		const counts = [0, 0, 0, 0, 0, 0, 0, 0, 14, 0, 0, 3];
		const s = monthStates(counts, 2026, '2026-09-17 16:01:33', today);
		expect(s.slice(0, 8).every((x) => x === 'before')).toBe(true);
		expect(s[8]).toBe('records');
		expect(s[9]).toBe('empty');
		expect(s[10]).toBe('empty');
		expect(gapRanges(s)).toEqual([[10, 11]]);
	});
	it('does not call months not yet come a gap', () => {
		const s = monthStates([5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 2026, '2026-01-02', { year: 2026, month: 3 });
		expect(s.slice(0, 3)).toEqual(['records', 'empty', 'empty']);
		expect(s.slice(3).every((x) => x === 'future')).toBe(true);
		expect(gapRanges(s)).toEqual([[2, 3]]);
	});
	it('the strings exist in every language', () => {
		const src = readFileSync('src/i18n/dashboard/bookkeeping.ts', 'utf8');
		for (const key of ['recordMonthsLabel', 'recordsStartIn', 'recordsNone', 'recordsGap', 'recordsMonthTip', 'recordsMonthTipOne', 'recordsFirst']) {
			expect(src.match(new RegExp(`\\n  ${key}: ['"]`, 'g'))?.length, key).toBe(3);
		}
	});
	it('uses only design tokens for colour', () => {
		const css = readFileSync('src/components/dashboard/recordMonths.css', 'utf8');
		expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
	});
});
