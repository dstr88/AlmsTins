import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dns = vi.hoisted(() => ({ hosts: {} as Record<string, string[]> }));
vi.mock('node:dns/promises', async (original) => {
	const real = await original<typeof import('node:dns/promises')>();
	const lookup = async (host: string) => {
		if (!dns.hosts[host]) throw new Error('ENOTFOUND');
		return dns.hosts[host].map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
	};
	return { ...real, default: { ...real, lookup }, lookup };
});

import { safeFetchPublicPage } from '../../src/lib/verifyProof';

/** The guarded read of a watched page: every step of a redirect passes the whole guard. No network. */

const PUBLIC = ['93.184.216.34'];
let pages: Record<string, () => Response>;
const fetched: string[] = [];
const to = (location: string, status = 302) => () => new Response(null, { status, headers: { location } });

beforeEach(() => {
	dns.hosts = { 'shop.example': PUBLIC, 'www.shop.example': PUBLIC, 'inside.example': ['10.0.0.5'], 'meta.example': ['169.254.169.254'], 'mixed.example': [...PUBLIC, '127.0.0.1'] };
	fetched.length = 0;
	pages = {};
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		fetched.push(url);
		expect(init.redirect).toBe('manual');
		return (pages[url] ?? (() => new Response('gone', { status: 404 })))();
	});
});
afterEach(() => vi.unstubAllGlobals());

describe('a page', () => {
	it('is read, and redirects up to three are followed', async () => {
		pages = {
			'https://shop.example/pay': to('https://www.shop.example/pay', 301), 'https://www.shop.example/pay': to('/pay/'), 'https://www.shop.example/pay/': to('now'),
			'https://www.shop.example/pay/now': () => new Response('<p>hi</p>'),
		};
		expect(await safeFetchPublicPage('https://shop.example/pay')).toEqual({ ok: true, text: '<p>hi</p>', truncated: false });
		pages['https://www.shop.example/pay/now'] = to('again');
		expect(await safeFetchPublicPage('https://shop.example/pay')).toEqual({ ok: false, code: 'redirects' });
	});

	it.each([
		'https://inside.example/', 'https://meta.example/latest/', 'https://mixed.example/', 'https://127.0.0.1/', 'https://[::1]/', 'https://localhost/', 'http://www.shop.example/',
		'file:///etc/passwd', 'https://unknown.example/', 'https://service.internal/',
	])('a redirect to %s is never fetched', async (target) => {
		pages = { 'https://shop.example/': to(target) };
		expect(await safeFetchPublicPage('https://shop.example/')).toMatchObject({ ok: false });
		expect(fetched).toEqual(['https://shop.example/']);
	});

	it('the first address passes the same guard', async () => {
		for (const url of ['https://inside.example/', 'http://shop.example/', 'https://10.0.0.1/', 'shop.example', '']) {
			expect(await safeFetchPublicPage(url)).toEqual({ ok: false, code: 'invalid_url' });
		}
		expect(fetched).toEqual([]);
	});

	it('longer than the limit, only its start is read, and it says so', async () => {
		let pulled = 0;
		pages = { 'https://shop.example/': () => new Response(new ReadableStream({ pull(c) { pulled++; c.enqueue(new TextEncoder().encode('é'.repeat(500))); } })) };
		const res = await safeFetchPublicPage('https://shop.example/', { maxBytes: 4096 });
		expect(res).toMatchObject({ ok: true, truncated: true });
		expect(pulled).toBeLessThan(10);
	});

	it('exactly at the limit is whole', async () => {
		pages = { 'https://shop.example/': () => new Response('x'.repeat(100)) };
		expect(await safeFetchPublicPage('https://shop.example/', { maxBytes: 100 })).toMatchObject({ ok: true, truncated: false });
	});
});
