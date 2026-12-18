/**
 * Structured data for blog pages. The article page puts these blocks in <head>.
 *
 * Article: the author is a Person (Donnie Starkey) and the publisher the Almstins Organization.
 * No sameAs: add one only with a profile URL Donnie confirms.
 * FAQPage: only when the article has a faq block, built from the same items the page shows, each
 * answer as plain text, so the markup always matches the visible questions.
 * BreadcrumbList: Blog > the first tag's page > the article.
 */
import type { BlogArticle, BlogFaqItem } from '../../i18n/blog/types';
import { plainText } from '../guides/inline';
import { blogTool } from './tools';
import { absolute, blogArticlePath, blogToolPath, BLOG_PATH } from './paths';
import { blogUi } from '../../i18n/blog/ui';

export { ldJson } from '../guides/jsonLd';

const ORG = { '@type': 'Organization', name: 'Almstins', url: 'https://almstins.com' } as const;

export function blogFaqItems(a: BlogArticle): BlogFaqItem[] {
	const blocks = [...a.intro, ...a.sections.flatMap((s) => s.blocks)];
	return blocks.flatMap((b) => (b.kind === 'faq' ? b.items : []));
}

export function blogArticleJsonLd(a: BlogArticle) {
	const url = absolute(blogArticlePath(a.slug));
	return {
		'@context': 'https://schema.org',
		'@type': 'Article',
		headline: a.h1,
		description: a.meta.description,
		inLanguage: 'en-US',
		datePublished: a.published,
		dateModified: a.reviewed,
		mainEntityOfPage: url,
		url,
		image: 'https://almstins.com/og-default.png',
		author: { '@type': 'Person', name: a.author },
		publisher: ORG,
		about: a.tags.map((slug) => blogTool(slug)?.name ?? slug),
	};
}

/** null when the article has no questions. */
export function blogFaqPageJsonLd(a: BlogArticle) {
	const items = blogFaqItems(a);
	if (items.length === 0) return null;
	return {
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: items.map((item) => ({
			'@type': 'Question',
			name: item.q,
			acceptedAnswer: { '@type': 'Answer', text: plainText(item.a) },
		})),
	};
}

export function blogBreadcrumbJsonLd(a: BlogArticle) {
	const first = blogTool(a.tags[0]);
	const trail = [
		{ name: blogUi.blogLabel, item: absolute(BLOG_PATH) },
		...(first ? [{ name: first.name, item: absolute(blogToolPath(first.slug)) }] : []),
		{ name: a.h1, item: absolute(blogArticlePath(a.slug)) },
	];
	return {
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: t.item })),
	};
}
