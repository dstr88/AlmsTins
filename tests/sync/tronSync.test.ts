import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertInsertColumnsExist, migrationColumns } from '../helpers/migrationColumns';
import { MemoryTables, type MemRow } from '../helpers/memoryTable';
import { ALICE, AT, BOB, CAROL, HEX_ALICE, HEX_BOB, HEX_CAROL, TOKEN, TXID, accountAnswer, contractCallTx, fakeFetch, page, tokenTx, trxTx, usdtTx } from '../tron/fixtures';
import { tronAddressFromHex } from '../../src/lib/tron/address';

/**
 * A Tron wallet gets a balance snapshot and its TRX and USDT transfer history.
 *
 *   - Rows go through the shared writer into import_transactions with source `tron`, signed (a
 *     send is negative), TRX valued at its UTC day's price and USDT at $1, the other address as the
 *     counterparty, the transaction id, and a `tron` row_hash.
 *   - Rows sit under one `tron` exchange account; every statement names the session's tenant.
 *   - A second sync adds nothing, and each list starts again from where it was read to (less an
 *     hour), even a list whose last page held nothing kept (the TRX list also lists every USDT
 *     transaction).
 *   - A snapshot holds TRX (staked TRX included, priced) and USDT at $1. When TronGrid cannot read the
 *     balance, no snapshot is written: never a zero.
 *   - Every way in syncs a Tron wallet: Sync Tins (POST /api/import/tron-sync) and the wallet's own
 *     sync, which must not send a Tron wallet to the Solana or EVM sync. The EVM weekly cron skips it.
 *
 * The database stub keeps the tables in memory. Every address, amount and transaction is invented.
 * No database, no network.
 */

const SCHEMA = (() => {
	const all = migrationColumns();
	return new Map(['import_raw_rows', 'import_transactions'].map((t) => [t, all.get(t)!]));
})();

const TENANT = 'tenant-a';
const TRX_PRICE = 0.25;

const state = vi.hoisted(() => ({
	tables: null as unknown as MemoryTables,
	calls: [] as Array<{ sql: string; args: unknown[] }>,
	wallets: [] as Array<Record<string, unknown>>,
	accounts: [] as MemRow[],
	snapshots: [] as MemRow[],
	cache: new Map<string, unknown>(),
}));

vi.mock('@/lib/db', () => {
	const run = (sql: string, args: unknown[]) => {
		state.calls.push({ sql, args });
		if (/information_schema/i.test(sql)) return { rows: [{ name: 'import_transactions' }], rowsAffected: 0 };
		assertInsertColumnsExist(sql, SCHEMA);
		const n = state.tables.run(sql, args);
		if (n !== null) return { rows: [], rowsAffected: n };
		if (/^\s*INSERT INTO exchange_accounts \(id, tenant_id, source, name\) VALUES \(\?, \?, \?, \?\)/.test(sql)) {
			const [id, tenant_id, source, name] = args;
			state.accounts.push({ id, tenant_id, source, name });
			return { rows: [], rowsAffected: 1 };
		}
		if (/^\s*INSERT INTO wallet_snapshots/.test(sql)) {
			const [tenant_id, wallet_id, chain, totals_usd, payload_json] = args;
			state.snapshots.push({ tenant_id, wallet_id, chain, totals_usd, payload_json });
			return { rows: [], rowsAffected: 1 };
		}
		if (/FROM exchange_accounts/i.test(sql)) {
			return { rows: state.accounts.filter((a) => a.tenant_id === args[0] && a.source === args[1]), rowsAffected: 0 };
		}
		if (/SELECT MAX\(timestamp_utc\) AS newest FROM import_transactions/i.test(sql)) {
			const [tenant, source, walletId, asset] = args;
			const times = state.tables.table('import_transactions').filter((r) => r.tenant_id === tenant && r.source === source && r.wallet_id === walletId && r.asset_symbol === asset).map((r) => String(r.timestamp_utc));
			return { rows: [{ newest: times.sort().at(-1) ?? null }], rowsAffected: 0 };
		}
		if (/SELECT row_hash, native_usd FROM import_transactions/i.test(sql)) {
			const [tenant, source, accountId, ...hashes] = args;
			const rows = state.tables.table('import_transactions').filter((r) => r.tenant_id === tenant && r.source === source && r.account_id === accountId && hashes.includes(r.row_hash));
			return { rows: rows.map((r) => ({ row_hash: r.row_hash, native_usd: r.native_usd ?? null })), rowsAffected: 0 };
		}
		if (/SELECT id FROM wallets WHERE tenant_id = \? AND address = \?/i.test(sql)) {
			return { rows: state.wallets.filter((w) => w.tenant_id === args[0] && w.address === args[1]), rowsAffected: 0 };
		}
		if (/FROM wallets/i.test(sql)) {
			let rows = state.wallets.filter((w) => /wallet_type = 'onchain'/.test(sql) || w.tenant_id === args[0]);
			if (/chains LIKE '%"tron"%'/.test(sql)) rows = rows.filter((w) => String(w.chains).includes('"tron"'));
			if (/AND id = \?/.test(sql)) rows = rows.filter((w) => w.id === args[1]);
			return { rows, rowsAffected: 0 };
		}
		return { rows: [], rowsAffected: 0 };
	};
	return {
		db: {
			execute: async (stmt: string | { sql: string; args?: unknown[] }) =>
				typeof stmt === 'string' ? run(stmt, []) : run(stmt.sql, stmt.args ?? []),
			batch: async (stmts: Array<{ sql: string; args?: unknown[] }>) => stmts.map((s) => run(s.sql, s.args ?? [])),
		},
	};
});
vi.mock('@/lib/tursoCache', () => ({
	getCache: async (key: string) => state.cache.get(key) ?? null,
	setCache: async (key: string, value: unknown) => { state.cache.set(key, value); },
}));
vi.mock('@/lib/prices/coingecko', () => ({
	getSimplePricesById: async (ids: string[]) => (ids.includes('tron') ? { tron: { usd: TRX_PRICE } } : {}),
}));
vi.mock('@/lib/coingeckoHistorical', () => ({
	getCoingeckoIdBySymbol: async (symbol: string) => (symbol === 'TRX' ? 'tron' : null),
	getUsdUnitPriceAtTimestampCoinGecko: async () => ({ unitPriceUsd: TRX_PRICE, pricedAtIso: '', source: 'coingecko:range', confidence: 'historical' }),
	coingeckoReaches: () => true,
}));
vi.mock('@/lib/transferMatcher', () => ({ runTransferMatching: vi.fn(async () => {}) }));
vi.mock('@/lib/autoClassify', () => ({ autoClassifyOwnWalletTransfers: vi.fn(async () => 0) }));
vi.mock('@/lib/activityLog', () => ({ logActivity: vi.fn() }));
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => ({ tenantId: TENANT }) }));
vi.mock('@/lib/walletOwnership', () => ({ requireWalletOwnedByTenant: async () => {} }));
const other = vi.hoisted(() => ({ evm: 0, solana: 0 }));
vi.mock('@/lib/sync/syncTransactions', () => ({ syncWalletTransactions: vi.fn(async () => { other.evm += 1; throw new Error('EVM sync called'); }) }));
vi.mock('@/lib/sync/syncSolanaTransactions', () => ({
	isSolanaWallet: (chains: string[]) => chains.includes('solana'),
	syncSolanaWallet: vi.fn(async () => { other.solana += 1; throw new Error('Solana sync called'); }),
}));
vi.mock('@/lib/wallets', () => ({
	getAllActiveWallets: async () =>
		state.wallets.map((w) => ({ id: w.id, address: w.address, label: w.label, chains: JSON.parse(String(w.chains)) })),
}));

// ── The chain, as TronGrid answers ───────────────────────────────────────────

const env = {
	trx: [] as unknown[],
	usdt: [] as unknown[],
	down: false,
	urls: [] as string[],
	account: accountAnswer({ sun: 40_000_000, frozenSun: 60_000_000, usdtUnits: '125500000' }) as unknown,
};

function installChain() {
	const route = (url: URL) => {
		if (env.down) return { status: 503 };
		const min = Number(url.searchParams.get('min_timestamp') ?? 0);
		const since = (list: unknown[]) => list.filter((t) => Number((t as { block_timestamp: number }).block_timestamp) >= min);
		if (url.pathname.endsWith('/transactions/trc20')) return page(since(env.usdt));
		if (url.pathname.endsWith('/transactions')) return page(since(env.trx));
		return env.account;
	};
	vi.stubGlobal('fetch', fakeFetch(route, env.urls));
}

const wallet = (id: string, address: string, chains: string[], tenantId = TENANT) => ({
	id, tenant_id: tenantId, address, label: id, chains: JSON.stringify(chains), wallet_type: 'onchain', created_at: '2026-01-01',
});
const importRows = (tenantId = TENANT) => state.tables.table('import_transactions').filter((r) => r.tenant_id === tenantId);
const json = (body: unknown) => new Request('https://app.test/x', { method: 'POST', body: JSON.stringify(body) });

beforeEach(() => {
	vi.resetModules();
	state.tables = new MemoryTables({
		import_raw_rows: [['id']],
		import_transactions: [['id'], ['tenant_id', 'account_id', 'row_hash']],
	});
	state.accounts = [];
	state.snapshots = [];
	state.calls = [];
	state.wallets = [];
	state.cache = new Map();
	other.evm = 0;
	other.solana = 0;
	env.trx = [trxTx(1, HEX_BOB, HEX_ALICE, 150_000_000), trxTx(3, HEX_ALICE, HEX_CAROL, 20_000_000), contractCallTx(4, HEX_ALICE)];
	env.usdt = [usdtTx(2, BOB, ALICE, '500000000'), usdtTx(4, ALICE, CAROL, '374500000')];
	env.down = false;
	env.urls = [];
	env.account = accountAnswer({ sun: 40_000_000, frozenSun: 60_000_000, usdtUnits: '125500000' });
	vi.stubEnv('TRONGRID_API_KEY', '');
	installChain();
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const load = () => import('../../src/lib/sync/syncTronAddress');

describe('syncTronAddress', () => {
	it('stores TRX and USDT transfers, signed, valued and tied to the other address', async () => {
		state.wallets.push(wallet('w-alice', ALICE, ['tron']));
		const { syncTronAddress } = await load();
		const result = await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });

		expect(result).toMatchObject({ inserted: 4, skipped: 0, txCount: 4, snapshotWritten: true, complete: true });
		const rows = importRows().sort((a, b) => String(a.timestamp_utc).localeCompare(String(b.timestamp_utc)));
		expect(rows.map((r) => [r.asset_symbol, r.direction, Number(r.amount), r.native_usd, r.tx_hash, r.source, r.wallet_id])).toEqual([
			['TRX', 'in', 150, 37.5, TXID(1), 'tron', 'w-alice'],
			['USDT', 'in', 500, 500, TXID(2), 'tron', 'w-alice'],
			['TRX', 'out', -20, 5, TXID(3), 'tron', 'w-alice'],
			['USDT', 'out', -374.5, 374.5, TXID(4), 'tron', 'w-alice'],
		]);
		expect(rows.map((r) => r.kind)).toEqual(['receive', 'receive', 'send', 'send']);
		expect(rows.every((r) => r.tenant_id === TENANT)).toBe(true);
		const counterparties = state.calls.filter((c) => /counterparty_address/.test(c.sql) && /^\s*UPDATE/.test(c.sql)).map((c) => c.args[0]);
		expect(new Set(counterparties)).toEqual(new Set([BOB, CAROL]));
		expect(state.accounts).toEqual([expect.objectContaining({ tenant_id: TENANT, source: 'tron' })]);
	});

	it('writes a snapshot of TRX (staked included, priced) and USDT at $1', async () => {
		state.wallets.push(wallet('w-alice', ALICE, ['tron']));
		const { syncTronAddress } = await load();
		await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });
		expect(state.snapshots).toHaveLength(1);
		const snap = state.snapshots[0];
		expect(snap).toMatchObject({ tenant_id: TENANT, wallet_id: 'w-alice', chain: 'tron' });
		const tokens = JSON.parse(String(snap.payload_json));
		expect(tokens).toEqual([
			expect.objectContaining({ symbol: 'TRX', amount: 100, priceUsd: TRX_PRICE, valueUsd: 25, liquid: 40, staked: 60 }),
			expect.objectContaining({ symbol: 'USDT', amount: 125.5, priceUsd: 1, valueUsd: 125.5, tokenAddress: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' }),
		]);
		expect(snap.totals_usd).toBe(150.5);
	});

	it('stores every TRC-20 token: other tokens unpriced as SYMBOL@contract, a fake USDT never as USDT, a zero-value transfer as dust', async () => {
		const FAKE = tronAddressFromHex('41' + '55'.repeat(20))!;
		env.usdt = [
			usdtTx(2, BOB, ALICE, '500000000'),
			tokenTx(5, BOB, ALICE, '3000000000000000000', { contract: TOKEN, symbol: 'ABC', decimals: 18 }),
			usdtTx(6, CAROL, ALICE, '9000000', FAKE),
			usdtTx(7, ALICE, CAROL, '0'),
		];
		state.wallets.push(wallet('w-alice', ALICE, ['tron']));
		const { syncTronAddress } = await load();
		await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });

		const tokenRows = importRows().filter((r) => r.asset_symbol !== 'TRX').sort((a, b) => String(a.timestamp_utc).localeCompare(String(b.timestamp_utc)));
		expect(tokenRows.map((r) => [r.asset_symbol, r.direction, Number(r.amount), r.native_usd ?? null, r.category ?? null])).toEqual([
			['USDT', 'in', 500, 500, null],
			[`ABC@${TOKEN}`, 'in', 3, null, null],
			[`USDT@${FAKE}`, 'in', 9, null, null],
			['USDT', 'out', 0, 0, 'dust'],
		]);
	});

	it('lists a held token once its name is known, unpriced; leaves out a token that claims USDT at another contract', async () => {
		const FAKE = tronAddressFromHex('41' + '55'.repeat(20))!;
		env.usdt = [
			tokenTx(5, BOB, ALICE, '1000000000000000000', { contract: TOKEN, symbol: 'ABC', decimals: 18 }),
			usdtTx(6, CAROL, ALICE, '9000000', FAKE),
		];
		env.account = accountAnswer({ sun: 40_000_000, usdtUnits: '125500000', otherTokens: [{ [TOKEN]: '2000000000000000000' }, { [FAKE]: '9000000' }] });
		state.wallets.push(wallet('w-alice', ALICE, ['tron']));
		const { syncTronAddress } = await load();
		await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });

		// First snapshot: names unknown, so only TRX and USDT; rewritten once the history named ABC.
		expect(state.snapshots).toHaveLength(2);
		const before = JSON.parse(String(state.snapshots[0].payload_json));
		expect(before.map((t: { symbol: string }) => t.symbol)).toEqual(['TRX', 'USDT']);
		const after = JSON.parse(String(state.snapshots[1].payload_json));
		expect(after).toEqual([
			expect.objectContaining({ symbol: 'TRX' }),
			expect.objectContaining({ symbol: 'USDT', valueUsd: 125.5 }),
			{ symbol: `ABC@${TOKEN}`, amount: 2, priceUsd: null, valueUsd: null, tokenAddress: TOKEN },
		]);
		expect(state.snapshots[1].totals_usd).toBe(state.snapshots[0].totals_usd);

		// The next sync knows the names at once: one snapshot, the same list.
		state.snapshots = [];
		await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });
		expect(state.snapshots).toHaveLength(1);
		expect(JSON.parse(String(state.snapshots[0].payload_json)).map((t: { symbol: string }) => t.symbol)).toEqual(['TRX', 'USDT', `ABC@${TOKEN}`]);
	});

	it('adds nothing the second time, and starts each list from where it was read to', async () => {
		state.wallets.push(wallet('w-alice', ALICE, ['tron']));
		const { syncTronAddress } = await load();
		await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });
		env.urls.length = 0;
		const again = await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });
		// Only the last hour before each list's mark is read again (the two newest transfers), and skipped.
		expect(again).toMatchObject({ inserted: 0, skipped: 2 });
		expect(importRows()).toHaveLength(4);

		const hour = 3_600_000;
		const lists = env.urls.map((u) => new URL(u)).filter((u) => u.pathname.includes('/transactions'));
		const usdt = lists.find((u) => u.pathname.endsWith('/trc20'))!;
		const trx = lists.find((u) => !u.pathname.endsWith('/trc20'))!;
		expect(Number(usdt.searchParams.get('min_timestamp'))).toBe(AT(4) - hour);
		// The TRX list's last entry was a contract call (no row kept): it still counts as read.
		expect(Number(trx.searchParams.get('min_timestamp'))).toBe(AT(4) - hour);
	});

	it('stores the network fee of each transaction the wallet sent as its own row, out of Needs Attention', async () => {
		env.trx = [
			trxTx(1, HEX_BOB, HEX_ALICE, 150_000_000, { fee: 268_000 }),
			trxTx(3, HEX_ALICE, HEX_CAROL, 20_000_000, { fee: 1_100_000 }),
			contractCallTx(4, HEX_ALICE, 345_000),
		];
		state.wallets.push(wallet('w-alice', ALICE, ['tron']));
		const { syncTronAddress } = await load();
		await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });

		const fees = importRows().filter((r) => r.kind === 'Network Fee').sort((a, b) => String(a.tx_hash).localeCompare(String(b.tx_hash)));
		// The received transfer's fee was the sender's: no row.
		expect(fees.map((r) => [r.tx_hash, r.asset_symbol, r.direction, Number(r.amount), r.category])).toEqual([
			[TXID(3), 'TRX', 'out', -1.1, 'fee'],
			[TXID(4), 'TRX', 'out', -0.345, 'fee'],
		]);
		// Valued at the day's TRX price ($0.25), to the cent.
		expect(Number(fees[1].native_usd)).toBe(0.09);
		// The TRX send keeps its own row; its fee is not folded into it.
		expect(importRows().find((r) => r.tx_hash === TXID(3) && r.kind === 'send')?.amount).toBe(-20);

		const again = await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });
		expect(again.inserted).toBe(0);
	});

	it('reads the TRX list from the start once for a wallet synced before fees were read', async () => {
		state.wallets.push(wallet('w-alice', ALICE, ['tron']));
		const { syncTronAddress, tronCursorKey } = await load();
		await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });
		// As before fees: no mark under the new name.
		state.cache.delete(tronCursorKey(TENANT, 'w-alice', 'trx'));
		env.urls.length = 0;
		await syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 });
		const trx = env.urls.map((u) => new URL(u)).find((u) => u.pathname.endsWith('/transactions'))!;
		expect(trx.searchParams.get('min_timestamp')).toBeNull();
		expect(tronCursorKey(TENANT, 'w-alice', 'trx')).toMatch(/:trx-fees$/);
	});

	it('writes no snapshot and stores nothing when TronGrid is down, and says so', async () => {
		state.wallets.push(wallet('w-alice', ALICE, ['tron']));
		env.down = true;
		const { syncTronAddress } = await load();
		await expect(syncTronAddress(TENANT, ALICE, 'w-alice', { retryPauseMs: 0 })).rejects.toThrow();
		expect(state.snapshots).toHaveLength(0);
		expect(importRows()).toHaveLength(0);
	});

	it('refuses an address that is not a valid Tron address', async () => {
		const { syncTronAddress } = await load();
		await expect(syncTronAddress(TENANT, ALICE.slice(0, -1) + 'x', 'w-x')).rejects.toThrow(/not a Tron address/);
	});
});

describe('every way in', () => {
	it('Sync Tins syncs the tenant\'s Tron wallets', async () => {
		state.wallets.push(wallet('w-alice', ALICE, ['tron']), wallet('w-evm', '0x' + 'ab'.repeat(20), ['ethereum']));
		const { POST } = await import('../../src/pages/api/import/tron-sync');
		const res = await POST({ request: json({}) } as never);
		const body = await res.json();
		expect(res.status).toBe(200);
		expect(body).toMatchObject({ wallets: 1, inserted: 4, snapshots: 1, failed: 0, complete: true });
	});

	it('Sync Tins answers 400 when the tenant has no Tron wallet', async () => {
		state.wallets.push(wallet('w-evm', '0x' + 'ab'.repeat(20), ['ethereum']));
		const { POST } = await import('../../src/pages/api/import/tron-sync');
		const res = await POST({ request: json({}) } as never);
		expect(res.status).toBe(400);
	});

	it('Sync Tins counts a wallet whose balance could not be read as failed', async () => {
		state.wallets.push(wallet('w-alice', ALICE, ['tron']));
		env.down = true;
		const { POST } = await import('../../src/pages/api/import/tron-sync');
		const body = await (await POST({ request: json({}) } as never)).json();
		expect(body).toMatchObject({ failed: 1, snapshots: 0, complete: false });
	});

	it('the wallet\'s own sync sends a Tron wallet to the Tron sync, never to Solana or EVM', async () => {
		// A wallet stored as Solana with a Tron address is read as Tron too.
		for (const chains of [['tron'], ['solana']]) {
			state.wallets = [wallet('w-alice', ALICE, chains)];
			state.tables = new MemoryTables({ import_raw_rows: [['id']], import_transactions: [['id'], ['tenant_id', 'account_id', 'row_hash']] });
			state.accounts = [];
			state.cache = new Map();
			const { POST } = await import('../../src/pages/api/wallets/[id]/sync');
			const res = await POST({ params: { id: 'w-alice' }, request: json({}) } as never);
			const body = await res.json();
			expect(res.status, JSON.stringify(chains)).toBe(200);
			expect(body.chains[0]).toMatchObject({ chain: 'tron', inserted: 4 });
		}
		expect(other).toEqual({ evm: 0, solana: 0 });
	});
});

describe('helpers', () => {
	it('tronReadFrom takes the later of the mark and the newest row, less an hour', async () => {
		const { tronReadFrom } = await load();
		expect(tronReadFrom(null, null)).toBeNull();
		expect(tronReadFrom(AT(10), AT(5))).toBe(new Date(AT(9)).toISOString());
		expect(tronReadFrom(null, AT(5))).toBe(new Date(AT(4)).toISOString());
	});

	it('isTronWalletRow: tagged Tron, or a Tron-shaped address', async () => {
		const { isTronWalletRow } = await load();
		expect(isTronWalletRow(['tron'], 'x')).toBe(true);
		expect(isTronWalletRow('["trx"]', 'x')).toBe(true);
		expect(isTronWalletRow(['solana'], ALICE)).toBe(true);
		expect(isTronWalletRow(['solana'], '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin')).toBe(false);
	});
});
