import { describe, it, expect } from 'vitest';
import { isRecent, rankAll, rankForTool, recentCutoff, isoDay, readNext } from '../../src/lib/blog/rank';
import { toolsWithArticles, BLOG_TOOLS } from '../../src/lib/blog/tools';

/**
 * The blog's ranking rule (decided Dec 10, 2026), one test per rule: tag position, newest first
 * within a position, the 12-month boundary by first-published date, untagged articles left out,
 * and the All view.
 */

const TODAY = '2026-12-10';
const a = (slug: string, published: string, ...tags: string[]) => ({ slug, published, tags });
const slugs = (xs: { slug: string }[]) => xs.map((x) => x.slug);

describe('recent: first published within the last 12 months of the request date', () => {
	it('the cutoff is the same calendar day one year earlier, and it counts as recent', () => {
		expect(recentCutoff(TODAY)).toBe('2025-12-10');
		expect(isRecent('2025-12-10', TODAY)).toBe(true);
		expect(isRecent('2025-12-09', TODAY)).toBe(false);
		expect(isRecent(TODAY, TODAY)).toBe(true);
	});

	it('handles a leap day', () => {
		expect(recentCutoff('2028-02-29')).toBe('2027-03-01');
	});

	it('the split moves with the request date', () => {
		const list = [a('x', '2026-01-15', 'verify')];
		expect(slugs(rankAll(list, '2026-12-10').recent)).toEqual(['x']);
		expect(slugs(rankAll(list, '2027-01-16').older)).toEqual(['x']);
	});

	it('rejects a malformed date instead of guessing', () => {
		expect(() => isRecent('Nov 6, 2026', TODAY)).toThrow(/bad date/);
		expect(() => recentCutoff('2026-12')).toThrow(/bad date/);
	});

	it('isoDay is the UTC calendar day', () => {
		expect(isoDay(new Date('2026-12-10T23:30:00Z'))).toBe('2026-12-10');
	});
});

describe('a tool page', () => {
	const list = [
		a('second-new', '2026-12-01', 'checker', 'agentics'),
		a('first-old', '2026-03-01', 'agentics'),
		a('third', '2026-12-05', 'checker', 'verify', 'agentics'),
		a('first-new', '2026-11-01', 'agentics', 'verify'),
		a('untagged', '2026-12-09', 'checker'),
		a('older-second', '2024-01-01', 'verify', 'agentics'),
		a('older-first', '2023-01-01', 'agentics'),
		a('older-first-newer', '2025-06-01', 'agentics'),
	];

	it('ranks by tag position: first tag, then second, then third', () => {
		expect(slugs(rankForTool(list, 'agentics', TODAY).recent)).toEqual(['first-new', 'first-old', 'second-new', 'third']);
	});

	it('within one position, newest first', () => {
		const same = [a('old', '2026-01-01', 'verify'), a('new', '2026-06-01', 'verify'), a('mid', '2026-03-01', 'verify')];
		expect(slugs(rankForTool(same, 'verify', TODAY).recent)).toEqual(['new', 'mid', 'old']);
	});

	it('older articles follow, ranked the same way', () => {
		expect(slugs(rankForTool(list, 'agentics', TODAY).older)).toEqual(['older-first-newer', 'older-first', 'older-second']);
	});

	it('leaves out articles without the tool tag', () => {
		const r = rankForTool(list, 'agentics', TODAY);
		expect([...slugs(r.recent), ...slugs(r.older)]).not.toContain('untagged');
		expect(rankForTool(list, 'receivables', TODAY)).toEqual({ recent: [], older: [] });
	});

	it('breaks a same-day tie by slug, so file order never matters', () => {
		const tie = [a('b', '2026-12-01', 'verify'), a('a', '2026-12-01', 'verify')];
		expect(slugs(rankForTool(tie, 'verify', TODAY).recent)).toEqual(['a', 'b']);
		expect(slugs(rankForTool([...tie].reverse(), 'verify', TODAY).recent)).toEqual(['a', 'b']);
	});

	it('does not change its input', () => {
		const copy = JSON.parse(JSON.stringify(list));
		rankForTool(list, 'agentics', TODAY);
		expect(list).toEqual(copy);
	});
});

describe('All', () => {
	it('lists every article by first-published date, newest first, whatever its tags', () => {
		const list = [a('b', '2026-11-30', 'receivables'), a('c', '2025-01-01', 'verify'), a('a', '2026-12-09', 'checker', 'verify')];
		const r = rankAll(list, TODAY);
		expect(slugs(r.recent)).toEqual(['a', 'b']);
		expect(slugs(r.older)).toEqual(['c']);
	});
});

describe('read next', () => {
	const cur = a('cur', '2026-12-26', 'checker', 'verify');
	const list = [
		cur,
		a('none-new', '2026-12-25', 'receivables'),
		a('second-tag', '2026-12-24', 'verify'),
		a('main-old', '2025-01-01', 'checker'),
		a('main-new', '2026-12-01', 'checker'),
		a('none-old', '2026-11-06', 'receivables'),
	];

	it('closest subject first, then newest, and never the article itself', () => {
		expect(slugs(readNext(list, cur, 9))).toEqual(['main-new', 'main-old', 'second-tag', 'none-new', 'none-old']);
	});

	it('stops at three, copes with an only article, and leaves the input alone', () => {
		const copy = [...list];
		expect(readNext(list, cur)).toHaveLength(3);
		expect(readNext([cur], cur)).toEqual([]);
		expect(list).toEqual(copy);
	});
});

describe('tools shown', () => {
	it('only tools with at least one article, in tool-bar order', () => {
		const shown = toolsWithArticles([a('x', TODAY, 'receivables', 'checker')]);
		expect(shown.map((t) => t.slug)).toEqual(['checker', 'receivables']);
		expect(toolsWithArticles([])).toEqual([]);
	});

	it('the five tools and their slugs', () => {
		expect(BLOG_TOOLS.map((t) => t.slug)).toEqual(['checker', 'wallet-watcher', 'verify', 'agentics', 'receivables']);
	});
});
