/**
 * The tools an article can be tagged with, in the order the blog's tool bar shows them.
 *
 * One list, so a tag can't be misspelled: an article's tags are BlogToolSlug values, and each
 * tool's list page lives at /blog/<slug>. Adding a tool is one line here. A tool is shown in the
 * bar, and its page answers, only once at least one article carries its tag (toolsWithArticles).
 *
 * Relative imports only in src/lib/blog and src/i18n/blog: astro.config.mjs imports this chain
 * for the sitemap, before the "@/" alias exists.
 */

export const BLOG_TOOLS = [
	{ slug: 'checker', name: 'Checker' },
	{ slug: 'wallet-watcher', name: 'Wallet Watcher' },
	{ slug: 'verify', name: 'Verify' },
	{ slug: 'agentics', name: 'Agentics' },
	{ slug: 'receivables', name: 'Receivables' },
] as const;

export type BlogTool = (typeof BLOG_TOOLS)[number];
export type BlogToolSlug = BlogTool['slug'];

export function blogTool(slug: string): BlogTool | undefined {
	return BLOG_TOOLS.find((t) => t.slug === slug);
}

/** The tools that at least one article is tagged with, in tool-bar order. */
export function toolsWithArticles(articles: readonly { tags: readonly string[] }[]): BlogTool[] {
	const used = new Set(articles.flatMap((a) => a.tags));
	return BLOG_TOOLS.filter((t) => used.has(t.slug));
}
