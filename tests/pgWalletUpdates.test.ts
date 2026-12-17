// REAL-POSTGRES TEST, opt-in (RUN_PG_WALLET_UPDATES=1 + a DATABASE_URL on localhost); it WRITES and
// CREATES TABLES. The unit step of CI skips it (vitest.ci.config.ts excludes tests/pg*.test.ts).
//
// Proves the statements behind the hourly wallet update (src/lib/sync/server/walletUpdates.ts) and
// the catch-up when someone returns (./catchUp.ts) on a real Postgres. The chain readers and the
// cost basis rebuild are stubs: no network. Point it at an EMPTY, THROWAWAY database.
//
//   RUN_PG_WALLET_UPDATES=1 DATABASE_URL=postgres://postgres@127.0.0.1:54329/wallet_updates_test \
//     npx vitest run tests/pgWalletUpdates.test.ts
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

const OPT_IN = process.env.RUN_PG_WALLET_UPDATES === '1';
const URL_HOST = (() => { try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; } })();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
	throw new Error('RUN_PG_WALLET_UPDATES=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows and creates tables.');
}
const d = OPT_IN ? describe : describe.skip;

const sync = vi.hoisted(() => ({
	read: [] as Array<{ tenantId: string; id: string; followUp: unknown }>,
	answer: {} as Record<string, { ok?: boolean; complete?: boolean; inserted?: number; throws?: string }>,
	during: null as null | ((id: string) => Promise<void>),
}));
vi.mock('@/lib/sync/syncWalletByChain', async (original) => ({
	...(await original<typeof import('@/lib/sync/syncWalletByChain')>()),
	syncWalletByChain: async (tenantId: string, wallet: { id: string }, opts: { followUp?: boolean }) => {
		sync.read.push({ tenantId, id: wallet.id, followUp: opts.followUp });
		await sync.during?.(wallet.id);
		const a = sync.answer[wallet.id] ?? {};
		if (a.throws) throw new Error(a.throws);
		return { walletId: wallet.id, totalInserted: a.inserted ?? 0, totalSkipped: 0, chains: [{ walletId: wallet.id, chain: 'x', ok: a.ok ?? true, complete: a.complete, inserted: a.inserted ?? 0 }] };
	},
}));
const after = vi.hoisted(() => ({ order: [] as string[] }));
vi.mock('@/lib/transferMatcher', () => ({ runTransferMatching: async (t: string) => { after.order.push(`match ${t}`); } }));
vi.mock('@/lib/autoClassify', () => ({ autoClassifyOwnWalletTransfers: async (t: string) => { after.order.push(`sort ${t}`); } }));
vi.mock('@/lib/lifecycleRebuild', () => ({ rebuildLifecycleAndCaches: async (t: string) => { after.order.push(`rebuild ${t}`); } }));

const BTC = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
const EVM = (n: number) => `0x${String(n).padStart(40, '0')}`;
const DAY = 86_400_000;
const at = (agoMs: number) => new Date(Date.now() - agoMs).toISOString().slice(0, 19).replace('T', ' ');

d('the wallet updates, on a real Postgres', () => {
	let db: typeof import('../src/lib/db').db;
	let updates: typeof import('../src/lib/sync/server/walletUpdates');
	let catchUp: typeof import('../src/lib/sync/server/catchUp');
	let GET: (ctx: never) => Promise<Response>;
	const run = (sql: string, args: Array<string | number | null> = []) => db.execute({ sql, args });
	const wallet = (id: string, tenant: string, address: string, chains: string[], type: string | null = 'onchain') =>
		run(`INSERT INTO wallets (id, tenant_id, address, label, chains, is_default, created_at, wallet_type) VALUES (?, ?, ?, ?, ?, 0, '2026-01-01', ?)`, [id, tenant, address, id, JSON.stringify(chains), type]);
	const read = (id: string, tenant: string, chain: string, agoMs: number, throughAgoMs?: number) =>
		run(`INSERT INTO wallet_sync_state (tenant_id, wallet_id, chain, last_block_number, last_run_at, read_through_at) VALUES (?, ?, ?, 0, ?, ?)`, [tenant, id, chain, at(agoMs), throughAgoMs === undefined ? null : at(throughAgoMs)]);
	const person = async (id: string, tenant: string, daysAgo: number) => {
		await run(`INSERT INTO auth_users (id, email, active_tenant_id, last_active_on) VALUES (?, ?, ?, ?)`, [id, `${id}@example.test`, tenant, at(daysAgo * DAY).slice(0, 10)]);
	};
	const job = async () => {
		vi.stubEnv('CRON_SECRET', 'test-secret');
		const res = await GET({ request: new Request('https://app.test/api/cron/sync-due-wallets', { headers: { 'x-cron-secret': 'test-secret' } }) } as never);
		return res.json();
	};

	beforeAll(async () => {
		({ db } = await import('../src/lib/db'));
		for (const sql of [
			`CREATE TABLE IF NOT EXISTS cache (cache_key TEXT PRIMARY KEY, value_json TEXT, expires_at BIGINT, updated_at BIGINT)`,
			`CREATE TABLE IF NOT EXISTS auth_users (id TEXT PRIMARY KEY, email TEXT, active_tenant_id TEXT, last_login TEXT, last_active_on TEXT)`,
			`CREATE TABLE IF NOT EXISTS tenant_memberships (id TEXT PRIMARY KEY, tenant_id TEXT, user_id TEXT, role TEXT, created_at TEXT)`,
			`CREATE TABLE IF NOT EXISTS wallets (id TEXT PRIMARY KEY, tenant_id TEXT, user_id TEXT, address TEXT, label TEXT, chains TEXT, is_default INTEGER, created_at TEXT, wallet_type TEXT)`,
			`CREATE TABLE IF NOT EXISTS wallet_sync_state (tenant_id TEXT, wallet_id TEXT, chain TEXT, last_block_number BIGINT, last_timestamp TEXT, last_run_at TEXT, PRIMARY KEY (tenant_id, wallet_id, chain))`,
			`CREATE TABLE IF NOT EXISTS wallet_snapshots (id SERIAL PRIMARY KEY, tenant_id TEXT, wallet_id TEXT, chain TEXT, captured_at TEXT)`,
		]) await run(sql);
		const { ensureReadThroughColumn } = await import('../src/lib/sync/server/readThroughColumn');
		await ensureReadThroughColumn();
		updates = await import('../src/lib/sync/server/walletUpdates');
		catchUp = await import('../src/lib/sync/server/catchUp');
		GET = (await import('../src/pages/api/cron/sync-due-wallets')).GET as never;
	});

	beforeEach(async () => {
		for (const t of ['cache', 'auth_users', 'tenant_memberships', 'wallets', 'wallet_sync_state', 'wallet_snapshots']) await run(`DELETE FROM ${t}`);
		sync.read = []; sync.answer = {}; sync.during = null; after.order = [];
		for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {});
	});

	it('a Bitcoin wallet whose balance was just saved is still read: only its transactions count', async () => {
		await person('u1', 't1', 0);
		await wallet('btc', 't1', BTC, ['bitcoin']);
		await read('btc', 't1', 'bitcoin', 9 * DAY);
		await run(`INSERT INTO wallet_snapshots (tenant_id, wallet_id, chain, captured_at) VALUES ('t1', 'btc', 'bitcoin', ?)`, [at(60_000)]);
		expect(await job()).toMatchObject({ ok: true, due: 1, taken: 1, synced: 1, failed: 0 });
		expect(sync.read).toEqual([{ tenantId: 't1', id: 'btc', followUp: false }]);
		// Read now: not due again in the next hour.
		expect(await job()).toMatchObject({ due: 0, taken: 0 });
	});

	it('leaves out wallets nothing can read, and the demo', async () => {
		const { DEMO_TENANT_ID } = await import('../src/lib/demo');
		await person('u1', 't1', 0);
		await wallet('evm', 't1', EVM(1), []);
		await wallet('old-null-type', 't1', EVM(2), ['ethereum'], null);
		await wallet('exchange', 't1', 'cex:kraken:abc', [], 'exchange');
		await wallet('cex-as-onchain', 't1', 'cex:kraken:abd', []);
		await wallet('custom', 't1', 'custom_123', []);
		await wallet('sui', 't1', `0x${'a'.repeat(64)}`, ['sui']);
		await wallet('demo', DEMO_TENANT_ID, EVM(3), ['ethereum']);
		expect((await updates.loadWallets()).map((w) => w.id).sort()).toEqual(['evm', 'old-null-type']);
	});

	it('daily for an account in use, weekly for one that is not; a member counts as well as the owner', async () => {
		await person('here', 't-here', 1);
		await person('away', 't-away', 60);
		await person('owner', 't-shared', 60);
		await person('member', 't-elsewhere', 0);
		await run(`INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ('m1', 't-shared', 'member')`);
		for (const [i, t] of ['t-here', 't-away', 't-shared'].entries()) {
			await wallet(`w-${t}`, t, EVM(i + 1), ['ethereum']);
			await read(`w-${t}`, t, 'ethereum', 2 * DAY);
		}
		expect(await job()).toMatchObject({ wallets: 3, in_use: 2, due: 2, synced: 2 });
		expect(sync.read.map((r) => r.id).sort()).toEqual(['w-t-here', 'w-t-shared']);
	});

	it('the chain furthest behind decides, and a read that stopped part-way counts from where it got to', async () => {
		await person('u1', 't1', 0);
		await wallet('two-chains', 't1', EVM(1), ['ethereum', 'polygon']);
		await read('two-chains', 't1', 'ethereum', 3_600_000);
		await read('two-chains', 't1', 'polygon', 3 * DAY);
		await wallet('part', 't1', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', ['tron']);
		await read('part', 't1', 'tron', 3_600_000, 200 * DAY);
		await wallet('fresh', 't1', EVM(2), ['ethereum']);
		await read('fresh', 't1', 'ethereum', 3_600_000);
		await job();
		expect(sync.read.map((r) => r.id)).toEqual(['part', 'two-chains']);
	});

	it('failed, stopped part-way and thrown are counted apart, waited on, and never hold up the rest', async () => {
		await person('u1', 't1', 0);
		for (const [i, id] of ['a-throws', 'b-fails', 'c-part', 'd-good'].entries()) await wallet(id, 't1', EVM(i + 1), ['ethereum']);
		sync.answer = { 'a-throws': { throws: 'down' }, 'b-fails': { ok: false }, 'c-part': { complete: false, inserted: 4 } };
		expect(await job()).toMatchObject({ due: 4, taken: 3, synced: 0, failed: 2, partial: 1, inserted: 4, rebuilt: 1 });
		sync.read = [];
		expect(await job()).toMatchObject({ due: 1, taken: 1, synced: 1 });
		expect(sync.read.map((r) => r.id)).toEqual(['d-good']);
	});

	it('pairs transfers, sorts, then rebuilds, once per account with new rows', async () => {
		await person('u1', 't1', 0);
		await person('u2', 't2', 0);
		await wallet('a', 't1', EVM(1), ['ethereum']);
		await wallet('b', 't1', EVM(2), ['ethereum']);
		await wallet('c', 't2', EVM(3), ['ethereum']);
		sync.answer = { a: { inserted: 1 }, b: { inserted: 2 } };
		expect(await job()).toMatchObject({ synced: 3, rebuilt: 1, rebuild_failed: 0 });
		expect(after.order).toEqual(['match t1', 'sort t1', 'rebuild t1']);
	});

	it('the answer holds only numbers and true/false, and needs the secret in the header', async () => {
		await person('u1', 't1', 0);
		await wallet('a', 't1', EVM(1), ['ethereum']);
		for (const v of Object.values(await job())) expect(['number', 'boolean']).toContain(typeof v);
		const res = await GET({ request: new Request('https://app.test/api/cron/sync-due-wallets?secret=test-secret') } as never);
		expect(res.status).toBe(401);
	});

	it('someone who returns has every wallet that fell behind read, only theirs, with progress shown', async () => {
		await person('back', 't-back', 0);
		await person('other', 't-other', 0);
		for (const [i, id] of ['one', 'two', 'three', 'four', 'fresh'].entries()) {
			await wallet(id, 't-back', EVM(i + 1), ['ethereum']);
			await read(id, 't-back', 'ethereum', id === 'fresh' ? 3_600_000 : 5 * DAY);
		}
		await wallet('not-theirs', 't-other', EVM(9), ['ethereum']);
		const seen: unknown[] = [];
		sync.during = async () => {
			seen.push(await catchUp.catchUpProgress('t-back'));
			expect(await catchUp.catchUpProgress('t-other')).toBeNull();
			// A second visit while it runs starts nothing.
			if (seen.length === 1) await catchUp.catchUpAccounts('back');
		};
		await catchUp.catchUpAccounts('back');
		expect(sync.read.map((r) => r.id).sort()).toEqual(['four', 'one', 'three', 'two']);
		expect(seen).toEqual([0, 1, 2, 3].map((done) => ({ done, total: 4 })));
		expect(await catchUp.catchUpProgress('t-back')).toBeNull();
	}, 20_000);

	it('the hourly job and a catch-up never read the same wallet at once', async () => {
		await person('u1', 't1', 0);
		await wallet('a', 't1', EVM(1), ['ethereum']);
		const rows = await updates.loadWallets();
		let second: unknown;
		sync.during = async () => { second ??= await updates.updateWallets(rows, { budgetMs: 1000 }); };
		expect(await updates.updateWallets(rows, { budgetMs: 1000 })).toMatchObject({ synced: 1 });
		expect(second).toMatchObject({ busy: 1, synced: 0 });
	});

	it('stops starting wallets when its time is up', async () => {
		await person('u1', 't1', 0);
		for (const i of [1, 2, 3]) await wallet(`w${i}`, 't1', EVM(i), ['ethereum']);
		let t = 0;
		const counts = await updates.updateWallets(await updates.loadWallets(), { budgetMs: 100, now: () => (t += 40), pause: async () => {} });
		expect(counts.synced + counts.waiting).toBe(3);
		expect(counts.waiting).toBeGreaterThan(0);
	});
});
