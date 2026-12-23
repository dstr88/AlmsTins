// REAL-POSTGRES TEST, opt-in (RUN_PG_LOOKALIKE_ALERTS=1 + a DATABASE_URL on localhost); it WRITES and
// CREATES TABLES. Point it at an EMPTY, THROWAWAY database.
//
// The look-alike emails end to end: the hourly job over a real history and a real agents' ledger, the
// two switches, what is stored and what is emailed. The mail is a stub: nothing is sent.
//
//   RUN_PG_LOOKALIKE_ALERTS=1 DATABASE_URL=postgres://postgres@127.0.0.1:54329/lookalike_alerts_test \
//     npx vitest run tests/pgLookalikeAlerts.test.ts
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const OPT_IN = process.env.RUN_PG_LOOKALIKE_ALERTS === '1';
const URL_HOST = (() => { try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; } })();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
	throw new Error('RUN_PG_LOOKALIKE_ALERTS=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows and creates tables.');
}
const d = OPT_IN ? describe : describe.skip;

const A = 'tn-a';
const B = 'tn-b';
const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const FAKE = `0x${'f'.repeat(40)}`;
const ME = `0x${'0'.repeat(39)}1`;
const BOT = `0x${'0'.repeat(39)}2`;
const LANDLORD = `0xabcd${'1'.repeat(32)}9f3e`;
const COPY = `0xabcd${'7'.repeat(32)}9f3e`;
const COPY2 = `0xabcd${'8'.repeat(32)}9f3e`;
const START = Date.parse('2026-12-18T12:00:00Z');
const HOUR = 60 * 60_000;

const who = vi.hoisted(() => ({ tenantId: '', isDemo: false }));
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => (who.tenantId ? { ...who } : null) }));
vi.mock('@/lib/authSession', () => ({ getAuthSession: async () => ({ user: { id: 'u1', email: 'manager@shop.example' } }) }));
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string }[], down: false }));
vi.mock('@/lib/email', async (original) => ({
	...(await original<typeof import('../src/lib/email')>()),
	sendMail: async (m: { to: string; subject: string; text: string }) => {
		if (mail.down) throw new Error('mail is down');
		mail.sent.push(m);
		return { messageId: 'x', accepted: [m.to], rejected: [] };
	},
}));

d('look-alike emails, on a real Postgres', () => {
	let run: (sql: string, args?: (string | number | null)[]) => Promise<Record<string, unknown>[]>;
	let job: typeof import('../src/pages/api/cron/lookalike-alerts');
	let route: typeof import('../src/pages/api/account/lookalike-alerts');
	let delivery: typeof import('../src/lib/agentVault/delivery');
	let DEMO: string;
	let n = 0;

	const iso = (ms: number) => new Date(ms).toISOString();
	const plain = (ms: number) => iso(ms).slice(0, 19).replace('T', ' ');
	const tick = async () => {
		const request = new Request('https://app.test/x', { headers: { 'x-cron-secret': 'test-secret' } });
		return (await (job.GET as unknown as (c: unknown) => Promise<Response>)({ request })).json();
	};
	const setSwitch = async (enabled: unknown) => {
		const request = new Request('https://app.test/x', { method: 'POST', body: JSON.stringify({ enabled }) });
		const res = await (route.POST as unknown as (c: unknown) => Promise<Response>)({ request });
		return { status: res.status, body: await res.json() };
	};
	/** A transfer the sync stored just now, that happened `agoMs` ago. */
	const transfer = async (tenant: string, o: { from: string; to: string; agoMs?: number; amount?: string; contract?: string; usd?: number | null; wallet?: string }) => {
		n++;
		await run(
			`INSERT INTO transactions (id, tenant_id, wallet_id, hash, leg, chain, timestamp, from_address, to_address, value, token_symbol, token_decimals, contract_address, tx_type, status, usd_value)
			 VALUES (?, ?, ?, ?, ?, 'ethereum', ?, ?, ?, ?, 'USDC', 6, ?, ?, 'confirmed', ?)`,
			[`t${n}`, tenant, o.wallet ?? `w-${tenant}`, `0x${String(n).padStart(64, '0')}`, `t${n}`, iso(Date.now() - (o.agoMs ?? HOUR / 2)), o.from, o.to, o.amount ?? '0', o.contract ?? USDC, o.from === ME ? 'token_out' : 'token_in', o.usd ?? 0],
		);
	};
	/** The wallet was read just now. */
	const read = async (tenant: string) => {
		await run('DELETE FROM wallet_sync_state WHERE tenant_id = ?', [tenant]);
		await run('INSERT INTO wallet_sync_state (id, tenant_id, wallet_id, chain, last_run_at) VALUES (?, ?, ?, ?, ?)', [`s-${tenant}`, tenant, `w-${tenant}`, 'ethereum', plain(Date.now())]);
	};
	const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
	/** What happens in a day: an hour passes, transfers are read, the job runs. */
	const day = async (...transfers: (() => Promise<void>)[]) => { later(HOUR); for (const t of transfers) await t(); for (const t of [A, B, DEMO]) await read(t); later(60_000); return tick(); };
	const dust = (from: string, tenant = A) => () => transfer(tenant, { from, to: ME });

	const event = async (o: { from: string; direction?: 'in' | 'out'; agoMs?: number; amount?: string; contract?: string; detail?: unknown }) => {
		n++;
		await run(
			`INSERT INTO agent_events (id, tenant_id, tin_id, kind, address, chain, registry, tx_hash, direction, wallet, amount, asset, asset_contract, usd_value, detail_json, occurred_at, created_at)
			 VALUES (?, ?, 'tin-1', 'transaction', ?, 'ethereum', 'none', ?, ?, ?, ?, 'USDC', ?, NULL, ?, ?, ?)`,
			[`e${n}`, A, o.from, `0x${String(n).padStart(64, '0')}`, o.direction ?? 'in', BOT, o.amount ?? '0.01', o.contract ?? USDC, JSON.stringify(o.detail ?? {}), iso(Date.now() - (o.agoMs ?? HOUR / 2)), plain(Date.now())],
		);
	};

	beforeAll(async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: START });
		vi.stubEnv('CRON_SECRET', 'test-secret');
		const { db } = await import('../src/lib/db');
		DEMO = (await import('../src/lib/demo')).DEMO_TENANT_ID;
		run = async (sql, args = []) => (await db.execute({ sql, args })).rows as unknown as Record<string, unknown>[];
		for (const sql of [
			`CREATE TABLE IF NOT EXISTS auth_users (id TEXT PRIMARY KEY, email TEXT, alert_email TEXT, lang TEXT)`,
			`CREATE TABLE IF NOT EXISTS tenant_memberships (id TEXT PRIMARY KEY, tenant_id TEXT, user_id TEXT, role TEXT, created_at TEXT)`,
			`CREATE TABLE IF NOT EXISTS wallets (id TEXT PRIMARY KEY, tenant_id TEXT, address TEXT, label TEXT, chains TEXT, wallet_type TEXT, created_at TEXT)`,
			`CREATE TABLE IF NOT EXISTS wallet_sync_state (id TEXT PRIMARY KEY, tenant_id TEXT, wallet_id TEXT, chain TEXT, last_run_at TEXT)`,
			`CREATE TABLE IF NOT EXISTS address_labels (id TEXT PRIMARY KEY, tenant_id TEXT, address TEXT, label TEXT, source TEXT, category TEXT)`,
			`CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, tenant_id TEXT, wallet_id TEXT, hash TEXT, leg TEXT, chain TEXT, block_number BIGINT, timestamp TEXT, from_address TEXT, to_address TEXT, value TEXT, token_symbol TEXT, token_decimals INTEGER, contract_address TEXT, tx_type TEXT, status TEXT, fee_paid TEXT, usd_value REAL, metadata_json TEXT, is_duplicate INTEGER DEFAULT 0)`,
			`CREATE TABLE IF NOT EXISTS transaction_annotations (id TEXT, tenant_id TEXT, transaction_id TEXT, note TEXT, category TEXT)`,
			`CREATE TABLE IF NOT EXISTS import_transactions (id TEXT, tenant_id TEXT, source TEXT, timestamp_utc TEXT, description TEXT, currency TEXT, amount REAL, to_currency TEXT, to_amount REAL, native_currency TEXT, native_amount REAL, native_usd REAL, kind TEXT, tx_hash TEXT, direction TEXT, asset_symbol TEXT, notes TEXT)`,
			`CREATE TABLE IF NOT EXISTS sui_transactions (id TEXT, tenant_id TEXT, wallet_id TEXT, digest TEXT, coin_type TEXT, symbol TEXT, amount TEXT, decimals INTEGER, timestamp TEXT, fee_mist TEXT, status TEXT, note TEXT, category TEXT)`,
		]) await run(sql);
		for (const [t, lang] of [[A, 'en'], [B, 'fr'], [DEMO, 'en']]) {
			await run('INSERT INTO auth_users (id, email, lang) VALUES (?, ?, ?)', [`u-${t}`, `owner-${t}@example.test`, lang]);
			await run(`INSERT INTO tenant_memberships (id, tenant_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', '2026-01-01')`, [`m-${t}`, t, `u-${t}`]);
		}
		await (await import('../src/lib/agentVault/store')).ensureAgentVaultTables();
		await (await import('../src/lib/agentVault/events')).ensureAgentEventsTable();
		await (await import('../src/lib/lookalikeAlerts/server/store')).ensureLookalikeAlerts();
		await (await import('../src/lib/settingChanges/server/store')).ensureSettingChanges();
		job = await import('../src/pages/api/cron/lookalike-alerts');
		route = await import('../src/pages/api/account/lookalike-alerts');
		delivery = await import('../src/lib/agentVault/delivery');
	});
	afterAll(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

	beforeEach(async () => {
		for (const t of ['lookalike_alerts', 'lookalike_alert_accounts', 'setting_changes', 'transactions', 'wallets', 'wallet_sync_state', 'address_labels', 'agent_events', 'agent_wallets', 'agent_tins', 'agent_destinations']) await run(`DELETE FROM ${t}`);
		await run('DELETE FROM account_messages').catch(() => []);
		who.tenantId = A; who.isDemo = false;
		mail.sent = []; mail.down = false;
		later(24 * HOUR);
		for (const t of [A, B, DEMO]) {
			await run(`INSERT INTO wallets (id, tenant_id, address, label, chains, created_at) VALUES (?, ?, ?, 'Main wallet', '["ethereum"]', '2026-01-01T00:00:00Z')`, [`w-${t}`, t, ME]);
			await run(`INSERT INTO address_labels (id, tenant_id, address, label, source) VALUES (?, ?, ?, 'Landlord', 'user')`, [`l-${t}`, t, LANDLORD]);
			await read(t);
		}
	});

	it('what is stored when it goes live is never emailed; the next look-alike is, once', async () => {
		await transfer(A, { from: COPY, to: ME });
		expect(await tick()).toMatchObject({ ok: true, found: 0, emailed: 0 });
		expect(await day(dust(COPY))).toMatchObject({ found: 0 });
		expect(await day(dust(COPY2))).toMatchObject({ found: 1, emailed: 1 });
		expect(mail.sent).toHaveLength(1);
		expect(mail.sent[0]).toMatchObject({ to: `owner-${A}@example.test`, subject: '⚠️ A look-alike of "Landlord" is in your history' });
		expect(mail.sent[0].text).toContain('In Main wallet, ');
		expect(mail.sent[0].text).not.toContain(COPY2);
		for (let i = 0; i < 3; i++) await day(dust(COPY2));
		expect(mail.sent).toHaveLength(1);
	});

	it('several found in one read are one email; each account gets its own, in its language', async () => {
		await tick();
		expect(await day(dust(COPY), dust(COPY2), dust(COPY, B))).toMatchObject({ found: 3, emailed: 2 });
		expect(mail.sent.map((m) => [m.to, m.subject]).sort()).toEqual([
			[`owner-${A}@example.test`, '⚠️ 2 look-alike addresses are in your history'],
			[`owner-${B}@example.test`, '⚠️ Une imitation de « Landlord » est dans votre historique'],
		]);
	});

	it('an hour in which nothing was read looks at nothing', async () => {
		await tick(); await day();
		later(HOUR);
		expect(await tick()).toMatchObject({ accounts: 0 });
	});

	it('a wallet added with years of history brings no email', async () => {
		await tick();
		later(HOUR);
		await run(`INSERT INTO wallets (id, tenant_id, address, label, chains, created_at) VALUES ('w-new', ?, ?, 'Old wallet', '[]', ?)`, [A, `0x${'0'.repeat(39)}9`, iso(Date.now())]);
		expect(await day(() => transfer(A, { from: COPY, to: ME, wallet: 'w-new', agoMs: 300 * 24 * HOUR }), () => transfer(A, { from: COPY2, to: ME, wallet: 'w-new', agoMs: 2 * HOUR }))).toMatchObject({ found: 0 });
		expect(mail.sent).toEqual([]);
	});

	it('an address really paid and never named counts; a fake payment doesn’t make one, and stops nothing', async () => {
		await run('DELETE FROM address_labels');
		await tick();
		await day(() => transfer(A, { from: ME, to: COPY, amount: '500000000', contract: FAKE }));
		expect(await day(() => transfer(A, { from: LANDLORD, to: ME, amount: '5000000', usd: 5 }))).toMatchObject({ found: 0 });
		await day(() => transfer(A, { from: ME, to: LANDLORD, amount: '9000000', usd: 9 }));
		expect(mail.sent.map((m) => m.subject)).toEqual(['⚠️ A look-alike of an address you paid is in your history']);
		expect(mail.sent[0].text).not.toContain('You sent money to it');
	});

	it('money really sent to a look-alike comes first', async () => {
		await tick();
		await day(() => transfer(A, { from: ME, to: COPY, amount: '9000000', usd: 9 }));
		expect(mail.sent[0]).toMatchObject({ subject: '⚠️ Money was sent to a look-alike address' });
	});

	it('an email the mail server doesn’t take is tried again and only then counts', async () => {
		await tick();
		mail.down = true;
		expect(await day(dust(COPY))).toMatchObject({ found: 1, emailed: 0, emailFailed: 1 });
		later(HOUR);
		expect(await tick()).toMatchObject({ emailFailed: 1 });
		mail.down = false;
		later(HOUR);
		expect(await tick()).toMatchObject({ emailed: 1 });
		later(HOUR);
		expect(await tick()).toMatchObject({ emailed: 0 });
		expect(mail.sent).toHaveLength(1);
	});

	it('two runs at once send one email', async () => {
		await tick();
		later(HOUR); await transfer(A, { from: COPY, to: ME }); await read(A); later(60_000);
		const runs = await Promise.all([tick(), tick()]);
		expect(runs.reduce((n, r) => n + r.emailed, 0)).toBe(1);
		expect(mail.sent).toHaveLength(1);
	});

	it('the switch: recorded and emailed; off finds quietly, and on again sends only what is new', async () => {
		await tick();
		expect((await setSwitch(false)).body).toMatchObject({ ok: true, enabled: false, log: [{ change: 'switch', from: 'on', to: 'off', email: 'manager@shop.example' }] });
		expect(mail.sent.map((m) => m.subject)).toEqual(['The look-alike address email was changed']);
		await setSwitch(false);
		expect(mail.sent).toHaveLength(1);
		expect(await day(dust(COPY))).toMatchObject({ found: 1, emailed: 0 });
		later(1000);
		await setSwitch(true);
		expect(mail.sent).toHaveLength(2);
		expect(await day(dust(COPY), dust(COPY2))).toMatchObject({ found: 1, emailed: 1 });
		expect(mail.sent).toHaveLength(3);
		for (const bad of ['no', 1, null]) expect((await setSwitch(bad)).status).toBe(400);
	});

	it('the demo is never watched and can’t set the switch; a signed-out visitor neither', async () => {
		await tick();
		expect(await day(dust(COPY, DEMO))).toMatchObject({ found: 0 });
		expect(await run('SELECT 1 FROM lookalike_alert_accounts WHERE tenant_id = ?', [DEMO])).toEqual([]);
		who.tenantId = DEMO; who.isDemo = true;
		expect((await setSwitch(false)).status).toBe(403);
		who.tenantId = ''; expect((await setSwitch(false)).status).toBe(401);
	});

	it('one account’s switch and findings are its own', async () => {
		await tick();
		await setSwitch(false);
		mail.sent = [];
		await day(dust(COPY), dust(COPY, B));
		expect(mail.sent.map((m) => m.to)).toEqual([`owner-${B}@example.test`]);
		expect((await run('SELECT tenant_id, state FROM lookalike_alerts ORDER BY tenant_id'))).toEqual([{ tenant_id: A, state: 'off' }, { tenant_id: B, state: 'sent' }]);
	});

	describe('Agentics', () => {
		beforeEach(async () => {
			await run(`INSERT INTO agent_tins (id, tenant_id, label, created_at) VALUES ('tin-1', ?, 'Buyer', '2026-01-01 00:00:00')`, [A]);
			await run(`INSERT INTO agent_wallets (id, tenant_id, tin_id, chain, address, created_at) VALUES ('aw1', ?, 'tin-1', 'ethereum', ?, '2026-01-01 00:00:00')`, [A, BOT]);
			await run(`INSERT INTO agent_destinations (id, tenant_id, tin_id, chain, address, trust_status, created_at) VALUES ('ad1', ?, 'tin-1', 'ethereum', ?, 'trusted', '2026-01-01 00:00:00')`, [A, LANDLORD]);
			await event({ from: COPY2 });
			await tick();
			mail.sent = [];
			later(HOUR);
		});

		it('a look-alike that sends an agent money is one email, with its own switch', async () => {
			await event({ from: COPY, amount: '500' });
			later(60_000);
			expect(await tick()).toMatchObject({ found: 1, emailed: 1 });
			expect(mail.sent).toHaveLength(1);
			expect(mail.sent[0].subject).toBe("Almstins Agentics: a look-alike address turned up in an agent's wallet");
			expect(mail.sent[0].text).toContain('/dashboard/agentics/tins/tin-1');
			expect(mail.sent[0].text).not.toMatch(/Landlord|Buyer|0xabcd/);
			await delivery.saveReportSettings(A, { lookalikeAlerts: false }, { userId: 'u1', email: 'manager@shop.example' });
			expect(mail.sent[1].subject).toBe('Almstins Agentics: the look-alike address email was changed');
			const view = await delivery.getReportSettings(A);
			expect(view.settings.lookalikeAlerts).toBe(false);
			expect(view.lookalikeChanges).toMatchObject([{ from: 'on', to: 'off', email: 'manager@shop.example' }]);
			// The address book's switch is another one.
			const { readSwitch } = await import('../src/lib/lookalikeAlerts/server/store');
			expect(await readSwitch(A, 'book')).toBe(true);
		});

		it('a wallet given to an older agent brings its history, and none of it is news', async () => {
			await run(`UPDATE agent_wallets SET created_at = ?`, [plain(Date.now())]);
			await event({ from: COPY, agoMs: 1.5 * HOUR / 2 });
			later(60_000);
			expect(await tick()).toMatchObject({ found: 0, emailed: 0 });
			later(HOUR);
			await event({ from: `0xabcd${'6'.repeat(32)}9f3e`, agoMs: HOUR / 4 });
			later(60_000);
			expect(await tick()).toMatchObject({ found: 1, emailed: 1 });
		});

		it('a fake payment is still no payment: the email goes; a real one has its own', async () => {
			await event({ from: COPY, direction: 'out', amount: '500', contract: FAKE }); // recorded with no doubt, as before December 18
			later(60_000);
			expect(await tick()).toMatchObject({ found: 1, emailed: 1 });
			later(HOUR);
			const other = `0xabcd${'9'.repeat(32)}9f3e`;
			await event({ from: other }); await event({ from: other, direction: 'out', amount: '5' });
			later(60_000);
			expect(await tick()).toMatchObject({ found: 0 });
		});
	});
});
