import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * The sign-up confirmation must work for someone who is not signed in: password sign-in
 * refuses an unverified address, and the session gate cuts an unverified password session,
 * so the person clicking the link never has a live session. If these paths ever fall
 * behind app.ts again, it 401s /api/verify-email before the handler runs and nobody can
 * verify. This runs the real src/middleware.ts (app.ts is replaced by a stub that fails
 * loudly, standing in for its 401).
 */
const appCalls = vi.hoisted(() => ({ n: 0 }));
vi.mock('../../src/middleware/geoblock', () => ({ getGeoblockResponse: async () => null }));
vi.mock('../../src/middleware/app', () => ({
	onRequest: async () => {
		appCalls.n += 1;
		return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
	},
}));

import { onRequest } from '../../src/middleware';
import { isPublicPath } from '../../src/middleware/auth';
import { normalizeRouteKey } from '../../src/lib/analytics/routes';

const run = async (path: string, init: RequestInit = {}) => {
	const request = new Request(`https://almstins.com${path}`, init);
	const next = vi.fn(async () => new Response('handler', { status: 200 }));
	const res = (await (onRequest as any)({ request, url: new URL(request.url) }, next)) as Response;
	return { res, next };
};

beforeEach(() => {
	appCalls.n = 0;
});

describe('sign-up email confirmation is public', () => {
	it('isPublicPath lists the page and the endpoint', () => {
		expect(isPublicPath('/verify-email')).toBe(true);
		expect(isPublicPath('/api/verify-email')).toBe(true);
	});

	it('a signed-out GET of the emailed link reaches the handler', async () => {
		const { res, next } = await run('/api/verify-email?token=abc&email=a%40company.dev');
		expect(next).toHaveBeenCalledTimes(1);
		expect(res.status).toBe(200);
		expect(appCalls.n).toBe(0);
	});

	it('the confirmation page and the Confirm POST reach their handlers, even with a (cut) session cookie', async () => {
		const cookie = { cookie: '__Secure-authjs.session-token=cut-session' };
		expect((await run('/verify-email?token=abc&email=a%40company.dev', { headers: cookie })).next).toHaveBeenCalledTimes(1);
		const post = await run('/api/verify-email', {
			method: 'POST',
			headers: { ...cookie, 'content-type': 'application/x-www-form-urlencoded' },
			body: 'token=abc&email=a%40company.dev&lang=en',
		});
		expect(post.next).toHaveBeenCalledTimes(1);
		expect(appCalls.n).toBe(0);
	});

	it('the confirmation page gets the security headers', async () => {
		const { res } = await run('/verify-email?token=abc&email=a%40company.dev');
		expect(res.headers.get('X-Frame-Options')).toBe('DENY');
	});

	it('control: a tenant API still goes through app.ts', async () => {
		const { res, next } = await run('/api/verify/receivables/send', { method: 'POST' });
		expect(next).not.toHaveBeenCalled();
		expect(res.status).toBe(401);
		expect(appCalls.n).toBe(1);
	});
});

/**
 * Guides are public, indexable pages (the weekly search series). A crawler or a signed-out
 * reader must get the page itself, never a redirect to /login from app.ts.
 */
describe('guides are public', () => {
	const GUIDE = '/guides/crypto-holding-period-after-transfer';

	it('isPublicPath lists the guide, with and without a trailing slash, and the /guides index', () => {
		expect(isPublicPath(GUIDE)).toBe(true);
		expect(isPublicPath(`${GUIDE}/`)).toBe(true);
		expect(isPublicPath('/guides')).toBe(true);
		expect(isPublicPath('/guides/')).toBe(true);
	});

	it('a signed-out GET of the guide reaches the page without app.ts', async () => {
		const { res, next } = await run(GUIDE);
		expect(next).toHaveBeenCalledTimes(1);
		expect(res.status).toBe(200);
		expect(res.headers.get('Location')).toBeNull();
		expect(appCalls.n).toBe(0);
	});

	it('the trailing-slash form the sitemap submits is served the same way', async () => {
		const { res, next } = await run(`${GUIDE}/`);
		expect(next).toHaveBeenCalledTimes(1);
		expect(res.status).toBe(200);
		expect(appCalls.n).toBe(0);
	});

	it('control: a path that only starts with the word is not public', () => {
		expect(isPublicPath('/guidesx')).toBe(false);
		expect(isPublicPath('/guides-admin')).toBe(false);
	});
});

/**
 * The duplicate precheck (receivables S3) answers only signed-in accounts: it is never in
 * isPublicPath, so a signed-out request stops at app.ts. The public lookup next to it stays public.
 */
describe('the receivables duplicate precheck is not public', () => {
	it('isPublicPath leaves it out; the lookup stays in', () => {
		expect(isPublicPath('/api/verify/receivables/precheck')).toBe(false);
		expect(isPublicPath('/api/verify/receivables/lookup')).toBe(true);
		// Part A: "Ask the lender to update" takes an anonymous request like the lookup does.
		expect(isPublicPath('/api/verify/receivables/update-request')).toBe(true);
	});

	it('a signed-out POST goes through app.ts and never reaches the handler', async () => {
		const { res, next } = await run('/api/verify/receivables/precheck', {
			method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
		});
		expect(next).not.toHaveBeenCalled();
		expect(res.status).toBe(401);
		expect(appCalls.n).toBe(1);
	});
});

/**
 * "Seen before?" (receivables S5) answers only signed-in accounts: no anonymous tier and no
 * agent-key tier, so it is never in isPublicPath and a signed-out request stops at app.ts, an
 * Authorization header included.
 */
describe('the receivables "Seen before?" check is not public', () => {
	it('isPublicPath leaves it out', () => {
		expect(isPublicPath('/api/verify/receivables/check')).toBe(false);
		expect(isPublicPath('/api/verify/receivables/check/')).toBe(false);
	});

	it('a signed-out POST goes through app.ts and never reaches the handler, with or without a key', async () => {
		for (const headers of [
			{ 'content-type': 'application/json' } as Record<string, string>,
			{ 'content-type': 'application/json', authorization: `Bearer avk_${'0'.repeat(48)}` },
		]) {
			appCalls.n = 0;
			const { res, next } = await run('/api/verify/receivables/check', { method: 'POST', headers, body: '{}' });
			expect(next).not.toHaveBeenCalled();
			expect(res.status).toBe(401);
			expect(appCalls.n).toBe(1);
		}
	});
});

describe('the Agentics landing, docs and sign-in are public, and the old docs URL redirects', () => {
	it('isPublicPath lists /agentics, /agentics/docs and /agentics/login exactly, not as a prefix', () => {
		for (const p of ['/agentics', '/agentics/', '/agentics/docs', '/agentics/docs/', '/agentics/login', '/agentics/login/']) {
			expect(isPublicPath(p), p).toBe(true);
		}
		for (const p of ['/agentics/anything', '/agentics/docs/x', '/agentics/login/x', '/agentics/loginx', '/agentics/documents', '/agentics/account', '/agentics/account/', '/dashboard/agentics', '/api/agentics/tins']) {
			expect(isPublicPath(p), p).toBe(false);
		}
	});

	it('a signed-out GET reaches the page handler and never app.ts', async () => {
		for (const p of ['/agentics', '/agentics/docs', '/agentics/login']) {
			appCalls.n = 0;
			const { res, next } = await run(p);
			expect(next, p).toHaveBeenCalledTimes(1);
			expect(res.status, p).toBe(200);
			expect(appCalls.n, p).toBe(0);
		}
	});

	it('the old /verify/agents URL answers 308 to /agentics/docs, query kept, without reaching the page or app.ts', async () => {
		const { res, next } = await run('/verify/agents?utm_source=linkedin');
		expect(res.status).toBe(308);
		expect(res.headers.get('Location')).toBe('/agentics/docs?utm_source=linkedin');
		expect(next).not.toHaveBeenCalled();
		expect(appCalls.n).toBe(0);
	});
});

describe('a shared file opens without an account', () => {
	const token = 'A'.repeat(43);

	it('a signed-out visitor reaches the landing page and the download', async () => {
		expect((await run(`/shares/${token}`)).next).toHaveBeenCalledTimes(1);
		expect((await run(`/api/shares/download/${token}`, { method: 'POST' })).next).toHaveBeenCalledTimes(1);
		expect(appCalls.n).toBe(0);
	});

	it('the landing page is not indexed and its URL is not sent to other sites', async () => {
		const { res } = await run(`/shares/${token}`);
		expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
		expect(res.headers.get('Referrer-Policy')).toBe('same-origin');
		expect(res.headers.get('X-Frame-Options')).toBe('DENY');
	});

	it("the owner's own share routes stay behind sign-in", () => {
		for (const p of ['/dashboard/shares', '/api/shares', '/api/shares/', '/api/shares/some-id', '/api/shares/download', '/shares']) {
			expect(isPublicPath(p), p).toBe(false);
		}
	});

	it('the request counts never keep the token', () => {
		expect(normalizeRouteKey(`/shares/${token}`)).toBe('/shares/:token');
	});
});
