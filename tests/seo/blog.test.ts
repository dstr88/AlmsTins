import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

vi.mock('../../src/lib/petroTinsFlag.mjs', () => ({ PETRO_TINS_PUBLIC: false }));

import type { BlogArticle, BlogBlock } from '../../src/i18n/blog/types';
import { BLOG_ARTICLES, blogArticle, blogToolsShown, blogToolWithArticles } from '../../src/lib/blog/articles';
import { BLOG_TOOLS } from '../../src/lib/blog/tools';
import { blogSitemapPages } from '../../src/lib/blog/paths';
import { blogArticleJsonLd, blogBreadcrumbJsonLd, blogFaqItems, blogFaqPageJsonLd } from '../../src/lib/blog/jsonLd';
import { readNext } from '../../src/lib/blog/rank';
import { blogDateLabel } from '../../src/lib/blog/dates';
import { buildBlogRss } from '../../src/lib/blog/rss';
import { blogUi } from '../../src/i18n/blog/ui';
import { SOCIAL_LINKS, X_HANDLE } from '../../src/lib/socialLinks';
import { parseInline, plainText, linksIn } from '../../src/lib/guides/inline';
import { sitemapFilter } from '../../src/lib/seo/sitemapFilter.mjs';
import { isPublicPath } from '../../src/middleware/auth';
import { brightLineViolations } from '../helpers/brightLineWording';

/**
 * The blog at /blog: public, indexable, honest pages. Pins every article's byline, dates and
 * tags, its inline markup and links, the JSON-LD built from the same copy the page shows, the
 * sitemap and RSS rules, the tool bar's markup, and the copy rules (no em dashes). The ranking
 * itself is pinned by tests/blog/rank.test.ts.
 */

const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const BLOG_SOURCE_FILES = [
	'src/pages/blog/index.astro',
	'src/pages/blog/[slug].astro',
	'src/pages/blog/rss.xml.ts',
	...readdirSync(path.join(ROOT, 'src/components/blog')).map((f) => `src/components/blog/${f}`),
	...readdirSync(path.join(ROOT, 'src/lib/blog')).map((f) => `src/lib/blog/${f}`),
	...readdirSync(path.join(ROOT, 'src/i18n/blog')).map((f) => `src/i18n/blog/${f}`),
];

function allBlocks(a: BlogArticle): BlogBlock[] {
	return [...a.intro, ...a.sections.flatMap((s) => s.blocks)];
}

/** Every inline-markup string in an article. */
function markupStrings(a: BlogArticle): string[] {
	return allBlocks(a).flatMap((b) =>
		b.kind === 'p' ? [b.md]
		: b.kind === 'ul' || b.kind === 'ol' ? b.items
		: b.kind === 'table' ? b.rows.flat()
		: b.kind === 'faq' ? b.items.map((f) => f.a)
		: [],
	);
}

describe('every article', () => {
	it.each(BLOG_ARTICLES.map((a) => [a.slug, a] as const))('%s has a byline, valid dates, known ordered tags and a url-safe slug', (_s, a) => {
		expect(a.author).toBe('Donnie Starkey');
		expect(a.published).toMatch(ISO);
		expect(a.reviewed).toMatch(ISO);
		expect(a.reviewed >= a.published).toBe(true);
		expect(a.tags.length).toBeGreaterThan(0);
		expect(new Set(a.tags).size).toBe(a.tags.length);
		for (const t of a.tags) expect(BLOG_TOOLS.map((x) => x.slug)).toContain(t);
		expect(a.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
		// A slug may never shadow a tool's page or the feed.
		expect(BLOG_TOOLS.map((t) => t.slug)).not.toContain(a.slug);
		expect(a.slug).not.toBe('rss.xml');
		expect(a.meta.description.length).toBeLessThanOrEqual(170);
		expect(() => blogDateLabel(a.published)).not.toThrow();
	});

	it('slugs and section ids are unique', () => {
		const slugs = BLOG_ARTICLES.map((a) => a.slug);
		expect(new Set(slugs).size).toBe(slugs.length);
		for (const a of BLOG_ARTICLES) {
			const ids = a.sections.map((s) => s.id);
			expect(new Set(ids).size, a.slug).toBe(ids.length);
		}
	});

	it('every markup string parses, and every link is https or a page on this site', () => {
		for (const a of BLOG_ARTICLES) {
			for (const s of markupStrings(a)) expect(() => parseInline(s), s.slice(0, 60)).not.toThrow();
			for (const l of markupStrings(a).flatMap(linksIn)) {
				if (l.href.startsWith('/')) {
					const p = l.href.split('#')[0];
					const isArticle = p.startsWith('/blog/') && blogArticle(p.slice('/blog/'.length));
					const isPage = existsSync(path.join(ROOT, `src/pages${p}.astro`)) || existsSync(path.join(ROOT, `src/pages${p}/index.astro`));
					expect(Boolean(isArticle || isPage), l.href).toBe(true);
				} else {
					expect(l.href, l.text).toMatch(/^https:\/\//);
				}
			}
		}
	});

	it('a first-published line, when present, has a valid date and an https link if any', () => {
		for (const a of BLOG_ARTICLES) {
			if (!a.firstPublished) continue;
			expect(a.firstPublished.date).toMatch(ISO);
			if (a.firstPublished.url) expect(a.firstPublished.url).toMatch(/^https:\/\//);
		}
	});
});

describe('the first two articles, copied from LinkedIn', () => {
	it('keep their titles, LinkedIn dates and the receivables tag', () => {
		const one = blogArticle('invoice-already-financed-checks-2026')!;
		const two = blogArticle('double-financed-invoice-red-flags-2026')!;
		expect(one.h1).toBe('How to Check Whether an Invoice Has Already Been Financed: 5 Ways Compared (2026)');
		expect(two.h1).toBe('How to Spot a Double-Financed Invoice: 9 Red Flags Lenders Miss (2026)');
		expect(one.firstPublished).toEqual({
			on: 'LinkedIn',
			date: '2026-11-06',
			url: 'https://www.linkedin.com/pulse/how-check-whether-invoice-has-already-been-financed-5-donnie-starkey-gk47c',
		});
		expect(two.firstPublished).toEqual({
			on: 'LinkedIn',
			date: '2026-11-30',
			url: 'https://www.linkedin.com/pulse/invoice-fraud-signs-were-file-donnie-starkey-vjatc',
		});
		expect(one.published).toBe('2026-11-06');
		expect(two.published).toBe('2026-11-30');
		expect(one.tags).toEqual(['receivables']);
		expect(two.tags).toEqual(['receivables']);
		expect(blogUi.article.firstPublished('LinkedIn', blogDateLabel('2026-11-06'))).toBe('First published on LinkedIn on November 6, 2026');
	});

	it('the second links to the first on this site, not to a placeholder', () => {
		const two = blogArticle('double-financed-invoice-red-flags-2026')!;
		const hrefs = markupStrings(two).flatMap(linksIn).map((l) => l.href);
		expect(hrefs).toContain('/blog/invoice-already-financed-checks-2026');
		expect(JSON.stringify(two)).not.toContain('(LINK)');
	});
});

describe('the two articles that open with a short answer', () => {
	it.each(['verify-crypto-payment-address-before-you-send', 'how-to-keep-track-of-crypto-wallets'])('%s answers first, has questions, and says where it first appeared', (slug) => {
		const a = blogArticle(slug)!;
		const first = a.intro[0];
		expect(first.kind === 'p' && first.md.startsWith('**Short answer:** ')).toBe(true);
		expect(blogFaqItems(a).length).toBeGreaterThanOrEqual(4);
		expect(a.firstPublished?.date).toBe(a.published);
	});

	it('the Verify page links the address article, in every language', () => {
		expect(read('src/components/verify/page/VerifyFaq.astro')).toContain('href={blogArticlePath(verifyPaymentAddress.slug)}>{t.faq.article}');
	});
});

describe('JSON-LD built from the copy the page shows', () => {
	it('Article: the author is a Person, the publisher the Almstins Organization, at the canonical URL', () => {
		for (const a of BLOG_ARTICLES) {
			const ld = blogArticleJsonLd(a);
			expect(ld['@type']).toBe('Article');
			expect(ld.author).toEqual({ '@type': 'Person', name: 'Donnie Starkey' });
			expect(ld.publisher).toEqual({ '@type': 'Organization', name: 'Almstins', url: 'https://almstins.com' });
			expect(ld.url).toBe(`https://almstins.com/blog/${a.slug}`);
			expect(ld.headline).toBe(a.h1);
			expect(ld.datePublished).toBe(a.published);
			expect(ld.dateModified).toBe(a.reviewed);
			expect(ld.author).not.toHaveProperty('sameAs');
		}
	});

	it('FAQPage: every question shown is in the markup, in order, as plain text; none without questions', () => {
		for (const a of BLOG_ARTICLES) {
			const items = blogFaqItems(a);
			const ld = blogFaqPageJsonLd(a);
			if (items.length === 0) {
				expect(ld).toBeNull();
				continue;
			}
			expect(ld!.mainEntity.map((e) => e.name)).toEqual(items.map((f) => f.q));
			expect(ld!.mainEntity.map((e) => e.acceptedAnswer.text)).toEqual(items.map((f) => plainText(f.a)));
			for (const e of ld!.mainEntity) expect(e.acceptedAnswer.text).not.toMatch(/https?:\/\/|\]\(|\*\*/);
		}
		expect(blogFaqItems(blogArticle('invoice-already-financed-checks-2026')!)).toHaveLength(4);
		expect(blogFaqItems(blogArticle('double-financed-invoice-red-flags-2026')!)).toHaveLength(4);
	});

	it('BreadcrumbList: Blog, the first tag, the title', () => {
		const a = blogArticle('invoice-already-financed-checks-2026')!;
		const ld = blogBreadcrumbJsonLd(a);
		expect(ld.itemListElement.map((x) => [x.position, x.name, x.item])).toEqual([
			[1, 'Blog', 'https://almstins.com/blog'],
			[2, 'Receivables', 'https://almstins.com/blog/receivables'],
			[3, a.h1, `https://almstins.com/blog/${a.slug}`],
		]);
	});

	it('the article page puts all three blocks in the head, through ldJson', () => {
		const src = read('src/components/blog/BlogArticlePage.astro');
		const head = src.slice(src.indexOf('<Fragment slot="head">'), src.indexOf('</Fragment>'));
		expect(head).toContain('set:html={ldJson(blogArticleJsonLd(a))}');
		expect(head).toContain('set:html={ldJson(blogBreadcrumbJsonLd(a))}');
		expect(head).toContain('{faq && <script type="application/ld+json" set:html={ldJson(faq)} />}');
	});
});

describe('profile links', () => {
	it('the byline and the footer card use the shared addresses, and the X link matches the handle shown', () => {
		expect(SOCIAL_LINKS.x).toBe('https://x.com/Almstin4Crypto');
		expect(SOCIAL_LINKS.x).toBe(`https://x.com/${X_HANDLE.slice(1)}`);
		expect(read('src/components/blog/BlogArticlePage.astro')).toContain('href={SOCIAL_LINKS.x}');
		const card = read('src/components/Welcome.astro');
		for (const k of Object.keys(SOCIAL_LINKS)) expect(card).toContain(`href={SOCIAL_LINKS.${k}}`);
		expect(card).not.toMatch(/href="https?:/);
	});
});

describe('pages, tool bar and access', () => {
	it('every blog page renders per request (the 12-month split and the geoblock)', () => {
		for (const f of ['src/pages/blog/index.astro', 'src/pages/blog/[slug].astro', 'src/pages/blog/rss.xml.ts']) {
			expect(read(f), f).toMatch(/export const prerender = false;/);
		}
	});

	it('the frame is public and indexable, with no second Analytics tag', () => {
		const src = read('src/components/blog/BlogFrame.astro');
		const tag = src.match(/<LoginLayout\b[^>]*>/)?.[0] ?? '';
		expect(tag).toContain('noindex={false}');
		expect(tag).toContain('canonical={canonical}');
		expect(src).not.toMatch(/<Analytics\b/);
	});

	it('only tools with an article get a page; any other name is a 404', () => {
		expect(blogToolsShown().map((t) => t.slug)).toEqual(['checker', 'wallet-watcher', 'verify', 'receivables']);
		expect(blogToolWithArticles('receivables')?.name).toBe('Receivables');
		for (const empty of ['agentics', 'nope']) expect(blogToolWithArticles(empty)).toBeUndefined();
		expect(read('src/pages/blog/[slug].astro')).toContain('if (!tool && !article) return new Response(null, { status: 404 });');
	});

	it('the tool bar is a labeled nav of real links, aria-current on the current page, highlighting an article\'s tags', () => {
		const src = read('src/components/blog/BlogToolBar.astro');
		expect(src).toContain('<nav class="blog-toolbar" aria-label={blogUi.toolBarLabel}>');
		expect(blogUi.toolBarLabel).toBe('Articles by tool');
		expect(src).toContain("aria-current={isPage(t.slug) ? 'page' : undefined}");
		expect(src).toContain("'is-tagged': isTagged(t.slug)");
		expect(src).toContain('href={blogToolPath(t.slug)}');
		expect(read('src/components/blog/BlogToolBar.css')).toMatch(/\.blog-toolbar__list \{[^}]*overflow-x: auto;/);
	});

	it('/blog, its pages and the feed are public; a look-alike is not', () => {
		for (const p of ['/blog', '/blog/', '/blog/receivables', '/blog/invoice-already-financed-checks-2026', '/blog/rss.xml']) {
			expect(isPublicPath(p), p).toBe(true);
		}
		expect(isPublicPath('/blogx')).toBe(false);
		expect(isPublicPath('/blog-admin')).toBe(false);
	});
});

describe('read next', () => {
	it('every article ends with up to three others, never itself, under a labeled nav with a link to all', () => {
		for (const a of BLOG_ARTICLES) {
			const next = readNext(BLOG_ARTICLES, a);
			expect(next.length).toBe(Math.min(3, BLOG_ARTICLES.length - 1));
			expect(next.map((n) => n.slug)).not.toContain(a.slug);
		}
		expect(readNext(BLOG_ARTICLES, blogArticle('is-that-call-really-from-coinbase-2026')!)[0].slug).toBe('website-real-wallet-address-swapped');
		expect(read('src/pages/blog/[slug].astro')).toContain('next={readNext(BLOG_ARTICLES, article)}');
		expect(read('src/components/blog/BlogArticlePage.astro')).toContain('<BlogReadNext articles={next} />');
		const src = read('src/components/blog/BlogReadNext.astro');
		expect(src).toContain('<nav class="blog-next" aria-labelledby="read-next-h">');
		expect(src).toContain('<a href={BLOG_PATH}>{blogUi.allArticles}</a>');
	});

	it('titles in a list look like links before anyone points at them', () => {
		expect(read('src/components/blog/BlogList.css')).toMatch(/\.blog-item__title a \{[^}]*color: var\(--accent\);/);
	});
});

describe('sitemap and RSS', () => {
	it('customPages lists the tool pages with articles and every article, never an empty tool or the feed', () => {
		const pages = blogSitemapPages('https://almstins.com');
		expect(pages).toEqual([
			'https://almstins.com/blog/checker',
			'https://almstins.com/blog/wallet-watcher',
			'https://almstins.com/blog/verify',
			'https://almstins.com/blog/receivables',
			'https://almstins.com/blog/invoice-already-financed-checks-2026',
			'https://almstins.com/blog/double-financed-invoice-red-flags-2026',
			'https://almstins.com/blog/website-real-wallet-address-swapped',
			'https://almstins.com/blog/is-that-call-really-from-coinbase-2026',
			'https://almstins.com/blog/verify-crypto-payment-address-before-you-send',
			'https://almstins.com/blog/how-to-keep-track-of-crypto-wallets',
		]);
		for (const p of pages) expect(sitemapFilter(p), p).toBe(true);
		expect(read('astro.config.mjs')).toContain('customPages: blogSitemapPages(site)');
	});

	it('the filter submits /blog and its pages, even with a denylisted word, but not the feed', () => {
		expect(sitemapFilter('https://almstins.com/blog/')).toBe(true);
		expect(sitemapFilter('https://almstins.com/blog/welcome-success-story')).toBe(true);
		expect(sitemapFilter('https://almstins.com/blog/rss.xml')).toBe(false);
		expect(sitemapFilter('https://almstins.com/blog/rss.xml/')).toBe(false);
	});

	it('the feed lists every article newest first, escaped, with its link and tags', () => {
		const xml = buildBlogRss();
		expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
		const links = [...xml.matchAll(/<item>[\s\S]*?<link>([^<]+)<\/link>/g)].map((m) => m[1]);
		expect(links).toEqual([
			'https://almstins.com/blog/how-to-keep-track-of-crypto-wallets',
			'https://almstins.com/blog/is-that-call-really-from-coinbase-2026',
			'https://almstins.com/blog/website-real-wallet-address-swapped',
			'https://almstins.com/blog/verify-crypto-payment-address-before-you-send',
			'https://almstins.com/blog/double-financed-invoice-red-flags-2026',
			'https://almstins.com/blog/invoice-already-financed-checks-2026',
		]);
		expect(xml).toContain('<category>Receivables</category>');
		expect(xml).toContain('<dc:creator>Donnie Starkey</dc:creator>');
		const evil = buildBlogRss([{ ...BLOG_ARTICLES[0], h1: 'A <b> & "c"' }]);
		expect(evil).toContain('<title>A &lt;b&gt; &amp; &quot;c&quot;</title>');
	});

	it('blog pages link the feed in the head', () => {
		expect(read('src/components/blog/BlogFrame.astro')).toContain('<link rel="alternate" type="application/rss+xml" title={blogUi.rss.title} href={BLOG_RSS_PATH} />');
	});
});

describe('copy rules', () => {
	it('no em dashes in any blog file, article text included', () => {
		for (const f of BLOG_SOURCE_FILES) expect(read(f), f).not.toContain('—');
	});

	it('the blog\'s own words pass the bright-line wording rules', () => {
		const words = [
			...Object.values(blogUi).flatMap((v) => (typeof v === 'string' ? [v] : [])),
			blogUi.index.title, blogUi.index.description, blogUi.index.h1, blogUi.index.lede,
			blogUi.tool.title('Receivables'), blogUi.tool.description('Receivables'), blogUi.tool.lede('Receivables'),
			blogUi.rss.title, blogUi.rss.description,
			...BLOG_ARTICLES.map((a) => a.meta.description),
		];
		for (const w of words) expect(brightLineViolations(w), w).toEqual([]);
	});

	it('styles use design tokens only', () => {
		for (const f of BLOG_SOURCE_FILES.filter((f) => f.endsWith('.css'))) {
			expect(read(f), f).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
		}
	});

	it('the footer and /learn link to /blog in every language', () => {
		expect(read('src/components/Footer.astro')).toContain('<a href={t.blogHref} class="footer-legal-link">');
		const footer = read('src/i18n/footer.ts');
		expect(footer.match(/blogHref: '\/blog',/g)).toHaveLength(3);
		expect(read('src/i18n/learn.ts').match(/href: '\/blog' \}/g)).toHaveLength(3);
	});
});
