// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import node from '@astrojs/node';
import sitemap from '@astrojs/sitemap';
import { sitemapFilter } from './src/lib/seo/sitemapFilter.mjs';
import { canonicalUrl } from './src/lib/seo/canonical.mjs';
import { BODY_SIZE_LIMIT_BYTES } from './src/lib/http/bodySizeLimit.mjs';
import { blogSitemapPages } from './src/lib/blog/paths.ts';

const host = process.env.HOST ?? '0.0.0.0';
const port = process.env.PORT ? Number(process.env.PORT) : 10000;
const site = process.env.AUTH_URL ?? 'https://almstins.com';

export default defineConfig({
	site,
	integrations: [
		react(),
		sitemap({
			// Only include public, indexable pages (see src/lib/seo/sitemapFilter.mjs)
			filter: sitemapFilter,
			// The blog's tool pages and articles: one dynamic route serves them (src/pages/blog/[slug].astro).
			customPages: blogSitemapPages(site),
			// The address each page's canonical tag names: no trailing slash (src/lib/seo/canonical.mjs).
			serialize: (item) => ({ ...item, url: canonicalUrl(item.url) }),
		}),
	],
	output: 'server',
	// Astro 7's default ('jsx') drops the space between inline elements, which runs words
	// together across the site. true keeps the HTML-aware whitespace handling of Astro 6.
	compressHTML: true,
	server: {
		host,
		port,
	},
	adapter: node({
		mode: 'standalone',
		// See src/lib/http/bodySizeLimit.mjs.
		bodySizeLimit: BODY_SIZE_LIMIT_BYTES,
	}),
	security: {
		// Render proxies requests through localhost:10000 internally, so
		// Astro's origin check compares "https://almstins.com" (Origin header)
		// against "http://localhost:10000" (url.origin) and incorrectly rejects
		// all POST form submissions. @auth/core handles its own CSRF for auth routes.
		checkOrigin: false,
		// The Node adapter (11.1.7+) builds Astro.url from the Host / X-Forwarded-* headers
		// only when the host is on this list, and only then trusts X-Forwarded-For for
		// clientAddress. Any other host is not refused: Astro.url falls back to
		// localhost:<port>, as it was before this list existed. TradfiTins hosts are routed
		// in src/middleware/app.ts.
		allowedDomains: [
			{ hostname: 'almstins.com' },
			{ hostname: 'www.almstins.com' },
			{ hostname: 'tradifitins.com' },
			{ hostname: 'www.tradifitins.com' },
		],
	},
	vite: {
		ssr: {
			// geoip-lite reads its MaxMind data files from disk at runtime; keep it
			// external so the bundler doesn't rewrite/break those file paths.
			external: ['geoip-lite'],
		},
	},
});
