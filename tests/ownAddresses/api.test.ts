import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * GET and POST /api/wallets/[id]/own-addresses: owner only, Bitcoin and Litecoin only, a fake
 * explorer over the real walk and store code, and the plan's tin limit (Dec 4, 2026: at the limit
 * nothing is written, no wallet and no label, and the row is marked limit_refused so the Vault shows
 * the notice). An in-memory stand-in for the database; no network. Every value invented.
 */

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
	tenant: 'tenant-a' as string | null,
	demo: false,
	wallets: [] as Row[],
	labels: [] as Row[],
	suggestions: [] as Row[],
	syncs: [] as string[],
	limitAllowed: true,
}));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: { sql: string; args?: unknown[] }) => {
			const sql = stmt.sql.replace(/\s+/g, ' ');
			const a = stmt.args ?? [];
			if (/^CREATE /i.test(sql)) return { rows: [] };
			if (/SELECT 1 FROM wallets WHERE id = \? AND tenant_id = \?/i.test(sql)) return { rows: state.wallets.filter((w) => w.id === a[0] && w.tenant_id === a[1]).map(() => ({ 1: 1 })) };
			if (/SELECT address, chains FROM wallets WHERE id = \? AND tenant_id = \?/i.test(sql)) return { rows: state.wallets.filter((w) => w.id === a[0] && w.tenant_id === a[1]) };
			if (/SELECT address FROM wallets WHERE tenant_id = \?/i.test(sql)) return { rows: state.wallets.filter((w) => w.tenant_id === a[0]) };
			if (/SELECT id FROM wallets WHERE tenant_id = \? AND address = \?/i.test(sql)) return { rows: state.wallets.filter((w) => w.tenant_id === a[0] && w.address === a[1]) };
			if (/INSERT INTO wallets/i.test(sql)) { state.wallets.push({ id: a[0], tenant_id: a[1], address: a[2], label: a[3], chains: a[4] }); return { rows: [] }; }
			if (/SELECT address, category FROM address_labels WHERE tenant_id = \?/i.test(sql)) return { rows: state.labels.filter((l) => l.tenant_id === a[0]) };
			if (/INSERT INTO address_labels/i.test(sql)) { state.labels.push({ id: a[0], tenant_id: a[1], address: a[2], label: a[3], source: 'found', category: 'own_wallet', chain: a[4] }); return { rows: [] }; }
			if (/INSERT INTO own_address_suggestions/i.test(sql)) {
				const [id, tenant_id, chain, address, found_from, rule, confidence, evidence_json, hop, balance_sats, funded_count, created_at, updated_at] = a;
				const existing = state.suggestions.find((s) => s.tenant_id === tenant_id && s.chain === chain && s.address === address);
				if (existing) Object.assign(existing, { rule, confidence, evidence_json, hop, balance_sats, funded_count, updated_at });
				else state.suggestions.push({ id, tenant_id, chain, address, found_from, rule, confidence, evidence_json, hop, balance_sats, funded_count, status: 'suggested', notice_closed_at: null, created_at, updated_at });
				return { rows: [] };
			}
			if (/SELECT \* FROM own_address_suggestions WHERE tenant_id = \? AND chain = \? AND address = \?/i.test(sql)) return { rows: state.suggestions.filter((s) => s.tenant_id === a[0] && s.chain === a[1] && s.address === a[2]) };
			if (/SELECT \* FROM own_address_suggestions WHERE tenant_id = \? AND chain = \?/i.test(sql)) return { rows: state.suggestions.filter((s) => s.tenant_id === a[0] && s.chain === a[1]) };
			if (/UPDATE own_address_suggestions SET status = \?/i.test(sql)) {
				for (const s of state.suggestions) if (s.tenant_id === a[2] && s.chain === a[3] && s.address === a[4]) Object.assign(s, { status: a[0], notice_closed_at: null, updated_at: a[1] });
				return { rows: [] };
			}
			if (/UPDATE own_address_suggestions SET notice_closed_at = \?/i.test(sql)) {
				for (const s of state.suggestions) if (s.tenant_id === a[2] && s.status === 'limit_refused' && s.notice_closed_at == null) Object.assign(s, { notice_closed_at: a[0] });
				return { rows: [] };
			}
			if (/SELECT address, chain, found_from FROM own_address_suggestions/i.test(sql)) return { rows: state.suggestions.filter((s) => s.tenant_id === a[0] && s.status === 'limit_refused' && s.notice_closed_at == null) };
			throw new Error(`unexpected sql in test: ${sql.slice(0, 80)}`);
		},
	},
}));
vi.mock('@/lib/tursoCache', () => ({ getCache: async () => null, setCache: async () => {} }));
vi.mock('@/lib/requireTenantSession', () => ({
	requireTenantSession: async () => (state.tenant ? { tenantId: state.tenant, isDemo: state.demo } : null),
}));
vi.mock('@/lib/subscriptions', () => ({
	checkWalletLimit: async () => state.limitAllowed
		? { allowed: true, current: 2, limit: 3, plan: { id: 'free', label: 'Free', walletLimit: 3 } }
		: { allowed: false, current: 3, limit: 3, plan: { id: 'free', label: 'Free', walletLimit: 3 }, message: "You've reached the 3-tin limit on the Free plan. Upgrade to add more." },
	getActivePlan: async () => ({ id: 'free', label: 'Free', walletLimit: 3 }),
}));
vi.mock('@/lib/sync/syncBtcAddress', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@/lib/sync/syncBtcAddress')>();
	return { ...actual, syncUtxoWallet: async (_t: string, walletId: string) => { state.syncs.push(walletId); return {}; } };
});

const START = 'bc1qstartstartstartstartstartstartstart00';
const SIBLING = 'bc1qsiblingsiblingsiblingsiblingsibling00';
const CHANGE = 'bc1qchangechangechangechangechangechange0';
const SHOP = 'bc1qshopshopshopshopshopshopshopshopshop00';

function tx(txid: string, vin: Array<[string, number]>, vout: Array<[string, number]>) {
	return {
		txid,
		status: { confirmed: true, block_time: 1_700_000_000 },
		vin: vin.map(([a, v]) => ({ prevout: { scriptpubkey_address: a, value: v, scriptpubkey_type: 'v0_p2wpkh' } })),
		vout: vout.map(([a, v]) => ({ scriptpubkey_address: a, value: v, scriptpubkey_type: 'v0_p2wpkh' })),
	};
}
/** START and SIBLING spend together, paying SHOP a round 0.01 BTC with the odd change to CHANGE. */
const TXS: Record<string, ReturnType<typeof tx>[]> = {
	[START]: [tx('aaaa', [[START, 600_000], [SIBLING, 700_000]], [[SHOP, 1_000_000], [CHANGE, 299_000]])],
	[SIBLING]: [tx('aaaa', [[START, 600_000], [SIBLING, 700_000]], [[SHOP, 1_000_000], [CHANGE, 299_000]])],
	[CHANGE]: [],
};
const FUNDED: Record<string, number> = { [SIBLING]: 1, [CHANGE]: 1, [SHOP]: 40 };

async function route() {
	return import('../../src/pages/api/wallets/[id]/own-addresses');
}
async function get(id: string, query = '') {
	const { GET } = await route();
	const res = await GET({ params: { id }, request: new Request(`https://app.test/api/wallets/${id}/own-addresses${query}`) } as never);
	return { status: res.status, body: await res.json() };
}
async function post(id: string, body: unknown) {
	const { POST } = await route();
	const res = await POST({
		params: { id },
		request: new Request(`https://app.test/api/wallets/${id}/own-addresses`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
	} as never);
	return { status: res.status, body: await res.json() };
}

beforeEach(async () => {
	state.tenant = 'tenant-a';
	state.demo = false;
	state.limitAllowed = true;
	state.syncs = [];
	state.labels = [];
	state.suggestions = [];
	state.wallets = [
		{ id: 'w-a', tenant_id: 'tenant-a', address: START, chains: JSON.stringify(['bitcoin']) },
		{ id: 'w-b', tenant_id: 'tenant-b', address: 'bc1qotherotherotherotherotherotherother00', chains: JSON.stringify(['bitcoin']) },
		{ id: 'w-eth', tenant_id: 'tenant-a', address: '0x1111111111111111111111111111111111111111', chains: JSON.stringify(['ethereum']) },
		{ id: 'w-rate', tenant_id: 'tenant-rate', address: START, chains: JSON.stringify(['bitcoin']) },
	];
	const cache = await import('../../src/lib/ownAddresses/cache');
	cache._clearOwnAddressesCache();
	cache._setRequestBudgetMs(500);
	cache._setExplorer({
		txs: async (a) => TXS[a] ?? [],
		info: async (a) => (a in FUNDED ? { fundedCount: FUNDED[a], balanceSats: 299_000 } : null),
	});
});

describe('GET /api/wallets/[id]/own-addresses', () => {
	it("refuses another account's wallet", async () => {
		expect((await get('w-b')).status).toBe(404);
	});

	it('refuses a signed-out request', async () => {
		state.tenant = null;
		expect((await get('w-a')).status).toBe(401);
	});

	it('refuses a wallet that is not Bitcoin or Litecoin', async () => {
		const res = await get('w-eth');
		expect(res.status).toBe(400);
		expect(res.body.error).toBe('NOT_UTXO_WALLET');
	});

	it('finds the sibling (sure) and the change (probable), stores them, then answers from the cache', async () => {
		const first = await get('w-a');
		expect(first.status).toBe(200);
		expect(first.body).toMatchObject({ ok: true, walletId: 'w-a', chain: 'bitcoin', complete: true, cached: false });
		const found = Object.fromEntries(first.body.suggestions.map((s: { address: string; rule: string; confidence: string }) => [s.address, [s.rule, s.confidence]]));
		expect(found).toEqual({ [SIBLING]: ['spent_together', 'sure'], [CHANGE]: ['looks_like_change', 'probable'] });
		expect(first.body.suggestions.map((s: { address: string }) => s.address)).not.toContain(SHOP);
		expect(state.suggestions.map((s) => [s.address, s.status])).toEqual(expect.arrayContaining([[SIBLING, 'suggested'], [CHANGE, 'suggested']]));
		expect(first.body.stored).toHaveLength(2);
		const second = await get('w-a');
		expect(second.body.cached).toBe(true);
	});

	it('?cached=1 never starts a search', async () => {
		const res = await get('w-a', '?cached=1');
		expect(res.body).toEqual({ ok: true, cached: false, stored: [] });
		expect(state.suggestions).toEqual([]);
	});

	it('the demo account can search', async () => {
		state.demo = true;
		expect((await get('w-a')).status).toBe(200);
	});

	it('limits fresh searches per account per hour', async () => {
		state.tenant = 'tenant-rate';
		let last = 0;
		for (let i = 0; i < 12; i++) last = (await get('w-rate', '?refresh=1')).status;
		expect(last).toBe(200);
		const over = await get('w-rate', '?refresh=1');
		expect(over.status).toBe(429);
		expect(over.body.error).toBe('RATE_LIMITED');
		// A cached answer still comes.
		expect((await get('w-rate')).status).toBe(200);
	});
});

describe('POST /api/wallets/[id]/own-addresses', () => {
	beforeEach(async () => { await get('w-a'); });

	it('the demo account cannot add or dismiss', async () => {
		state.demo = true;
		expect((await post('w-a', { action: 'add', address: SIBLING })).status).toBe(403);
	});

	it('refuses an address that was never suggested', async () => {
		expect((await post('w-a', { action: 'add', address: SHOP })).status).toBe(404);
	});

	it('add: a wallet row, an own-wallet label, the row marked added, and a sync', async () => {
		const res = await post('w-a', { action: 'add', address: SIBLING });
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ ok: true, status: 'added' });
		const wallet = state.wallets.find((w) => w.address === SIBLING && w.tenant_id === 'tenant-a');
		expect(wallet).toBeTruthy();
		expect(wallet!.chains).toBe(JSON.stringify(['bitcoin']));
		expect(state.labels).toEqual([expect.objectContaining({ address: SIBLING, category: 'own_wallet', source: 'found', chain: 'bitcoin' })]);
		expect(state.suggestions.find((s) => s.address === SIBLING)!.status).toBe('added');
		await new Promise((r) => setTimeout(r, 0));
		expect(state.syncs).toEqual([wallet!.id]);
	});

	it('add at the plan limit: 402, nothing written, the row marked limit_refused for the Vault notice', async () => {
		state.limitAllowed = false;
		const res = await post('w-a', { action: 'add', address: SIBLING });
		expect(res.status).toBe(402);
		expect(res.body).toMatchObject({ code: 'PLAN_LIMIT_REACHED', current: 3, limit: 3, planLabel: 'Free' });
		expect(state.wallets.some((w) => w.address === SIBLING)).toBe(false);
		expect(state.labels).toEqual([]);
		expect(state.syncs).toEqual([]);
		expect(state.suggestions.find((s) => s.address === SIBLING)!.status).toBe('limit_refused');
		const { openLimitNotice } = await import('../../src/lib/ownAddresses/store');
		expect(await openLimitNotice('tenant-a')).toEqual({ count: 1, address: SIBLING, chain: 'bitcoin', foundFromWalletId: 'w-a' });
	});

	it('dismiss and undismiss', async () => {
		expect((await post('w-a', { action: 'dismiss', address: CHANGE })).body).toEqual({ ok: true, status: 'dismissed' });
		expect(state.suggestions.find((s) => s.address === CHANGE)!.status).toBe('dismissed');
		expect((await post('w-a', { action: 'undismiss', address: CHANGE })).body).toEqual({ ok: true, status: 'suggested' });
	});

	it('a dismissed address is not suggested again by the next search', async () => {
		await post('w-a', { action: 'dismiss', address: CHANGE });
		const res = await get('w-a', '?refresh=1');
		expect(res.body.suggestions.map((s: { address: string }) => s.address)).toEqual([SIBLING]);
		expect(state.suggestions.find((s) => s.address === CHANGE)!.status).toBe('dismissed');
	});
});
