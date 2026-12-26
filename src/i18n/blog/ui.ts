/**
 * The blog's own words (the list pages, the tool bar and the article frame), English only.
 * Article text lives in one file per article in this folder. No em dashes (tests/seo/blog.test.ts).
 */

export const blogUi = {
	nav: {
		brand: 'Almstins',
		links: [
			{ label: 'Learn', href: '/learn' },
			{ label: 'Pricing', href: '/prices' },
		],
	},
	blogLabel: 'Blog',
	toolBarLabel: 'Articles by tool',
	all: 'All',
	breadcrumbLabel: 'Breadcrumb',
	tagsLabel: 'Tools this article covers, main subject first',
	olderPosts: 'Older posts',
	readNext: 'Read next',
	allArticles: 'See all articles',
	rssLabel: 'RSS feed',
	index: {
		title: 'Blog | Almstins',
		description: 'Articles by Donnie Starkey, sorted by the Almstins tool each one covers.',
		h1: 'Blog',
		lede: 'Articles by Donnie Starkey, newest first. Pick a tool to see the articles about it, with the ones mainly about it at the top.',
	},
	tool: {
		title: (name: string) => `${name} articles | Almstins blog`,
		description: (name: string) =>
			`Articles by Donnie Starkey about Almstins ${name}. The ones mainly about ${name} come first, newest first.`,
		h1: (name: string) => `${name} articles`,
		lede: (name: string) => `Articles about ${name}. The ones mainly about ${name} come first, newest first.`,
	},
	article: {
		byline: (author: string) => `By ${author}`,
		onX: (handle: string) => `${handle} on X`,
		published: (date: string) => `Published ${date}`,
		reviewed: (date: string) => `Last reviewed ${date}`,
		firstPublished: (on: string, date: string) => `First published on ${on} on ${date}`,
	},
	rss: {
		title: 'Almstins blog',
		description: 'Articles by Donnie Starkey about the Almstins tools.',
	},
} as const;
