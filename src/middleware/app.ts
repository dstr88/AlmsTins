/**
 * Application Middleware
 *
 * Handles security headers, session enforcement, tenant routing, and analytics.
 *
 * This middleware only receives requests for PROTECTED paths. Auth/public paths
 * are intercepted by src/middleware.ts before this file is ever called, so
 * changes here cannot break login under any circumstances.
 */

import 'dotenv/config';
import { defineMiddleware } from 'astro/middleware';
import { getAuthSessionState } from '../lib/authSession';
import { logEnvStatus } from '../lib/envStatus';
import { getTenantStateDetails } from '../lib/tenants';
import { db } from '../lib/db';
import { getCountryForIpHash } from '../lib/analytics/geoip';
import { hashWithSalt } from '../lib/analytics/hash';
import { getClientIp } from '../lib/analytics/ip';
import { isDetailedAnalyticsRoute, normalizeRouteKey } from '../lib/analytics/routes';
import { isDemoRequest, DEMO_TENANT_ID, demoCookieClear } from '../lib/demo';
import { runWithDbContext } from '../lib/dbContext';
import { applySecurityHeaders } from './securityHeaders';
import { cutSignInQuery, loginPathForLang } from '../lib/authErrorRedirect';
import { getUserLang } from '../lib/i18n/userLang';
import { PETRO_TINS_PUBLIC } from '../lib/petroTinsAccess';
import { DEMO_READ_ONLY_MESSAGE, isDemoMutationAllowed } from './demoMutations';
import { noteRequestActivity } from '../lib/accountActivity';
import { startCatchUp } from '../lib/sync/server/catchUp';
import { afterSetupPath, setupPathFor } from '../lib/setupDestination';

function isEnvProbe(pathname: string) {
	const p = pathname.toLowerCase();
	return p.includes('/.env') || p.endsWith('.env') || p.includes('.env.');
}

function isWordpressProbe(pathname: string) {
	const p = pathname.toLowerCase();
	return (
		p.startsWith('/wp-admin') ||
		p.startsWith('/wp-login.php') ||
		p.startsWith('/wordpress/wp-admin') ||
		p.startsWith('/xmlrpc.php')
	);
}

export const onRequest = defineMiddleware(async (context, next) => {
	const startedAt = Date.now();
	let finalResponse: Response | null = null;
	const finish = (response: Response) => {
		finalResponse = response;
		return response;
	};

	try {
		const isDev = process.env.NODE_ENV !== 'production';
		const request = context.request;
		const url = new URL(request.url);
		const pathname = url.pathname;

		const buildLogFlag = '__ledgerlense_build_logged__';
		const globalAny = globalThis as typeof globalThis & { [buildLogFlag]?: boolean };
		if (!globalAny[buildLogFlag]) {
			globalAny[buildLogFlag] = true;
			console.log('[build]', { BUILD_SHA: process.env.BUILD_SHA ?? 'missing' });
			console.log('[perf] instrumentation enabled');
		}

		logEnvStatus();
		const requestHost = request.headers.get('x-forwarded-host') ?? url.host;
		const TRADFI_HOSTS = new Set(['tradifitins.com', 'www.tradifitins.com']);
		const canonicalHost = (() => {
			// TradfiTins uses its own domain for redirects
			if (TRADFI_HOSTS.has(requestHost)) {
				return 'tradifitins.com';
			}
			// All other domains use AUTH_URL
			const authUrl = process.env.AUTH_URL ?? '';
			if (!authUrl) return requestHost;
			try {
				const normalized = /^https?:\/\//i.test(authUrl) ? authUrl : `https://${authUrl}`;
				return new URL(normalized).host;
			} catch {
				return requestHost;
			}
		})();

		const hostFlag = '__ledgerlense_auth_host_logged__';
		const globalHostAny = globalThis as typeof globalThis & { [hostFlag]?: boolean };
		if (!globalHostAny[hostFlag]) {
			globalHostAny[hostFlag] = true;
			const authUrl = process.env.AUTH_URL ?? '';
			let authUrlHost = 'missing';
			let authUrlNormalized = authUrl;
			try {
				if (authUrl && !/^https?:\/\//i.test(authUrl)) {
					authUrlNormalized = `https://${authUrl}`;
				}
				authUrlHost = authUrlNormalized ? new URL(authUrlNormalized).host : 'missing';
			} catch {
				authUrlHost = 'invalid';
			}
			const matches = authUrlHost !== 'missing' && authUrlHost !== 'invalid' && requestHost === authUrlHost;
			console.log('[env] auth_url_host_match', {
				requestHost,
				authUrlHost,
				authUrlNormalized,
				matches,
			});
		}

		const requestId =
			typeof crypto !== 'undefined' && 'randomUUID' in crypto
				? crypto.randomUUID()
				: `${Date.now()}-${Math.random().toString(16).slice(2)}`;
		(context.locals as Record<string, unknown>).requestId = requestId;

		if (!isDev && isEnvProbe(pathname)) {
			console.log('[security] blocked env probe', { requestId, path: pathname });
			return finish(
				applySecurityHeaders(
					new Response('Not Found', {
						status: 404,
						headers: { 'Cache-Control': 'no-store' },
					}),
				),
			);
		}
		if (isWordpressProbe(pathname)) {
			const ip = getClientIp(request) ?? context.clientAddress ?? 'unknown';
			const ua = request.headers.get('user-agent') ?? 'unknown';
			console.log('[probe-blocked] path=%s ip=%s ua=%s', pathname, ip, ua);
			return finish(
				applySecurityHeaders(
					new Response('Not Found', {
						status: 404,
						headers: { 'Cache-Control': 'no-store' },
					}),
				),
			);
		}

		// TradfiTins secondary domain — enforce HTTPS and root redirect, then fall through to normal auth
		if (TRADFI_HOSTS.has(requestHost)) {
			if (!isDev && request.headers.get('x-forwarded-proto') === 'http') {
				return finish(new Response(null, { status: 301, headers: { Location: `https://tradifitins.com${url.pathname}${url.search}` } }));
			}
			// Only while PetroTins is public; while it is owner-only its landing is not advertised.
			if (PETRO_TINS_PUBLIC && (pathname === '/' || pathname === '')) {
				return finish(Response.redirect('https://tradifitins.com/petro-tins', 303));
			}
			// Fall through to normal auth middleware — login redirects will use almstins.com
		}

		if (!isDev && request.headers.get('x-forwarded-proto') === 'http') {
			return finish(
				new Response(null, {
					status: 301,
					headers: { Location: `https://${canonicalHost}${url.pathname}${url.search}` },
				}),
			);
		}

		// ── Auth session check (must happen before demo mode) ───────────────────
		// A signed-in user must never be routed into demo mode — their real
		// session takes priority over any lingering demo cookie.
		// A cut session (see src/lib/sessionGate.ts) is treated as signed out. When the cut is
		// about an unverified password, the login page says why instead of a bare sign-in form.
		const { session, cutReason, cutUserId } = await getAuthSessionState(request);
		const userId = session?.user?.id ? String(session.user.id) : '';
		const cutQuery = cutSignInQuery(cutReason);
		// A signed-in user must never carry the demo cookie. Clear any lingering one
		// (e.g. from an earlier "Try the demo") so a later expired session drops to
		// /login, never silently back into demo mode.
		const clearDemoCookie = Boolean(userId) && isDemoRequest(request);

		// The last day this account was active (src/lib/accountActivity.ts): a signed-in page or
		// API request, at most one write per account per day, never for a demo session. Not
		// awaited, so the request never waits for it, and it never rejects. Started here, outside
		// the tenant context below, so it takes the owner pool like the session lookup above.
		// The first one of the day also brings wallets that fell behind up to date, in the background.
		void noteRequestActivity({ userId, pathname, demoSession: !userId && isDemoRequest(request) }).then((firstToday) => {
			if (firstToday) startCatchUp(userId);
		});

			// Per-request RLS context: the Postgres web role is constrained to this
			// tenant's rows via app.tenant_id (set transaction-locally by the db shim).
			// Inert until WEB_DATABASE_URL exists. Background tasks spawned in the
			// handler inherit this context via AsyncLocalStorage.
			const proceedWith = async (tenantId: string | null) => {
				const res = applySecurityHeaders(await runWithDbContext({ tenantId, userId: userId || null }, () => next()));
				if (clearDemoCookie) res.headers.append('Set-Cookie', demoCookieClear());
				return finish(res);
			};

			// Admin pages are a cross-tenant "god view" (platform-owner only, guarded by
			// requireAdminSession inside the handler). They must bypass RLS — run with NO
			// tenant context so the shim uses the owner pool — otherwise RLS filters every
			// count/list to the admin's own tenant (e.g. "1 tenant" instead of all).
			const isAdminPath = pathname.startsWith('/admin') || pathname.startsWith('/api/admin');

		// ── Demo mode ───────────────────────────────────────────────────────────
		// Visitors with the demo cookie bypass the auth check entirely.
		// Wallet add/delete/sync mutations are allowed so visitors can explore
		// with their own addresses (method and path, see ./demoMutations.ts).
		// All other mutations remain blocked.
		// Skipped entirely when a real auth session exists.
		if (!userId && isDemoRequest(request)) {
			const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method.toUpperCase());
			if (isMutation && pathname.startsWith('/api/')) {
				const isDemoAllowed = isDemoMutationAllowed(request.method, pathname);
				if (!isDemoAllowed) {
					return finish(
						applySecurityHeaders(
							new Response(
								JSON.stringify({
									error: 'Sign up free to unlock all features.',
									// What a form shows: every visitor shares the demo, so nothing is saved.
									message: DEMO_READ_ONLY_MESSAGE,
									demo: true,
								}),
								{ status: 403, headers: { 'Content-Type': 'application/json' } },
							),
						),
					);
				}
			}
			// Let the route handler render with the demo tenant.
			return proceedWith(DEMO_TENANT_ID);
		}
		// ── End demo mode ────────────────────────────────────────────────────────
		if (!userId) {
			if (pathname.startsWith('/api/')) {
				return finish(
					applySecurityHeaders(
						new Response(JSON.stringify({ error: 'Unauthorized' }), {
							status: 401,
							headers: { 'Content-Type': 'application/json' },
						}),
					),
				);
			}
			// PetroTins dashboard → PetroTins login page (only while PetroTins is public; while it
			// is owner-only, src/middleware.ts has already answered 404 for a signed-out visitor)
			if (PETRO_TINS_PUBLIC && pathname.startsWith('/dashboard/petro-tins')) {
				return finish(Response.redirect(`https://${canonicalHost}/petro-tins${cutQuery ? `?${cutQuery}` : ''}`, 303));
			}
			// Agentics dashboard, account page and Billing & Plan → the Agentics sign-in (titled for Agentics), not the general /login.
			const oneSlashes = pathname.replace(/\/{2,}/g, '/'); // `//agentics/account` is the same page
			const agenticsPage = oneSlashes.replace(/\/+$/, '');
			if (pathname === '/dashboard/agentics' || pathname.startsWith('/dashboard/agentics/') || agenticsPage === '/agentics/account' || agenticsPage === '/agentics/billing') {
				const next = encodeURIComponent(oneSlashes.replace(/(.)\/+$/, '$1'));
				return finish(Response.redirect(`https://${canonicalHost}/agentics/login?next=${next}${cutQuery ? `&${cutQuery}` : ''}`, 303));
			}
			// Verify dashboard → the Verify login (titled for Verify), not the general
			// /login. Alert emails and old links point at /dashboard/verify directly.
			if (pathname === '/dashboard/verify' || pathname.startsWith('/dashboard/verify/')) {
				const next = encodeURIComponent(pathname);
				return finish(Response.redirect(`https://${canonicalHost}/verify/login?next=${next}${cutQuery ? `&${cutQuery}` : ''}`, 303));
			}
			// Preserve the intended destination so sign-in returns there (login.astro
			// sanitizes `next` to an internal path). Otherwise everyone lands on the
			// default /dashboard/vault — e.g. a Verify visitor never reaches their dashboard.
			// No `error=` param: a signed-out visitor isn't an error, just needs to sign in
			// (an "error=missing" in the URL reads as "broken" to a new customer).
			const next = encodeURIComponent(pathname);
			// A cut session gets the explanation in the account's own language (/es, /fr).
			const loginPath = cutQuery && cutUserId ? loginPathForLang(await getUserLang(cutUserId)) : '/login';
			return finish(Response.redirect(`https://${canonicalHost}${loginPath}?next=${next}${cutQuery ? `&${cutQuery}` : ''}`, 303));
		}

		const tenantState = await getTenantStateDetails(userId);
		let redirectDecision = 'allow';

		if (pathname.startsWith('/onboarding/')) {
			if (tenantState.onboardingComplete) {
				redirectDecision = 'redirect_dashboard';
				console.log('[tenant-route]', {
					userId,
					activeTenantId: tenantState.activeTenantId,
					hasTenant: tenantState.hasTenant,
					onboardingComplete: tenantState.onboardingComplete,
					pathname,
					redirectDecision,
				});
				// Set-up already finished: go on to where the account was headed (the Vault by default).
				return finish(Response.redirect(`https://${canonicalHost}${afterSetupPath(url.searchParams.get('next'))}`, 303));
			}
			redirectDecision = 'allow_onboarding';
			console.log('[tenant-route]', {
				userId,
				activeTenantId: tenantState.activeTenantId,
				hasTenant: tenantState.hasTenant,
				onboardingComplete: tenantState.onboardingComplete,
				pathname,
				redirectDecision,
			});
			return proceedWith(isAdminPath ? null : (tenantState.activeTenantId ?? null));
		}

		if (pathname.startsWith('/dashboard/')) {
			if (!tenantState.onboardingComplete) {
				redirectDecision = 'redirect_onboarding';
				console.log('[tenant-route]', {
					userId,
					activeTenantId: tenantState.activeTenantId,
					hasTenant: tenantState.hasTenant,
					onboardingComplete: tenantState.onboardingComplete,
					pathname,
					redirectDecision,
				});
				// Keep the page the account asked for, so finishing set-up returns there
				// (a new Verify or Agentics account would otherwise land in the Vault).
				return finish(Response.redirect(`https://${canonicalHost}${setupPathFor(pathname + url.search)}`, 303));
			}
			redirectDecision = 'allow_dashboard';
		}

		console.log('[tenant-route]', {
			userId,
			activeTenantId: tenantState.activeTenantId,
			hasTenant: tenantState.hasTenant,
			onboardingComplete: tenantState.onboardingComplete,
			pathname,
			redirectDecision,
		});
		return proceedWith(isAdminPath ? null : (tenantState.activeTenantId ?? null));
	} finally {
		if (finalResponse) {
			await writeRequestAnalyticsBestEffort(context.request, finalResponse, startedAt);
		}
	}
});

async function writeRequestAnalyticsBestEffort(request: Request, response: Response, startedAt: number) {
	try {
		await writeRequestAnalytics(request, response, startedAt);
	} catch (error) {
		console.warn('[analytics] write failed', error instanceof Error ? error.message : String(error));
	}
}

async function writeRequestAnalytics(request: Request, response: Response, startedAt: number) {
	const url = new URL(request.url);
	const pathname = url.pathname;
	const routeKey = normalizeRouteKey(pathname);
	const method = request.method.toUpperCase();
	const status = response.status;
	const ms = Math.max(0, Date.now() - startedAt);
	const ts = new Date().toISOString();
	const day = ts.slice(0, 10);

	const ipRaw = getClientIp(request);
	const ipHash = hashWithSalt(ipRaw ?? 'no-ip');
	const uaHash = hashWithSalt(request.headers.get('user-agent') ?? 'no-ua');
	const geo = await getCountryForIpHash(ipHash, ipRaw);
	const countryCode = geo.countryCode;

	await db.execute({
		sql: `
			INSERT INTO request_agg_daily (
				day, route_key, method, status, country_code, count, ms_total, ms_max
			) VALUES (?, ?, ?, ?, ?, 1, ?, ?)
			ON CONFLICT(day, route_key, method, status, country_code) DO UPDATE SET
				count = request_agg_daily.count + 1,
				ms_total = request_agg_daily.ms_total + excluded.ms_total,
				ms_max = CASE WHEN excluded.ms_max > request_agg_daily.ms_max THEN excluded.ms_max ELSE request_agg_daily.ms_max END
		`,
		args: [day, routeKey, method, status, countryCode, ms, ms],
	});

	if (!isDetailedAnalyticsRoute(routeKey)) {
		return;
	}

	await db.execute({
		sql: `
			INSERT INTO request_log (
				ts, route, route_key, method, status, ms, ip_hash, ua_hash, country_code, wallet_address, cache_hit
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`,
		args: [
			ts,
			pathname,
			routeKey,
			method,
			status,
			ms,
			ipHash,
			uaHash,
			countryCode,
			null, // wallet_address: no longer logged (see isDetailedAnalyticsRoute)
			geo.cacheHit ? 1 : 0,
		],
	});
}
