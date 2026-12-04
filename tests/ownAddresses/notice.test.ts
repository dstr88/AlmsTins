import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * GET and POST /api/own-addresses/notice: the Vault's reminder of an add refused at the plan's tin
 * limit. Null when nothing is open; the plan's label and limit added for the wording; close stores
 * the closing; the demo cannot close. Store and plan replaced by stubs. Invented values.
 */

const state = vi.hoisted(() => ({
	tenant: 'tenant-a' as string | null,
	demo: false,
	open: null as null | { count: number; address: string; chain: string; foundFromWalletId: string },
	closed: 0,
}));

vi.mock('@/lib/requireTenantSession', () => ({
	requireTenantSession: async () => (state.tenant ? { tenantId: state.tenant, isDemo: state.demo } : null),
}));
vi.mock('@/lib/ownAddresses/store', () => ({
	openLimitNotice: async () => state.open,
	closeLimitNotices: async () => { state.closed += 1; state.open = null; },
}));
vi.mock('@/lib/subscriptions', () => ({
	getActivePlan: async () => ({ id: 'free', label: 'Free', walletLimit: 3 }),
}));

async function call(method: 'GET' | 'POST', body?: unknown) {
	const mod = await import('../../src/pages/api/own-addresses/notice');
	const request = new Request('https://app.test/api/own-addresses/notice', method === 'POST'
		? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
		: { method });
	const res = await mod[method]({ request } as never);
	return { status: res.status, body: await res.json() };
}

beforeEach(() => {
	state.tenant = 'tenant-a';
	state.demo = false;
	state.open = null;
	state.closed = 0;
});

describe('/api/own-addresses/notice', () => {
	it('signed out: 401', async () => {
		state.tenant = null;
		expect((await call('GET')).status).toBe(401);
	});

	it('nothing open: notice null', async () => {
		expect((await call('GET')).body).toEqual({ ok: true, notice: null });
	});

	it('an open notice carries the plan label and limit', async () => {
		state.open = { count: 2, address: 'bc1qexampleexampleexampleexampleexample00', chain: 'bitcoin', foundFromWalletId: 'w-a' };
		expect((await call('GET')).body).toEqual({ ok: true, notice: { ...state.open, planLabel: 'Free', limit: 3 } });
	});

	it('close stores the closing', async () => {
		state.open = { count: 1, address: 'bc1qexampleexampleexampleexampleexample00', chain: 'bitcoin', foundFromWalletId: 'w-a' };
		expect((await call('POST', { action: 'close' })).body).toEqual({ ok: true });
		expect(state.closed).toBe(1);
		expect((await call('GET')).body.notice).toBeNull();
	});

	it('an unknown action is refused, and the demo cannot close', async () => {
		expect((await call('POST', { action: 'open' })).status).toBe(400);
		state.demo = true;
		expect((await call('POST', { action: 'close' })).status).toBe(403);
		expect(state.closed).toBe(0);
	});
});
