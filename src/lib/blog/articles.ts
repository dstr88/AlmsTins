/**
 * Every blog article, one file each in src/i18n/blog/. Adding an article is one import and one
 * line here; its page, its tool pages, the sitemap and the RSS feed follow from this list.
 *
 * Relative imports only (see ./tools.ts).
 */
import type { BlogArticle } from '../../i18n/blog/types';
import { invoiceAlreadyFinanced } from '../../i18n/blog/invoiceAlreadyFinanced';
import { doubleFinancedRedFlags } from '../../i18n/blog/doubleFinancedRedFlags';
import { websiteRealAddressSwapped } from '../../i18n/blog/websiteRealAddressSwapped';
import { isThatCallFromCoinbase } from '../../i18n/blog/isThatCallFromCoinbase';
import { verifyPaymentAddress } from '../../i18n/blog/verifyPaymentAddress';
import { howManyWallets } from '../../i18n/blog/howManyWallets';
import { blogTool, toolsWithArticles, type BlogTool } from './tools';

export const BLOG_ARTICLES: readonly BlogArticle[] = [
	invoiceAlreadyFinanced,
	doubleFinancedRedFlags,
	websiteRealAddressSwapped,
	isThatCallFromCoinbase,
	verifyPaymentAddress,
	howManyWallets,
];

export function blogArticle(slug: string): BlogArticle | undefined {
	return BLOG_ARTICLES.find((a) => a.slug === slug);
}

/** The tools the tool bar shows: only those with at least one article. */
export function blogToolsShown(): BlogTool[] {
	return toolsWithArticles(BLOG_ARTICLES);
}

/** A tool whose page exists: a known tool with at least one tagged article. */
export function blogToolWithArticles(slug: string): BlogTool | undefined {
	const tool = blogTool(slug);
	return tool && BLOG_ARTICLES.some((a) => a.tags.includes(tool.slug)) ? tool : undefined;
}
