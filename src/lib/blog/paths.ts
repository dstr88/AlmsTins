/**
 * Blog addresses. Every blog page is known by https://almstins.com + its path, no trailing slash
 * (the repo's canonical convention, src/lib/seo/canonical.mjs).
 *
 * Relative imports only (see ./tools.ts).
 */
import { BLOG_ARTICLES, blogToolsShown } from './articles';

export const BLOG_PATH = '/blog';
export const BLOG_RSS_PATH = '/blog/rss.xml';
export const SITE_ORIGIN = 'https://almstins.com';

export const blogArticlePath = (slug: string) => `${BLOG_PATH}/${slug}`;
export const blogToolPath = (slug: string) => `${BLOG_PATH}/${slug}`;
export const absolute = (path: string) => `${SITE_ORIGIN}${path}`;

/**
 * The blog pages the sitemap integration cannot find on its own: the tool pages and the
 * articles are served by one dynamic route (src/pages/blog/[slug].astro). astro.config.mjs
 * passes these to @astrojs/sitemap as customPages; /blog itself is a static route and is
 * listed anyway. The RSS feed is not a page and is never listed.
 */
export function blogSitemapPages(site: string = SITE_ORIGIN): string[] {
	const base = site.replace(/\/+$/, '');
	return [
		...blogToolsShown().map((t) => `${base}${blogToolPath(t.slug)}`),
		...BLOG_ARTICLES.map((a) => `${base}${blogArticlePath(a.slug)}`),
	];
}
