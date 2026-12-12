/**
 * The order of a blog list (decided by Donnie, Dec 10, 2026).
 *
 * "Recent" means first published within the last 12 months, counted back from the day the page
 * is viewed: on or after the same calendar day one year earlier. A later review date never moves
 * an article. Each list comes back in two parts, recent and older; the page puts an
 * "Older posts" divider between them.
 *
 * A tool's list (/blog/<tool>): articles whose first tag is the tool, newest first; then those
 * with it as the second tag, newest first; then the third, and so on. Older articles follow,
 * ranked the same way. An article without the tool's tag is left out.
 *
 * All (/blog): every article, newest first, with the same split.
 *
 * Ties on the same date fall back to the slug, so the order never depends on file order.
 * Pure: no clock of its own, the caller passes today.
 */

export interface Rankable {
	slug: string;
	/** First published, YYYY-MM-DD. */
	published: string;
	/** Ordered by relevance: the first tag is the article's main subject. */
	tags: readonly string[];
}

export interface RankedList<T> {
	recent: T[];
	older: T[];
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Today as YYYY-MM-DD (UTC), for the ranking. */
export function isoDay(d: Date): string {
	return d.toISOString().slice(0, 10);
}

/** The first day that still counts as recent: the same calendar day one year before today. */
export function recentCutoff(today: string): string {
	if (!ISO_DAY.test(today)) throw new Error(`blog rank: bad date "${today}"`);
	const d = new Date(`${today}T00:00:00Z`);
	d.setUTCFullYear(d.getUTCFullYear() - 1);
	return isoDay(d);
}

export function isRecent(published: string, today: string): boolean {
	if (!ISO_DAY.test(published)) throw new Error(`blog rank: bad date "${published}"`);
	return published >= recentCutoff(today);
}

function newestFirst(a: Rankable, b: Rankable): number {
	if (a.published !== b.published) return a.published < b.published ? 1 : -1;
	return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

function split<T extends Rankable>(articles: readonly T[], today: string): RankedList<T> {
	const recent: T[] = [];
	const older: T[] = [];
	for (const a of articles) (isRecent(a.published, today) ? recent : older).push(a);
	return { recent, older };
}

/** Every article by first-published date, newest first. */
export function rankAll<T extends Rankable>(articles: readonly T[], today: string): RankedList<T> {
	const { recent, older } = split(articles, today);
	return { recent: [...recent].sort(newestFirst), older: [...older].sort(newestFirst) };
}

/** A tool's list: by the tool's position in each article's tags, then newest first. */
export function rankForTool<T extends Rankable>(articles: readonly T[], tool: string, today: string): RankedList<T> {
	const tagged = articles.filter((a) => a.tags.includes(tool));
	const byTag = (a: T, b: T) => a.tags.indexOf(tool) - b.tags.indexOf(tool) || newestFirst(a, b);
	const { recent, older } = split(tagged, today);
	return { recent: [...recent].sort(byTag), older: [...older].sort(byTag) };
}
