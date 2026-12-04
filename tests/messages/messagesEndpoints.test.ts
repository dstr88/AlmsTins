import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * The Messages endpoints (src/pages/api/messages/) over a stubbed database: every query is bound
 * to the tenant AND the signed-in member, opening a message sets read_at once, the unread count is
 * cached 60 seconds per member and forgotten when a message is marked read, the demo tenant reads
 * its invented sample and can mark nothing, and the list pages at 50.
 */

type Stmt = { sql: string; args: unknown[] };

const state = vi.hoisted(() => ({
	tenant: { tenantId: 'tenant-a', isDemo: false } as { tenantId: string; isDemo?: boolean } | null,
	auth: { user: { id: 'user-1' }, tenantId: 'tenant-a' } as { user: { id: string } | null; tenantId: string } | null,
	rows: [] as Record<string, unknown>[],
	count: 0,
	rowsAffected: 0,
	calls: [] as Stmt[],
}));

vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => state.tenant }));
vi.mock('@/lib/authSession', () => ({ getAuthSession: async () => state.auth }));
vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: Stmt) => {
			state.calls.push(stmt);
			if (/^\s*SELECT COUNT/i.test(stmt.sql)) return { rows: [{ cnt: state.count }], rowsAffected: 0 };
			if (/^\s*UPDATE/i.test(stmt.sql)) return { rows: [], rowsAffected: state.rowsAffected };
			return { rows: state.rows, rowsAffected: 0 };
		},
	},
}));

import { GET as list } from '../../src/pages/api/messages/index';
import { GET as one } from '../../src/pages/api/messages/[id]';
import { POST as readAll } from '../../src/pages/api/messages/read-all';
import { GET as unread } from '../../src/pages/api/messages/unread';
import { PAGE_SIZE, UNREAD_CACHE_MS, resetUnreadCache } from '../../src/lib/messagesInbox';
import { demoAccountMessages, DEMO_MESSAGE_SENT_TO } from '../../src/lib/demoAccountMessages';

const req = (path: string, init?: RequestInit) => new Request(`https://almstins.test${path}`, init);
const body = async (res: Response) => ({ status: res.status, body: await res.json() });

const row = (over: Partial<Record<string, unknown>> = {}) => ({
	id: 'm-1',
	kind: 'aave_liquidation',
	subject: 'Aave liquidation recorded',
	body_text: 'Aave liquidated part of your collateral.',
	lang: 'en',
	sent_to: 'member@example.com',
	status: 'sent',
	created_at: '2026-11-04T10:00:00.000Z',
	attempted_at: '2026-11-04T10:00:00.000Z',
	read_at: null,
	...over,
});

beforeEach(() => {
	state.tenant = { tenantId: 'tenant-a', isDemo: false };
	state.auth = { user: { id: 'user-1' }, tenantId: 'tenant-a' };
	state.rows = [];
	state.count = 0;
	state.rowsAffected = 0;
	state.calls = [];
	resetUnreadCache();
});

describe('who may read', () => {
	it('answers 401 to the list and to a message with no session', async () => {
		state.tenant = null;
		expect((await list({ request: req('/api/messages') } as any)).status).toBe(401);
		expect((await one({ request: req('/api/messages/m-1'), params: { id: 'm-1' } } as any)).status).toBe(401);
		expect((await readAll({ request: req('/api/messages/read-all', { method: 'POST' }) } as any)).status).toBe(401);
		expect(state.calls).toEqual([]);
	});

	it('the badge gets unread: 0 with no session, never an error', async () => {
		state.tenant = null;
		const r = await body(await unread({ request: req('/api/messages/unread') } as any));
		expect(r).toEqual({ status: 200, body: { ok: false, unread: 0 } });
	});

	it('a signed-in session with no user id is refused', async () => {
		state.auth = { user: null, tenantId: 'tenant-a' };
		expect((await list({ request: req('/api/messages') } as any)).status).toBe(401);
	});
});

describe('GET /api/messages', () => {
	it('is scoped to the tenant and the signed-in member, newest first, 50 per page', async () => {
		state.rows = [row()];
		const r = await body(await list({ request: req('/api/messages') } as any));
		expect(r.status).toBe(200);
		expect(r.body.ok).toBe(true);
		expect(r.body.pageSize).toBe(50);
		expect(PAGE_SIZE).toBe(50);
		const stmt = state.calls[0];
		expect(stmt.sql).toMatch(/FROM account_messages/);
		expect(stmt.sql).toMatch(/tenant_id = \?/);
		expect(stmt.sql).toMatch(/user_id = \?/);
		expect(stmt.sql).toMatch(/ORDER BY created_at DESC, id DESC/); // first write, so a retry does not reorder
		expect(stmt.args.slice(0, 2)).toEqual(['tenant-a', 'user-1']);
		expect(stmt.args[2]).toBe(51); // one past the page, to know whether there is another
		expect(stmt.args[3]).toBe(0);
		expect(r.body.messages[0]).toEqual({
			id: 'm-1',
			kind: 'aave_liquidation',
			subject: 'Aave liquidation recorded',
			sentTo: 'member@example.com',
			status: 'sent',
			attemptedAt: '2026-11-04T10:00:00.000Z',
			readAt: null,
		});
		expect(r.body.messages[0]).not.toHaveProperty('bodyText');
	});

	it('pages: 51 rows back means hasMore, and only 50 are sent; page 3 skips 100', async () => {
		state.rows = Array.from({ length: 51 }, (_, i) => row({ id: `m-${i}` }));
		const r = await body(await list({ request: req('/api/messages?page=3') } as any));
		expect(r.body.page).toBe(3);
		expect(r.body.hasMore).toBe(true);
		expect(r.body.messages).toHaveLength(50);
		expect(state.calls[0].args[3]).toBe(100);
	});

	it('a page under 50 rows has no more; a bad page number reads as 1', async () => {
		state.rows = [row()];
		const r = await body(await list({ request: req('/api/messages?page=zero') } as any));
		expect(r.body.page).toBe(1);
		expect(r.body.hasMore).toBe(false);
		expect(state.calls[0].args[3]).toBe(0);
	});
});

describe('GET /api/messages/:id', () => {
	it('reads the member’s row and sets read_at once, forgetting the cached unread count', async () => {
		state.rows = [row()];
		state.count = 3;
		// Warm the badge cache first.
		expect((await body(await unread({ request: req('/api/messages/unread') } as any))).body.unread).toBe(3);
		state.calls = [];

		const r = await body(await one({ request: req('/api/messages/m-1'), params: { id: 'm-1' } } as any));
		expect(r.status).toBe(200);
		expect(r.body.message.bodyText).toBe('Aave liquidated part of your collateral.');
		expect(r.body.message.readAt).toBeTruthy();
		const [select, update] = state.calls;
		expect(select.sql).toMatch(/WHERE id = \? AND tenant_id = \? AND user_id = \?/);
		expect(select.args).toEqual(['m-1', 'tenant-a', 'user-1']);
		expect(update.sql).toMatch(/UPDATE account_messages SET read_at = \?/);
		expect(update.sql).toMatch(/read_at IS NULL/);
		expect(update.args.slice(1)).toEqual(['m-1', 'tenant-a', 'user-1']);

		// The badge asks the database again, instead of serving the stale 3.
		state.count = 2;
		state.calls = [];
		expect((await body(await unread({ request: req('/api/messages/unread') } as any))).body.unread).toBe(2);
		expect(state.calls).toHaveLength(1);
	});

	it('a row already read keeps its first read_at and issues no UPDATE', async () => {
		state.rows = [row({ read_at: '2026-11-01T00:00:00.000Z' })];
		const r = await body(await one({ request: req('/api/messages/m-1'), params: { id: 'm-1' } } as any));
		expect(r.body.message.readAt).toBe('2026-11-01T00:00:00.000Z');
		expect(state.calls.filter((c) => /UPDATE/i.test(c.sql))).toHaveLength(0);
	});

	it('404 for an id that is not this member’s, and for an empty id', async () => {
		state.rows = [];
		expect((await one({ request: req('/api/messages/other'), params: { id: 'other' } } as any)).status).toBe(404);
		expect((await one({ request: req('/api/messages/'), params: { id: '' } } as any)).status).toBe(404);
	});
});

describe('GET /api/messages/unread', () => {
	it('counts the member’s unread rows and caches the count for 60 seconds', async () => {
		state.count = 4;
		const first = await body(await unread({ request: req('/api/messages/unread') } as any));
		expect(first.body).toEqual({ ok: true, unread: 4 });
		expect(state.calls[0].sql).toMatch(/read_at IS NULL/);
		expect(state.calls[0].args).toEqual(['tenant-a', 'user-1']);
		state.count = 9;
		const second = await body(await unread({ request: req('/api/messages/unread') } as any));
		expect(second.body.unread).toBe(4);
		expect(state.calls).toHaveLength(1);
		expect(UNREAD_CACHE_MS).toBe(60_000);
	});

	it('two members of one tenant each get their own count', async () => {
		state.count = 1;
		expect((await body(await unread({ request: req('/api/messages/unread') } as any))).body.unread).toBe(1);
		state.auth = { user: { id: 'user-2' }, tenantId: 'tenant-a' };
		state.count = 6;
		expect((await body(await unread({ request: req('/api/messages/unread') } as any))).body.unread).toBe(6);
		expect(state.calls[1].args).toEqual(['tenant-a', 'user-2']);
	});
});

describe('POST /api/messages/read-all', () => {
	it('marks every unread row of the member and reports how many', async () => {
		state.rowsAffected = 5;
		const r = await body(await readAll({ request: req('/api/messages/read-all', { method: 'POST' }) } as any));
		expect(r).toEqual({ status: 200, body: { ok: true, marked: 5 } });
		expect(state.calls[0].sql).toMatch(/UPDATE account_messages SET read_at = \?\s+WHERE tenant_id = \? AND user_id = \? AND read_at IS NULL/);
		expect(state.calls[0].args.slice(1)).toEqual(['tenant-a', 'user-1']);
	});
});

describe('the demo tenant', () => {
	beforeEach(() => {
		state.tenant = { tenantId: 'demo-00000000000000000000000000000001', isDemo: true };
		state.auth = null;
	});

	it('reads the invented sample without touching the database', async () => {
		const r = await body(await list({ request: req('/api/messages') } as any));
		expect(r.status).toBe(200);
		expect(r.body.messages.map((m: any) => m.kind)).toEqual(['aave_liquidation', 'aave_health', 'price_alert']);
		expect(r.body.messages.every((m: any) => m.sentTo === DEMO_MESSAGE_SENT_TO)).toBe(true);
		expect(state.calls).toEqual([]);
	});

	it('reads one message in the cookie language and marks nothing read', async () => {
		const r = await body(await one({
			request: req('/api/messages/demo-msg-0003', { headers: { cookie: 'almstins-demo=1; almstins-lang=es' } }),
			params: { id: 'demo-msg-0003' },
		} as any));
		expect(r.status).toBe(200);
		expect(r.body.message.subject).toBe(demoAccountMessages('es')[0].subject);
		expect(r.body.message.readAt).toBeNull();
		expect(state.calls).toEqual([]);
	});

	it('cannot mark all read: 403 demo_readonly', async () => {
		const r = await body(await readAll({ request: req('/api/messages/read-all', { method: 'POST' }) } as any));
		expect(r).toEqual({ status: 403, body: { ok: false, error: 'demo_readonly' } });
		expect(state.calls).toEqual([]);
	});

	it('its unread count is the sample’s one unread message', async () => {
		const r = await body(await unread({ request: req('/api/messages/unread') } as any));
		expect(r.body).toEqual({ ok: true, unread: 1 });
	});
});
