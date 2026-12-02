import { describe, it, expect, vi, beforeEach } from 'vitest';

// The Research page's Dataset Health Check reads GET /api/research/diagnostics and
// renders only when the body carries `ok`. With a stale-tolerant read, getCache
// answers a wrapper { value, isStale, ... }; the endpoint once sent that wrapper
// as the body, so every cache hit reached the page as { value: null, cached: true }
// and the Health Check stayed empty. These tests pin the unwrapped shape.

const state = vi.hoisted(() => ({
	session: { tenantId: 'tenant-1' } as { tenantId: string } | null,
	stored: null as null | { ok: boolean; updatedAt: string; coverage: unknown[] },
	stale: false,
	reads: 0,
}));

vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => state.session }));
vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: { sql: string }) => {
			throw new Error(`a cache hit must not query the database: ${stmt.sql.slice(0, 60)}`);
		},
	},
}));
vi.mock('@/lib/tursoCache', () => ({
	getCache: async () => {
		state.reads += 1;
		return { value: state.stored, isStale: state.stale, updatedAt: null, expiresAt: null };
	},
	setCache: async () => {},
}));

import { GET } from '../../src/pages/api/research/diagnostics';

let tenantCounter = 0;
const call = async () => {
	const res = await (GET as any)({ request: new Request('https://almstins.test/api/research/diagnostics') });
	return { status: res.status, body: await res.json() };
};

beforeEach(() => {
	// A fresh tenant per test: the endpoint keeps a per-tenant in-memory cache.
	tenantCounter += 1;
	state.session = { tenantId: `tenant-${tenantCounter}` };
	state.stored = { ok: true, updatedAt: '2026-12-02T15:00:00.000Z', coverage: [{ source: 'coinbase' }] };
	state.stale = false;
	state.reads = 0;
});

describe('GET /api/research/diagnostics on a cache hit', () => {
	it('answers with the stored diagnostics, not the cache wrapper', async () => {
		const { status, body } = await call();
		expect(status).toBe(200);
		expect(body.ok).toBe(true);
		expect(body.coverage).toEqual([{ source: 'coinbase' }]);
		expect(body.updatedAt).toBe('2026-12-02T15:00:00.000Z');
		expect(body.cached).toBe(true);
		expect(body.stale).toBe(false);
		expect(body).not.toHaveProperty('value');
		expect(body).not.toHaveProperty('isStale');
	});

	it('says when the stored diagnostics are past their fresh window', async () => {
		state.stale = true;
		const { body } = await call();
		expect(body.ok).toBe(true);
		expect(body.stale).toBe(true);
	});

	it('keeps the unwrapped diagnostics in memory, so the second read skips the cache table', async () => {
		const first = await call();
		const second = await call();
		expect(state.reads).toBe(1);
		expect(second.body.ok).toBe(true);
		expect(second.body.coverage).toEqual(first.body.coverage);
		expect(second.body).not.toHaveProperty('value');
	});
});
