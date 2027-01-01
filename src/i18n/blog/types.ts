/**
 * The shape of one blog article (/blog/<slug>), English only.
 *
 * An article is copy as data, one file per article in this folder, listed in
 * src/lib/blog/articles.ts. src/components/blog/BlogArticlePage.astro renders any BlogArticle.
 * Paragraphs, list items, table cells and FAQ answers are inline markup (src/lib/guides/inline.ts,
 * shared with the guides), so links stay inline and exactly as written.
 *
 * Copied articles keep their text word for word. The guide's rules (US-government-only links,
 * the not-tax-advice line) do not apply here; the blog's own rules are pinned by
 * tests/seo/blog.test.ts.
 *
 * Relative imports only (see src/lib/blog/tools.ts).
 */
import type { BlogToolSlug } from '../../lib/blog/tools';

export type BlogBlock =
	| { kind: 'p'; md: string }
	| { kind: 'ul'; items: string[] }
	| { kind: 'ol'; items: string[] }
	| { kind: 'h3'; text: string }
	/** A table: the head row is plain text, the cells are inline markup. */
	| { kind: 'table'; caption?: string; head: string[]; rows: string[][] }
	/** Questions and answers. Every faq block feeds the article's FAQPage JSON-LD. */
	| { kind: 'faq'; items: BlogFaqItem[] };

export interface BlogFaqItem {
	/** Plain text. */
	q: string;
	/** Inline markup; the JSON-LD carries its plain text. */
	a: string;
}

export interface BlogSection {
	/** The section's anchor, from its heading. */
	id: string;
	h2: string;
	blocks: BlogBlock[];
}

export interface BlogArticle {
	/** The last part of the path: /blog/<slug>. */
	slug: string;
	meta: { title: string; description: string };
	h1: string;
	/** The byline. */
	author: string;
	/** First published anywhere, YYYY-MM-DD. The ranking uses this date only. */
	published: string;
	/** Last checked against its sources and the live product, YYYY-MM-DD. */
	reviewed: string;
	/** Ordered by relevance: the first tag is the main subject. Only tools the article covers. */
	tags: BlogToolSlug[];
	/** Where the article appeared before this site, shown under the byline. url is optional. */
	firstPublished?: { on: 'LinkedIn' | 'Medium'; date: string; url?: string };
	/** Blocks before the first section. */
	intro: BlogBlock[];
	sections: BlogSection[];
}
