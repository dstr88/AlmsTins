// /blog/rss.xml: every article, newest first, for feed readers and crawlers.
// Rendered per request (the geoblock runs). Not a page, so the sitemap never lists it.
import type { APIRoute } from 'astro';
import { buildBlogRss } from '@/lib/blog/rss';

export const prerender = false;

export const GET: APIRoute = () =>
	new Response(buildBlogRss(), {
		headers: {
			'Content-Type': 'application/rss+xml; charset=utf-8',
			'Cache-Control': 'public, max-age=3600',
		},
	});
