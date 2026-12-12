/** The blog's RSS 2.0 feed: every article, newest first by first-published date. */
import { BLOG_ARTICLES } from './articles';
import { absolute, BLOG_PATH, BLOG_RSS_PATH, blogArticlePath } from './paths';
import { rssDate } from './dates';
import { blogTool } from './tools';
import { blogUi } from '../../i18n/blog/ui';

const esc = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export function buildBlogRss(articles = BLOG_ARTICLES): string {
	const sorted = [...articles].sort((a, b) => (a.published < b.published ? 1 : a.published > b.published ? -1 : 0));
	const items = sorted.map((a) => {
		const url = absolute(blogArticlePath(a.slug));
		const cats = a.tags.map((t) => `      <category>${esc(blogTool(t)?.name ?? t)}</category>`).join('\n');
		return [
			'    <item>',
			`      <title>${esc(a.h1)}</title>`,
			`      <link>${url}</link>`,
			`      <guid isPermaLink="true">${url}</guid>`,
			`      <pubDate>${rssDate(a.published)}</pubDate>`,
			`      <dc:creator>${esc(a.author)}</dc:creator>`,
			`      <description>${esc(a.meta.description)}</description>`,
			cats,
			'    </item>',
		].join('\n');
	});
	const latest = sorted[0]?.published;
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">',
		'  <channel>',
		`    <title>${esc(blogUi.rss.title)}</title>`,
		`    <link>${absolute(BLOG_PATH)}</link>`,
		`    <description>${esc(blogUi.rss.description)}</description>`,
		'    <language>en-us</language>',
		`    <atom:link href="${absolute(BLOG_RSS_PATH)}" rel="self" type="application/rss+xml" />`,
		...(latest ? [`    <lastBuildDate>${rssDate(latest)}</lastBuildDate>`] : []),
		...items,
		'  </channel>',
		'</rss>',
		'',
	].join('\n');
}
