// REAL-POSTGRES TEST, opt-in (RUN_PG_PAGE_WATCH=1 + a DATABASE_URL on localhost); it WRITES and
// CREATES TABLES. Point it at an EMPTY, THROWAWAY database.
//
// Page watching end to end: the routes the dashboard calls, the every-minute job, what is stored and
// what is emailed. The pages, the DNS answers and the mail are stubs: no network, nothing is sent.
//
//   RUN_PG_PAGE_WATCH=1 DATABASE_URL=postgres://postgres@127.0.0.1:54329/page_watch_test \
//     npx vitest run tests/pgPageWatch.test.ts
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { paymentMark } from '../src/lib/paymentMark';

const OPT_IN = process.env.RUN_PG_PAGE_WATCH === '1';
const URL_HOST = (() => { try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; } })();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
	throw new Error('RUN_PG_PAGE_WATCH=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows and creates tables.');
}
const d = OPT_IN ? describe : describe.skip;

const OWNER = 'tn-deployment-owner';
const OTHER = 'tn-other';
process.env.OWNER_TENANT_ID = OWNER;

const EVM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const THIEF = '0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb';
const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const LINK = 'https://buy.stripe.com/test_abc123';
const PAGE = 'https://shop.example/pay';

const who = vi.hoisted(() => ({ tenantId: '', isDemo: false }));
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => (who.tenantId ? { ...who } : null) }));
vi.mock('@/lib/authSession', () => ({ getAuthSession: async () => ({ user: { id: `user-of-${who.tenantId}`, email: 'manager@shop.example' } }) }));
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string }[], down: false }));
vi.mock('@/lib/email', async (original) => ({
	...(await original<typeof import('../src/lib/email')>()),
	sendMail: async (m: { to: string; subject: string; text: string }) => {
		if (mail.down) throw new Error('mail is down');
		mail.sent.push(m);
		return { messageId: 'x', accepted: [m.to], rejected: [] };
	},
}));
vi.mock('node:dns/promises', async (original) => {
	const real = await original<typeof import('node:dns/promises')>();
	const lookup = async () => [{ address: '93.184.216.34', family: 4 }];
	return { ...real, default: { ...real, lookup }, lookup };
});

let pages: Record<string, string | (() => Response)>;
let reads: string[];
const html = (...marks: string[]) => `<html><body>${marks.map((m) => `<p>${m}</p>`).join('')}</body></html>`;

d('page watching, on a real Postgres', () => {
	let run: (sql: string, args?: (string | number | null)[]) => Promise<Record<string, unknown>[]>;
	let one: typeof import('../src/pages/api/verify/destinations/[id]/watch');
	let all: typeof import('../src/pages/api/verify/watch');
	let row: typeof import('../src/pages/api/verify/destinations/[id]');
	let job: typeof import('../src/pages/api/cron/watch-pages');
	let lookupUrl: typeof import('../src/lib/verifyEntities').lookupVerifiedUrl;

	const ask = async (handler: unknown, id: string | undefined, method: string, body?: unknown) => {
		if (method !== 'GET') vi.setSystemTime(Date.now() + 1000); // no two requests in one millisecond
		const request = new Request('https://app.test/api', { method, body: body === undefined ? undefined : JSON.stringify(body) });
		const res = await (handler as (ctx: unknown) => Promise<Response>)({ request, params: { id } });
		return { status: res.status, body: await res.json() };
	};
	const put = (id: string, url: string, every = 60) => ask(one.PUT, id, 'PUT', { url, every });
	const tick = async () => {
		const request = new Request('https://app.test/api/cron/watch-pages', { headers: { 'x-cron-secret': 'test-secret' } });
		return (await (job.GET as unknown as (ctx: unknown) => Promise<Response>)({ request })).json();
	};
	/** Moves the clock and runs the job, as the Render clock would. */
	const after = async (minutes: number) => { vi.setSystemTime(Date.now() + minutes * 60_000); return tick(); };
	const dest = async (id: string) => (await run('SELECT * FROM verify_destinations WHERE id = ?', [id]))[0];
	const subjects = () => mail.sent.map((m) => m.subject);
	const add = (id: string, tenant: string, kind: string, rail: string, value: string, label: string | null = null) =>
		run(`INSERT INTO verify_destinations (id, tenant_id, kind, rail, value, label, proof_method, proof_status, proven_at, registered_at)
		     VALUES (?, ?, ?, ?, ?, ?, 'micro_deposit', 'proven', '2026-12-01 00:00:00', '2026-12-01 00:00:00')`, [id, tenant, kind, rail, value, label]);

	beforeAll(async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-18T12:00:00Z') });
		vi.stubEnv('CRON_SECRET', 'test-secret');
		vi.stubGlobal('fetch', async (url: string) => {
			reads.push(url);
			const p = pages[url];
			return typeof p === 'string' ? new Response(p) : p ? p() : new Response('', { status: 404 });
		});
		const { db } = await import('../src/lib/db');
		run = async (sql, args = []) => (await db.execute({ sql, args })).rows as unknown as Record<string, unknown>[];
		for (const sql of [
			`CREATE TABLE IF NOT EXISTS auth_users (id TEXT PRIMARY KEY, email TEXT, alert_email TEXT, lang TEXT)`,
			`CREATE TABLE IF NOT EXISTS tenant_memberships (id TEXT PRIMARY KEY, tenant_id TEXT, user_id TEXT, role TEXT, created_at TEXT)`,
		]) await run(sql);
		for (const t of [OWNER, OTHER]) {
			await run(`INSERT INTO auth_users (id, email, lang) VALUES (?, ?, 'en')`, [`user-of-${t}`, `alerts@${t}.example`]);
			await run(`INSERT INTO tenant_memberships (id, tenant_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', '2026-01-01')`, [`m-${t}`, t, `user-of-${t}`]);
		}
		one = await import('../src/pages/api/verify/destinations/[id]/watch');
		all = await import('../src/pages/api/verify/watch');
		row = await import('../src/pages/api/verify/destinations/[id]');
		job = await import('../src/pages/api/cron/watch-pages');
		({ lookupVerifiedUrl: lookupUrl } = await import('../src/lib/verifyEntities'));
		await (await import('../src/lib/pageWatching/server/store')).ensurePageWatchTables();
		await (await import('../src/lib/settingChanges/server/store')).ensureSettingChanges();
	});
	afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

	beforeEach(async () => {
		for (const t of ['verify_destinations', 'verify_watch_settings', 'setting_changes', 'account_messages']) await run(`DELETE FROM ${t}`).catch(() => []);
		who.tenantId = OWNER; who.isDemo = false;
		mail.sent = []; mail.down = false; reads = [];
		one.reads.reset();
		pages = { [PAGE]: html(paymentMark('ethereum', EVM), paymentMark('tron', TRON), paymentMark('link', LINK)) };
		await add('eth', OWNER, 'address', 'ethereum', EVM, 'Online store');
		await add('trx', OWNER, 'address', 'tron', TRON);
		await add('lnk', OWNER, 'qr', 'url', LINK);
	});

	it('a page is read before it is watched, and the change is recorded and emailed', async () => {
		const res = await put('eth', PAGE);
		expect(res).toMatchObject({ status: 200, body: { ok: true, open: true, pages: [{ destinationId: 'eth', url: PAGE, everyMinutes: 60, problem: null }] } });
		expect(reads).toEqual([PAGE]);
		expect(res.body.log).toMatchObject([{ change: 'watch_on', subject: 'Online store', to: PAGE, email: 'manager@shop.example' }]);
		expect(mail.sent).toHaveLength(1);
		expect(mail.sent[0]).toMatchObject({ to: `alerts@${OWNER}.example`, subject: 'Page watching was changed in your Verify account' });
		expect(mail.sent[0].text).toContain('manager@shop.example');
		expect(await run('SELECT emailed_at FROM setting_changes WHERE emailed_at IS NULL')).toEqual([]);
	});

	it.each<[string, () => void, string]>([
		['no mark', () => { pages[PAGE] = `<p>${EVM}</p>`; }, 'no_mark'],
		['another address marked', () => { pages[PAGE] = html(paymentMark('tron', TRON)); }, 'not_this_one'],
		['a mark that isn’t on the list', () => { pages[PAGE] = html(paymentMark('ethereum', EVM), paymentMark('ethereum', THIEF)); }, 'foreign'],
		['a page that won’t open', () => { pages[PAGE] = () => new Response('', { status: 500 }); }, 'unreachable'],
		['too many redirects', () => { pages[PAGE] = () => new Response(null, { status: 302, headers: { location: PAGE } }); }, 'redirects'],
		['too long', () => { pages[PAGE] = 'x'.repeat(3 * 1024 * 1024); }, 'too_large'],
	])('%s is refused with its reason, and nothing is saved', async (_what, set, error) => {
		set();
		expect(await put('eth', PAGE)).toMatchObject({ status: 422, body: { ok: false, error } });
		expect((await dest('eth')).monitor_url).toBeNull();
		expect(mail.sent).toEqual([]);
	});

	it('a swap is read twice a minute apart, told once without the address, and told again when it is right', async () => {
		await put('eth', PAGE);
		mail.sent = [];
		expect(await after(59)).toMatchObject({ ok: true, due: 0 });
		pages[PAGE] = html(paymentMark('ethereum', THIEF));
		expect(await after(1)).toMatchObject({ due: 1, checked: 1, changed: 1, emailed: 0 });
		expect(mail.sent).toEqual([]);
		expect(await after(1)).toMatchObject({ checked: 1, emailed: 1 });
		expect(subjects()).toEqual(['⚠️ The address on your page was changed: Online store']);
		expect(mail.sent[0].text).not.toContain(THIEF);
		const view = (await ask(all.GET, undefined, 'GET')).body;
		expect(view.pages[0]).toMatchObject({ problem: 'changed', confirmed: true, told: true, found: [THIEF] });
		for (let i = 0; i < 5; i++) await after(60);
		expect(mail.sent).toHaveLength(1);
		pages[PAGE] = html(paymentMark('ethereum', EVM));
		await after(60);
		expect(subjects()).toEqual(['⚠️ The address on your page was changed: Online store', 'Your page shows the right address again: Online store']);
		expect(await dest('eth')).toMatchObject({ monitor_status: 'present', monitor_problem: null, monitor_told: null, monitor_found: null });
	});

	it('an email the mail server doesn’t take is tried again and only then counts', async () => {
		await put('eth', PAGE);
		mail.sent = [];
		pages[PAGE] = html('nothing here');
		await after(60);
		mail.down = true;
		expect(await after(15)).toMatchObject({ missing: 1, emailed: 0, emailFailed: 1 });
		expect((await dest('eth')).monitor_told).toBeNull();
		mail.down = false;
		expect(await after(5)).toMatchObject({ emailed: 1 });
		expect(subjects()).toEqual(['⚠️ Your address is no longer on your page: Online store']);
	});

	it('a failed change email is tried again by the job', async () => {
		mail.down = true;
		await put('eth', PAGE);
		expect(await after(30)).toMatchObject({ changeEmails: 0, changeEmailsFailed: 0 });
		mail.down = false;
		expect(await after(31)).toMatchObject({ changeEmails: 1 });
		expect(subjects()).toEqual(['Page watching was changed in your Verify account']);
		expect(await after(61)).toMatchObject({ changeEmails: 0 });
	});

	it('three destinations on one page cost one read, and one swap is one email', async () => {
		for (const id of ['eth', 'trx', 'lnk']) await put(id, PAGE);
		mail.sent = []; reads = [];
		pages[PAGE] = html(paymentMark('ethereum', THIEF), paymentMark('tron', TRON), paymentMark('link', LINK));
		expect(await after(60)).toMatchObject({ due: 3, checked: 3, changed: 1 });
		expect(reads).toEqual([PAGE]);
		await after(1);
		expect(mail.sent).toHaveLength(1);
	});

	it('the switches: one line each, one email for both, and the checks go on', async () => {
		await put('eth', PAGE);
		mail.sent = [];
		const res = await ask(all.PUT, undefined, 'PUT', { changed: false, missing: false });
		expect(res.body.switches).toEqual({ changed: false, missing: false, unreachable: true });
		expect(res.body.log.map((l: { change: string; to: string }) => [l.change, l.to]).slice(0, 2).sort()).toEqual([['switch_changed', 'off'], ['switch_missing', 'off']]);
		expect(mail.sent).toHaveLength(1);
		expect(mail.sent[0].text).toContain('"The address was changed" was turned off');
		expect(mail.sent[0].text).toContain('"The address or its mark is gone" was turned off');
		await ask(all.PUT, undefined, 'PUT', { changed: false });
		expect(mail.sent).toHaveLength(1);
		pages[PAGE] = html(paymentMark('ethereum', THIEF));
		await after(60); await after(1);
		expect(mail.sent).toHaveLength(1);
		expect((await dest('eth')).monitor_problem).toBe('changed');
		expect((await ask(all.PUT, undefined, 'PUT', { changed: 'no' })).status).toBe(400);
	});

	it('changing the page and how often together is one email; only how often reads nothing', async () => {
		await put('eth', PAGE);
		mail.sent = []; reads = [];
		const next = 'https://shop.example/new';
		pages[next] = pages[PAGE];
		expect((await put('eth', next, 360)).body.log.slice(0, 2).map((l: { change: string }) => l.change).sort()).toEqual(['every', 'page']);
		expect(mail.sent).toHaveLength(1);
		expect(reads).toEqual([next]);
		await put('eth', next, 15);
		expect(reads).toEqual([next]);
		expect(await after(15)).toMatchObject({ due: 1 });
		expect((await put('eth', next, 15)).status).toBe(200);
		expect(mail.sent).toHaveLength(2);
		for (const every of [1, 30, '60', null]) expect((await ask(one.PUT, 'eth', 'PUT', { url: next, every })).status).toBe(400);
	});

	it('stopping, or removing a watched destination, is recorded and emailed', async () => {
		await put('eth', PAGE); await put('trx', PAGE);
		mail.sent = [];
		await ask(one.DELETE, 'eth', 'DELETE');
		expect((await dest('eth')).monitor_url).toBeNull();
		await ask(row.DELETE, 'trx', 'DELETE');
		expect(await dest('trx')).toBeUndefined();
		const log = (await ask(all.GET, undefined, 'GET')).body.log;
		expect(log.slice(0, 2).map((l: { change: string; from: string }) => [l.change, l.from])).toEqual([['watch_off', PAGE], ['watch_off', PAGE]]);
		expect(mail.sent).toHaveLength(2);
		await ask(row.DELETE, 'lnk', 'DELETE');
		expect(mail.sent).toHaveLength(2);
	});

	it('reads asked for by hand are limited, and the scheduled ones are not', async () => {
		await put('eth', PAGE);
		for (let i = 1; i < one.READS_PER_HOUR; i++) expect((await ask(one.POST, 'eth', 'POST')).status).toBe(200);
		expect(await ask(one.POST, 'eth', 'POST')).toMatchObject({ status: 429, body: { error: 'too_many' } });
		expect(await put('trx', PAGE)).toMatchObject({ status: 429 });
		expect(await after(60)).toMatchObject({ checked: 1 });
	});

	it('closed to every other account: nothing is set, read or shown, and clearing still works', async () => {
		await add('o1', OTHER, 'address', 'ethereum', THIEF);
		await run(`UPDATE verify_destinations SET monitor_url = ? WHERE id = 'o1'`, [PAGE]); // saved before this existed
		who.tenantId = OTHER;
		for (const res of [await put('o1', PAGE), await ask(one.POST, 'o1', 'POST'), await ask(all.PUT, undefined, 'PUT', { changed: false })]) {
			expect(res).toMatchObject({ status: 403, body: { ok: false, error: 'not_open' } });
		}
		expect((await ask(all.GET, undefined, 'GET')).body).toEqual({ ok: true, open: false });
		expect(await after(1500)).toMatchObject({ due: 0 });
		expect(reads).toEqual([]);
		expect((await ask(one.DELETE, 'o1', 'DELETE')).body).toEqual({ ok: true, open: false });
		expect((await dest('o1')).monitor_url).toBeNull();
		expect(mail.sent).toEqual([]);
	});

	it('one account never reaches another’s destination or record', async () => {
		await put('eth', PAGE);
		who.tenantId = OTHER;
		for (const [h, m] of [[one.PUT, 'PUT'], [one.POST, 'POST'], [one.DELETE, 'DELETE']] as const) {
			expect((await ask(h, 'eth', m, m === 'PUT' ? { url: PAGE, every: 60 } : undefined)).status).toBe(404);
		}
		expect((await dest('eth')).monitor_url).toBe(PAGE);
		const { readChanges } = await import('../src/lib/settingChanges/server/store');
		expect(await readChanges(OTHER, 'verify_watch', 50)).toEqual([]);
		who.tenantId = ''; expect((await ask(all.GET, undefined, 'GET')).status).toBe(401);
		who.tenantId = OWNER; who.isDemo = true; expect((await put('eth', PAGE)).status).toBe(403);
	});

	it('not for an unproven or paused destination, a PIX code, or a page that isn’t https', async () => {
		await run(`UPDATE verify_destinations SET proof_status = 'unproven' WHERE id = 'eth'`);
		expect(await put('eth', PAGE)).toMatchObject({ status: 409, body: { error: 'not_proven' } });
		await add('pix', OWNER, 'qr', 'pix', `emvqr:${'a'.repeat(64)}`);
		expect(await put('pix', PAGE)).toMatchObject({ status: 400, body: { error: 'not_watchable' } });
		for (const url of ['http://shop.example/pay', 'shop.example', '', `https://shop.example/${'a'.repeat(600)}`]) expect(await put('trx', url)).toMatchObject({ status: 400, body: { error: 'invalid_url' } });
		await put('trx', PAGE);
		await run(`UPDATE verify_destinations SET paused_at = '2026-12-18 00:00:00' WHERE id = 'trx'`);
		expect(await after(60)).toMatchObject({ due: 0 });
	});

	it('a watched payment link is confirmed by its page; an address never is', async () => {
		await put('lnk', PAGE); await put('eth', PAGE);
		expect((await dest('lnk')).last_confirmed_at).toBe((await dest('lnk')).monitor_checked_at);
		expect((await dest('eth')).last_confirmed_at).toBeNull();
		await run(`INSERT INTO verify_claimed_names (name_key, tenant_id, display_name, domain) VALUES ('shop', ?, 'Shop', 'shop.example') ON CONFLICT DO NOTHING`, [OWNER]);
		// Its website is seen all the while: a business name is shown only as long as it is.
		await run(`INSERT INTO verify_domain_proofs (id, tenant_id, domain, challenge_token, status, proven_at, last_seen_at) VALUES ('dp-shop', ?, 'shop.example', 'c', 'proven', '2026-12-01 00:00:00', '2099-01-01 00:00:00')`, [OWNER]);
		const level = async () => (await lookupUrl(LINK))?.level;
		expect(await level()).toBe('verified');
		pages[PAGE] = html(paymentMark('ethereum', EVM));
		for (let i = 0; i < 26; i++) await after(60);
		expect(await level()).toBe('claimed');
		await ask(one.DELETE, 'lnk', 'DELETE');
		expect(await level()).toBe('verified');
	});

	it('a check that fails keeps the page’s turn, and an overlapping one sends nothing twice', async () => {
		await put('eth', PAGE);
		mail.sent = [];
		pages[PAGE] = html(paymentMark('ethereum', THIEF));
		await after(60);
		vi.setSystemTime(Date.now() + 60_000);
		await Promise.all([tick(), tick(), ask(one.POST, 'eth', 'POST')]);
		expect(mail.sent).toHaveLength(1);
	});

	it('deleting the account removes the switches and the record', async () => {
		await put('eth', PAGE);
		await ask(all.PUT, undefined, 'PUT', { unreachable: false });
		const { deleteVerifyAccountData } = await import('../src/lib/verifyAccountDelete');
		const { TENANT_TABLES } = await import('../src/lib/accountDeleteTables');
		await deleteVerifyAccountData(OWNER);
		expect(await run('SELECT 1 FROM verify_watch_settings')).toEqual([]);
		expect(TENANT_TABLES).toContain('setting_changes');
	});
});
