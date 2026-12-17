// REAL-POSTGRES TEST, opt-in (RUN_PG_WALLET_RISKS=1 + a DATABASE_URL on localhost); it WRITES and
// CREATES TABLES. The unit step of CI skips it (vitest.ci.config.ts excludes tests/pg*.test.ts).
//
// Proves the statements behind the wallet security warnings (src/lib/walletRisks/server) and the
// hourly job that fills them. Chain reads and the mail are stubs: no network, nothing is sent.
// Point it at an EMPTY, THROWAWAY database.
//
//   RUN_PG_WALLET_RISKS=1 DATABASE_URL=postgres://postgres@127.0.0.1:54329/wallet_risks_test \
//     npx vitest run tests/pgWalletRisks.test.ts
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

const OPT_IN = process.env.RUN_PG_WALLET_RISKS === '1';
const URL_HOST = (() => { try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; } })();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
	throw new Error('RUN_PG_WALLET_RISKS=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows and creates tables.');
}
const d = OPT_IN ? describe : describe.skip;

const BAD = `0x${'bb'.repeat(20)}`;
const EVM = (n: number) => `0x${String(n).padStart(40, '0')}`;
const BTC = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';

const chain = vi.hoisted(() => ({ flagged: new Set<string>(), unread: new Set<string>(), approvals: [] as string[], asked: [] as string[] }));
vi.mock('@/lib/approvals/delegation', async (original) => ({
	...(await original<typeof import('@/lib/approvals/delegation')>()),
	checkChainDelegation: async (c: string, address: string) => {
		chain.asked.push(`${c}:${address}`);
		if (chain.unread.has(c)) return { status: 'unread', item: null };
		if (c !== 'polygon' || !chain.flagged.has(address)) return { status: 'read', item: null };
		return { status: 'read', item: { chain: c, delegate: { address: BAD, name: 'Claim at evil.example', checker: { hits: ['phishing'], complete: true, goplus: true } } } };
	},
}));
vi.mock('@/lib/approvals/cache', async (original) => ({
	...(await original<typeof import('@/lib/approvals/cache')>()),
	runApprovalsCheck: async (_t: string, id: string) => { chain.approvals.push(id); },
}));
const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; text: string }>, fail: false }));
vi.mock('@/lib/email', async (original) => ({
	...(await original<typeof import('@/lib/email')>()),
	sendMail: async (m: { to: string; text: string }) => {
		if (mail.fail) throw new Error('mail is down');
		mail.sent.push(m);
		return { messageId: 'x', accepted: [m.to], rejected: [] };
	},
}));

d('the wallet security warnings, on a real Postgres', () => {
	let db: typeof import('../src/lib/db').db;
	let store: typeof import('../src/lib/walletRisks/server/store');
	let views: typeof import('../src/lib/walletRisks/server/views');
	let alertSwitch: typeof import('../src/lib/walletRisks/server/alertSwitch');
	let GET: (ctx: never) => Promise<Response>;
	const run = (sql: string, args: Array<string | number | null> = []) => db.execute({ sql, args });
	const wallet = (id: string, tenant: string, address: string) =>
		run(`INSERT INTO wallets (id, tenant_id, address, label, chains, is_default, created_at, wallet_type) VALUES (?, ?, ?, ?, '[]', 0, '2026-01-01', 'onchain')`, [id, tenant, address, id]);
	const holds = (id: string, tenant: string, c: string, usd: number, at: string) =>
		run(`INSERT INTO wallet_snapshots (tenant_id, wallet_id, chain, totals_usd, captured_at) VALUES (?, ?, ?, ?, ?)`, [tenant, id, c, usd, at]);
	const person = async (id: string, tenant: string) => {
		await run(`INSERT INTO auth_users (id, email, active_tenant_id, last_active_on) VALUES (?, ?, ?, ?)`, [id, `${id}@example.test`, tenant, new Date().toISOString().slice(0, 10)]);
		await run(`INSERT INTO tenant_memberships (id, tenant_id, user_id, role) VALUES (?, ?, ?, 'owner')`, [`m-${id}`, tenant, id]);
	};
	const job = async () => {
		vi.stubEnv('CRON_SECRET', 'test-secret');
		const res = await GET({ request: new Request('https://app.test/api/cron/check-wallet-risks', { headers: { 'x-cron-secret': 'test-secret' } }) } as never);
		return res.json();
	};
	const overdue = () => run(`UPDATE wallet_risk_checks SET delegations_at = '2026-01-01T00:00:00.000Z', approvals_at = ?`, [new Date().toISOString()]);

	beforeAll(async () => {
		({ db } = await import('../src/lib/db'));
		for (const sql of [
			`CREATE TABLE IF NOT EXISTS cache (cache_key TEXT PRIMARY KEY, value_json TEXT, expires_at BIGINT, updated_at BIGINT)`,
			`CREATE TABLE IF NOT EXISTS auth_users (id TEXT PRIMARY KEY, email TEXT, alert_email TEXT, active_tenant_id TEXT, last_login TEXT, last_active_on TEXT)`,
			`CREATE TABLE IF NOT EXISTS tenant_memberships (id TEXT PRIMARY KEY, tenant_id TEXT, user_id TEXT, role TEXT, created_at TEXT)`,
			`CREATE TABLE IF NOT EXISTS wallets (id TEXT PRIMARY KEY, tenant_id TEXT, user_id TEXT, address TEXT, label TEXT, chains TEXT, is_default INTEGER, created_at TEXT, wallet_type TEXT)`,
			`CREATE TABLE IF NOT EXISTS wallet_sync_state (tenant_id TEXT, wallet_id TEXT, chain TEXT, last_block_number BIGINT, last_timestamp TEXT, last_run_at TEXT, PRIMARY KEY (tenant_id, wallet_id, chain))`,
			`CREATE TABLE IF NOT EXISTS wallet_snapshots (id SERIAL PRIMARY KEY, tenant_id TEXT, wallet_id TEXT, chain TEXT, totals_usd REAL, captured_at TEXT)`,
		]) await run(sql);
		store = await import('../src/lib/walletRisks/server/store');
		views = await import('../src/lib/walletRisks/server/views');
		alertSwitch = await import('../src/lib/walletRisks/server/alertSwitch');
		GET = (await import('../src/pages/api/cron/check-wallet-risks')).GET as never;
		await store.ensureWalletRiskTable();
		await (await import('../src/lib/accountMessages')).ensureAccountMessagesTable();
	});

	beforeEach(async () => {
		for (const t of ['cache', 'auth_users', 'tenant_memberships', 'wallets', 'wallet_sync_state', 'wallet_snapshots', 'wallet_risk_checks', 'account_messages']) await run(`DELETE FROM ${t}`);
		chain.flagged.clear(); chain.unread.clear(); chain.approvals = []; chain.asked = []; mail.sent = []; mail.fail = false;
		for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {});
		await person('u1', 't1');
		await wallet('w1', 't1', EVM(1));
	});

	it('a new wallet gets its approvals check, an older one only the daily delegation read', async () => {
		expect(await job()).toMatchObject({ ok: true, wallets: 1, approvals: 1, delegations: 0, failed: 0 });
		expect(chain.approvals).toEqual(['w1']);
		await store.saveDelegations('t1', 'w1', new Date().toISOString(), {});
		await overdue();
		expect(await job()).toMatchObject({ approvals: 0, delegations: 1 });
		expect(chain.asked).toHaveLength(4);
		expect(await job()).toMatchObject({ approvals: 0, delegations: 0 });
	});

	it('one email for a red risk while funds are there, then none until it goes away and comes back', async () => {
		await store.saveDelegations('t1', 'w1', new Date().toISOString(), {});
		chain.flagged.add(EVM(1));
		await holds('w1', 't1', 'polygon', 900, '2026-12-01');
		await holds('w1', 't1', 'polygon', 250, '2026-12-02');
		await holds('w1', 't1', 'ethereum', 50, '2026-12-01');
		await overdue();
		expect(await job()).toMatchObject({ delegations: 1, notified: 1, notify_failed: 0 });
		expect(mail.sent.map((m) => m.to)).toEqual(['u1@example.test']);
		expect(mail.sent[0].text).toContain('$300.00');
		expect(mail.sent[0].text).toContain(BAD);
		expect(mail.sent[0].text).not.toContain('evil.example');
		await overdue();
		expect(await job()).toMatchObject({ delegations: 1, notified: 0 });

		chain.flagged.clear();
		await overdue();
		await job();
		expect((await store.loadRiskState('t1', 'w1')).told).toEqual([]);
		chain.flagged.add(EVM(1));
		await overdue();
		expect(await job()).toMatchObject({ notified: 1 });
	});

	it('no funds: the warning is stored, the email waits for the funds', async () => {
		await store.saveDelegations('t1', 'w1', new Date().toISOString(), {});
		chain.flagged.add(EVM(1));
		await overdue();
		expect(await job()).toMatchObject({ notified: 0 });
		expect((await views.loadWalletRisks('t1'))[0]).toMatchObject({ hasFunds: false, risks: [{ code: 'delegation' }] });
		await holds('w1', 't1', 'polygon', 10, '2026-12-03');
		expect(await job()).toMatchObject({ notified: 1 });
	});

	it('turned off: no email, and the risk is still owed if it is turned on again', async () => {
		await store.saveDelegations('t1', 'w1', new Date().toISOString(), {});
		chain.flagged.add(EVM(1));
		await holds('w1', 't1', 'polygon', 10, '2026-12-03');
		expect(await alertSwitch.readWalletRiskAlert('u1')).toBe(true);
		await alertSwitch.setWalletRiskAlert('u1', false);
		expect(await alertSwitch.readWalletRiskAlert('u1')).toBe(false);
		await overdue();
		expect(await job()).toMatchObject({ notified: 0 });
		expect(mail.sent).toEqual([]);
		await alertSwitch.setWalletRiskAlert('u1', true);
		expect(await job()).toMatchObject({ notified: 1 });
	});

	it('a network that did not answer keeps the warning', async () => {
		await store.saveDelegations('t1', 'w1', new Date().toISOString(), {});
		chain.flagged.add(EVM(1));
		await overdue();
		await job();
		chain.flagged.clear(); chain.unread.add('polygon');
		await overdue();
		await job();
		const [view] = await views.loadWalletRisks('t1');
		expect(view.risks).toMatchObject([{ code: 'delegation', chain: 'polygon' }]);
		expect(view.unfinished).toContain('polygon');
	});

	it('each part of the row is written on its own, and only by its own account', async () => {
		await wallet('b1', 't1', BTC);
		await store.saveUtxoKey('t1', 'b1', { spent: true, balanceSats: 2_100_000_000_000_000 });
		await store.saveFirstUsed('t1', 'b1', '2014-05-01T00:00:00.000Z');
		await store.saveFirstUsed('t1', 'b1', '2019-05-01T00:00:00.000Z');
		await store.saveBrowserAnswer('t1', 'b1', 'yes');
		await store.saveBrowserAnswer('t2', 'b1', 'no');
		const s = await store.loadRiskState('t1', 'b1');
		expect(s).toMatchObject({ key: { spent: true, balanceSats: 2_100_000_000_000_000 }, firstUsedAt: '2014-05-01T00:00:00.000Z', browser: 'yes' });
		const view = (await views.loadWalletRisks('t1')).find((v) => v.walletId === 'b1');
		expect(view?.risks.map((r) => r.code)).toEqual(['browser', 'key_visible']);
		expect(await views.loadWalletRisks('t2')).toEqual([]);
		await store.deleteRiskCheck('t2', 'b1');
		expect((await store.loadRiskState('t1', 'b1')).browser).toBe('yes');
		await store.deleteRiskCheck('t1', 'b1');
		expect((await store.loadRiskState('t1', 'b1')).browser).toBeNull();
	});

	it('writes nothing for the demo', async () => {
		const { DEMO_TENANT_ID } = await import('../src/lib/demo');
		await store.saveUtxoKey(DEMO_TENANT_ID, 'demo', { spent: true, balanceSats: 1 });
		await store.saveFirstUsed(DEMO_TENANT_ID, 'demo', '2014-01-01T00:00:00.000Z');
		expect(Number((await run(`SELECT COUNT(*) AS n FROM wallet_risk_checks`)).rows[0].n)).toBe(0);
	});
});
