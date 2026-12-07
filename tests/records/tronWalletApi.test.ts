import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALICE, BOB } from '../tron/fixtures';

/**
 * Adding a Tron wallet.
 *
 * A Tron address (T and 33 base58 characters) also has a Solana address's shape. It is recognized
 * by its shape whatever chains the form sent, checked by its base58check checksum (a typo fails),
 * and stored once per tenant, exactly as given (base58 keeps its case), tagged ['tron'] and nothing
 * else. A Tron wallet's address and chain cannot be edited, and no other wallet can be edited into
 * a Tron address.
 *
 * Hermetic: '@/lib/db' is a small stub. Invented addresses. No network.
 */

const TENANT = 'tenant-a';
const OTHER = 'tenant-b';

const state = vi.hoisted(() => ({ wallets: [] as Array<Record<string, unknown>>, calls: [] as Array<{ sql: string; args: unknown[] }> }));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: string | { sql: string; args?: unknown[] }) => {
			const sql = typeof stmt === 'string' ? stmt : stmt.sql;
			const args = typeof stmt === 'string' ? [] : stmt.args ?? [];
			state.calls.push({ sql, args });
			if (/^\s*SELECT COUNT/i.test(sql)) return { rows: [{ cnt: 0 }] };
			if (/SELECT id FROM wallets WHERE tenant_id = \? AND address = \?/i.test(sql)) {
				return { rows: state.wallets.filter((w) => w.tenant_id === args[0] && w.address === args[1]).map((w) => ({ id: w.id })) };
			}
			if (/SELECT address, chains FROM wallets WHERE id = \? AND tenant_id = \?/i.test(sql)) {
				return { rows: state.wallets.filter((w) => w.id === args[0] && w.tenant_id === args[1]) };
			}
			if (/^\s*INSERT INTO wallets/i.test(sql)) {
				const [tenant_id, address, label, chains, is_default] = args;
				const row = { id: `w-${state.wallets.length + 1}`, tenant_id, address, label, chains, is_default, wallet_type: 'onchain', created_at: '2026-12-07' };
				state.wallets.push(row);
				return { rows: [row] };
			}
			if (/^\s*UPDATE wallets SET/i.test(sql)) return { rows: [{ id: args.at(-2), address: 'x', label: 'x', chains: '[]', is_default: 0, created_at: '' }] };
			return { rows: [], rowsAffected: 0 };
		},
	},
}));
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => ({ tenantId: TENANT, isDemo: false }) }));
vi.mock('@/lib/walletOwnership', () => ({ requireWalletOwnedByTenant: async () => {} }));
vi.mock('@/lib/subscriptions', () => ({ checkWalletLimit: async () => ({ allowed: true }) }));
vi.mock('@/lib/walletOwnerLabel', () => ({
	OWNER_LABEL_MAX: 60,
	ownerLabelDemoBlocked: () => false,
	ownerLabelDemoResponse: () => new Response('demo', { status: 403 }),
	ownerLabelWriteAllowed: () => true,
	parseOwnerLabel: () => ({ ok: true, value: null }),
	removeWalletIdentity: async () => {},
	writeWalletOwnerLabel: async () => {},
}));

const post = async (body: unknown) => {
	const { POST } = await import('../../src/pages/api/wallets');
	const res = await POST({ request: new Request('https://app.test/api/wallets', { method: 'POST', body: JSON.stringify(body) }) } as never);
	return { status: res.status, body: await res.json() };
};
const patch = async (id: string, body: unknown) => {
	const { PATCH } = await import('../../src/pages/api/wallets/[id]');
	const res = await PATCH({ params: { id }, request: new Request('https://app.test/x', { method: 'PATCH', body: JSON.stringify(body) }) } as never);
	return { status: res.status, body: await res.json() };
};

beforeEach(() => {
	vi.resetModules();
	state.wallets = [];
	state.calls = [];
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('POST /api/wallets with a Tron address', () => {
	it('adds it as a Tron wallet, whatever chains the form sent', async () => {
		for (const chains of [undefined, ['solana'], ['tron'], ['trx'], ['ethereum', 'polygon']]) {
			state.wallets = [];
			const { status, body } = await post({ address: ` ${ALICE} `, chains });
			expect(status, JSON.stringify(chains)).toBe(201);
			expect(body).toMatchObject({ address: ALICE, chains: ['tron'] });
			expect(state.wallets[0]).toMatchObject({ tenant_id: TENANT, address: ALICE, chains: JSON.stringify(['tron']) });
		}
	});

	it('takes the label the owner gave it', async () => {
		const { body } = await post({ address: ALICE, label: 'Savings' });
		expect(body.label).toBe('Savings');
	});

	it('refuses an address with a typo, and stores nothing', async () => {
		const typo = ALICE.slice(0, -1) + (ALICE.at(-1) === 'a' ? 'b' : 'a');
		const { status, body } = await post({ address: typo });
		expect(status).toBe(400);
		expect(body.message).toMatch(/not a valid Tron address/);
		expect(state.wallets).toHaveLength(0);
	});

	it('refuses something else sent with the Tron chain', async () => {
		const { status } = await post({ address: '0x' + 'ab'.repeat(20), chains: ['tron'] });
		expect(status).toBe(400);
		expect(state.wallets).toHaveLength(0);
	});

	it('refuses the same address twice for one tenant, and looks only in that tenant', async () => {
		state.wallets.push({ id: 'w-other', tenant_id: OTHER, address: ALICE, chains: JSON.stringify(['tron']) });
		expect((await post({ address: ALICE })).status).toBe(201);
		const again = await post({ address: ALICE });
		expect(again.status).toBe(409);
		expect(again.body.code).toBe('DUPLICATE_ADDRESS');
		const lookups = state.calls.filter((c) => /SELECT id FROM wallets WHERE tenant_id = \?/.test(c.sql));
		expect(lookups.every((c) => c.args[0] === TENANT)).toBe(true);
	});
});

describe('PATCH /api/wallets/{id} and Tron', () => {
	it('lets a Tron wallet change its label only', async () => {
		state.wallets.push({ id: 'w-1', tenant_id: TENANT, address: ALICE, chains: JSON.stringify(['tron']) });
		expect((await patch('w-1', { chains: ['solana'] })).status).toBe(400);
		expect((await patch('w-1', { address: BOB })).status).toBe(400);
		expect((await patch('w-1', { chains: ['tron'] })).status).toBe(200);
		expect((await patch('w-1', { label: 'Renamed' })).status).toBe(200);
	});

	it('never turns another wallet into a Tron wallet', async () => {
		state.wallets.push({ id: 'w-2', tenant_id: TENANT, address: '0x' + 'cd'.repeat(20), chains: JSON.stringify(['ethereum']) });
		expect((await patch('w-2', { address: ALICE })).status).toBe(400);
		expect((await patch('w-2', { chains: ['tron'] })).status).toBe(400);
	});
});
