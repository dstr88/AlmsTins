// REAL-POSTGRES TEST, opt-in (RUN_PG_WEBSITE_GUARD=1 + a DATABASE_URL on localhost); it WRITES and
// CREATES TABLES. Point it at an EMPTY, THROWAWAY database.
//
// Almstins Verify, one account per website, end to end: the routes the dashboard calls, the page the
// emailed links open, the hourly job, what is stored and what is emailed. The websites, the DNS
// answers, the blockchains and the mail are stubs: no network, nothing is sent. Every account, name
// and address is invented.
//
//   RUN_PG_WEBSITE_GUARD=1 DATABASE_URL=postgres://postgres@127.0.0.1:54331/website_guard_test \
//     npx vitest run tests/pgWebsiteGuard.test.ts
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const OPT_IN = process.env.RUN_PG_WEBSITE_GUARD === '1';
const URL_HOST = (() => { try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; } })();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
  throw new Error('RUN_PG_WEBSITE_GUARD=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows and creates tables.');
}
const d = OPT_IN ? describe : describe.skip;

const FIRST = 'tn-first-owner';
const SECOND = 'tn-second-account';
const THIRD = 'tn-third-account';
const PLATFORM = 'tn-platform';
const ALL = [FIRST, SECOND, THIRD, PLATFORM];
process.env.VERIFY_ENTITY_TENANTS = PLATFORM;

const hex = (n: string) => `0x${n.repeat(40).slice(0, 40)}`;
/** The wallet each account takes payments with. */
const WALLET: Record<string, string> = { [FIRST]: hex('1a'), [SECOND]: hex('2b'), [THIRD]: hex('3c'), [PLATFORM]: hex('4d') };
/** The wallet each account names to control its website. */
const CONTROL: Record<string, string> = { [FIRST]: hex('a1'), [SECOND]: hex('b2'), [THIRD]: hex('c3'), [PLATFORM]: hex('d4') };
const SPARE = hex('e5');
const STRANGE = hex('f6');
const SHOP = 'shop.com';
const main = (t: string) => `${t}@mail.example.org`;
const second = (t: string) => `friend-of-${t}@post.example.net`;

const START = Date.parse('2026-12-20T12:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const who = vi.hoisted(() => ({ tenantId: '', isDemo: false }));
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => (who.tenantId ? { ...who } : null) }));
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string; html?: string }[], down: false }));
vi.mock('@/lib/email', async (original) => ({
  ...(await original<typeof import('../src/lib/email')>()),
  sendMail: async (m: { to: string; subject: string; text: string }) => {
    if (mail.down) throw new Error('mail is down');
    mail.sent.push(m);
    return { messageId: 'x', accepted: [m.to], rejected: [] };
  },
}));

/** What was sent on the pretend blockchain: "<address> <amount>", each one from the address to itself. */
const chain = vi.hoisted(() => ({ sent: new Set<string>() }));
vi.mock('@/lib/verifyDeposit', async (original) => ({
  ...(await original<typeof import('../src/lib/verifyDeposit')>()),
  captureSelfSendBaseline: async () => null,
  detectBoundSelfSend: async (c: { address: string; expected: bigint }) =>
    (chain.sent.has(`${c.address.toLowerCase()} ${c.expected}`) ? { found: true } : { found: false, reason: 'not_yet' }),
}));

/** The pretend internet: files by URL (a string, or a status), TXT records by name (or an error code). */
const net = vi.hoisted(() => ({ files: {} as Record<string, string | number>, txt: {} as Record<string, string[] | string> }));
vi.mock('node:dns/promises', async (original) => {
  const real = await original<typeof import('node:dns/promises')>();
  const lookup = async () => [{ address: '93.184.216.34', family: 4 }];
  const resolveTxt = async (name: string) => {
    const r = net.txt[name] ?? 'ENOTFOUND';
    if (typeof r === 'string') throw Object.assign(new Error(r), { code: r });
    return r.map((v) => [v]);
  };
  const resolve4 = async () => ['93.184.216.34'];
  return { ...real, default: { ...real, lookup, resolveTxt, resolve4 }, lookup, resolveTxt, resolve4 };
});

/** The database fails while a website is being claimed. */
const fault = vi.hoisted(() => ({ claim: false }));
vi.mock('@/lib/db', async (original) => {
  const real = await original<typeof import('../src/lib/db')>();
  return {
    ...real,
    db: {
      ...real.db,
      execute: (s: any, a?: any) => (real.db.execute as any)(s, a),
      batch: (stmts: any[], mode?: any) => (fault.claim && stmts.some((s) => String(s.sql ?? s).includes('INSERT INTO verify_websites'))
        ? Promise.reject(new Error('connection reset')) : (real.db.batch as any)(stmts, mode)),
    },
  };
});

const wellKnown = (host: string) => `https://${host}/.well-known/almstins-verify.json`;
type Place = { website?: string; changeId?: string; purpose?: string; slot?: 1 | 2 };
type Kind = 'move' | 'release' | 'wallet' | 'email';

d('one account per website, on a real Postgres', () => {
  let run: (sql: string, args?: (string | number | null)[]) => Promise<Record<string, any>[]>;
  let reg: typeof import('../src/lib/verifyRegistry');
  let routes: Record<'prove' | 'roster' | 'guard' | 'entityConnect' | 'monitor', any>;
  let job: typeof import('../src/lib/websiteGuard/server/job');
  let store: typeof import('../src/lib/websiteGuard/server/store');
  let page: typeof import('../src/lib/websiteGuard/server/linkPage');
  let encrypt: (challenge: string, addresses: string[]) => Promise<string>;

  const call = async (handler: any, body?: unknown, params: Record<string, string> = {}) => {
    const res: Response = await handler({
      request: new Request('https://app.test/api', body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }), params,
    });
    return { status: res.status, body: await res.json() };
  };
  const as = async <T>(tenant: string, fn: () => Promise<T>): Promise<T> => {
    const before = who.tenantId; who.tenantId = tenant;
    try { return await fn(); } finally { who.tenantId = before; }
  };
  const act = async (tenant: string, body: Record<string, unknown>) => (await as(tenant, () => call(routes.guard.POST, { lang: 'en', ...body }))).body;
  const view = async (tenant: string) => (await as(tenant, () => call(routes.guard.GET))).body.view;
  const at = (ms: number) => vi.setSystemTime(START + ms);
  const tick = () => job.runWebsiteGuard(Date.now());

  // ── The website ─────────────────────────────────────────────────────────────
  const code = (tenant: string, domain = SHOP) => reg.issueChallenge(tenant, domain);
  /** Puts this account's code on the website. One file per website: it replaces what was there. */
  const publish = async (tenant: string, how: 'file' | 'list' | 'dns' = 'file', domain = SHOP, addresses = [WALLET[tenant]]) => {
    const token = await code(tenant, domain);
    if (how === 'file') net.files[wellKnown(domain)] = JSON.stringify({ almstins: { version: 1, challenge: token, addresses } });
    if (how === 'list') {
      net.files[`https://${domain}/list.json`] = await encrypt(token, addresses);
      net.txt[`_almstins-verify.${domain}`] = [`https://${domain}/list.json`];
    }
    if (how === 'dns') net.txt[`_almstins-verify.${domain}`] = [token];
  };
  /** Presses "Verify now" for this account's wallet. */
  const verifyNow = async (tenant: string, domain = SHOP): Promise<string> =>
    (await as(tenant, () => call(routes.prove.POST, { domain }, { id: `d-${tenant}` }))).body.outcome;

  // ── The satoshi test of a control wallet ────────────────────────────────────
  const pass = async (tenant: string, place: Place, address: string): Promise<string> => {
    const named = await act(tenant, { action: 'wallet', purpose: 'setup', ...place, rail: 'ethereum', address });
    if (!named.ok) return named.error;
    const { challenge } = await act(tenant, { action: 'testAmount', testId: named.testId });
    chain.sent.add(`${address.toLowerCase()} ${challenge.baseAmount}`);
    return (await act(tenant, { action: 'testCheck', testId: named.testId })).outcome;
  };

  // ── The emails ──────────────────────────────────────────────────────────────
  const subjectsTo = (email: string) => mail.sent.filter((m) => m.to === email).map((m) => m.subject);
  const linkIn = (email: string, param: 't' | 's' = 't'): string => {
    for (const m of [...mail.sent].reverse()) {
      const hit = m.to === email && m.text.match(new RegExp(`https://\\S+/verify/website\\?${param}=\\S+`));
      if (hit) return hit[0];
    }
    throw new Error(`no link for ${email}`);
  };
  /** Opens the page behind a link, or presses one of its buttons; what it shows. */
  const open = async (url: string, button?: 'yes' | 'no' | 'press') => {
    const u = new URL(url);
    const fields = new URLSearchParams(u.searchParams);
    if (button && button !== 'press') fields.set('answer', button);
    return (await page.linkPage(button ? new Request(`${u.origin}${u.pathname}`, { method: 'POST', body: fields }) : new Request(u))).view;
  };

  // ── Whole steps ─────────────────────────────────────────────────────────────
  /** Names the control wallet (or wallets) and the two addresses, up to the code on the website. */
  const setUp = async (tenant: string, domain = SHOP, wallets = [CONTROL[tenant]]) => {
    const { website } = await act(tenant, { action: 'begin', domain });
    for (const [i, w] of wallets.entries()) expect(await pass(tenant, { website, slot: (i + 1) as 1 | 2 }, w)).toBe('proven');
    expect(await act(tenant, { action: 'email', website, email: second(tenant) })).toMatchObject({ ok: true });
    expect(await open(linkIn(second(tenant)), 'yes')).toBe('accepted');
  };
  const own = async (tenant: string, domain = SHOP, wallets?: string[]) => {
    await setUp(tenant, domain, wallets);
    await publish(tenant, 'file', domain);
    expect(await act(tenant, { action: 'check', website: domain })).toMatchObject({ ok: true });
    mail.sent = [];
  };
  const ask = async (tenant: string, kind: Kind, more: Record<string, unknown> = {}, website = SHOP): Promise<string> => {
    const r = await act(tenant, { action: 'change', website, kind, ...more });
    expect(r).toMatchObject({ ok: true });
    return r.changeId;
  };
  const change = async (id: string) => (await run('SELECT * FROM verify_website_changes WHERE id = ?', [id]))[0];
  const owner = async (website = SHOP) => (await run('SELECT tenant_id FROM verify_websites WHERE website = ?', [website]))[0]?.tenant_id;
  const lock = async (website = SHOP) => (await run('SELECT * FROM verify_websites WHERE website = ?', [website]))[0];
  const wallet = async (tenant: string) =>
    (await run('SELECT proof_status, proof_method, proof_domain FROM verify_destinations WHERE id = ?', [`d-${tenant}`]))[0];
  const proof = async (tenant: string, domain = SHOP) =>
    (await run('SELECT * FROM verify_domain_proofs WHERE tenant_id = ? AND domain = ?', [tenant, domain]))[0];
  const settleOwnSide = async () => {
    expect(await pass(SECOND, { website: SHOP, slot: 1 }, CONTROL[SECOND])).toBe('proven');
    await act(SECOND, { action: 'email', website: SHOP, email: second(SECOND) });
    expect(await open(linkIn(second(SECOND)), 'yes')).toBe('accepted');
  };
  /** A move with everything on the asking side ready, and nothing shown yet. */
  const readyToMove = async (wallets?: string[]): Promise<string> => {
    await own(FIRST, SHOP, wallets);
    const id = await ask(SECOND, 'move');
    await settleOwnSide();
    mail.sent = [];
    return id;
  };
  const started = async (): Promise<string> => {
    const id = await readyToMove();
    expect(await pass(SECOND, { changeId: id, purpose: 'current' }, CONTROL[FIRST])).toBe('proven');
    await act(SECOND, { action: 'confirmEmail', changeId: id });
    expect(await open(linkIn(main(FIRST)), 'press')).toBe('confirmed');
    expect(await change(id)).toMatchObject({ state: 'waiting' });
    return id;
  };

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: START });
    vi.stubEnv('CRON_SECRET', 'test-secret');
    vi.stubEnv('AUTH_URL', 'https://app.test');
    vi.stubEnv('VERIFY_ENTITY_SECRET', 'ab'.repeat(32));
    const enc = await import('../src/lib/verifyEncryption');
    const pair = await crypto.subtle.generateKey(
      { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt'],
    );
    vi.stubEnv('ALMSTINS_VERIFY_ENCRYPTION_KEY', JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)));
    encrypt = async (challenge, addresses) => JSON.stringify(await enc.encryptRosterPayload(
      JSON.stringify({ almstins: { version: 1, challenge, addresses: addresses.map((address) => ({ address, label: null })) } }),
      (await enc.getPublicKeyJwk())!,
    ));
    vi.stubGlobal('fetch', async (url: string) => {
      const f = net.files[String(url)] ?? 404;
      if (f === 0) throw new Error('timed out');
      return typeof f === 'string' ? new Response(f) : new Response('', { status: f });
    });
    const { db } = await import('../src/lib/db');
    run = async (sql, args = []) => (await db.execute({ sql, args })).rows as any[];
    for (const sql of [
      `CREATE TABLE IF NOT EXISTS auth_users (id TEXT PRIMARY KEY, email TEXT, alert_email TEXT, lang TEXT)`,
      `CREATE TABLE IF NOT EXISTS tenant_memberships (id TEXT PRIMARY KEY, tenant_id TEXT, user_id TEXT, role TEXT, created_at TEXT)`,
    ]) await run(sql);
    reg = await import('../src/lib/verifyRegistry');
    await reg.ensureVerifyTables();
    await (await import('../src/lib/verifyEntities')).ensureEntityTables();
    routes = {
      prove: await import('../src/pages/api/verify/destinations/[id]/prove'),
      roster: await import('../src/pages/api/verify/roster/check'),
      guard: await import('../src/pages/api/verify/website-guard/index'),
      entityConnect: await import('../src/pages/api/verify/entities/[id]/connect'),
      monitor: await import('../src/pages/api/cron/verify-monitor'),
    };
    job = await import('../src/lib/websiteGuard/server/job');
    store = await import('../src/lib/websiteGuard/server/store');
    page = await import('../src/lib/websiteGuard/server/linkPage');
  });
  afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  beforeEach(async () => {
    at(0);
    for (const t of [
      'verify_websites', 'verify_website_setups', 'verify_website_changes', 'verify_control_tests', 'verify_website_notices',
      'verify_domain_proofs', 'verify_destinations', 'verify_claimed_names', 'verified_entities', 'verified_address_mirror',
      'verify_deposit_challenges', 'verify_deposit_amount_log', 'account_messages',
    ]) await run(`DELETE FROM ${t}`).catch(() => []);
    net.files = {}; net.txt = {}; chain.sent.clear(); mail.sent = []; mail.down = false; fault.claim = false;
    who.tenantId = ''; who.isDemo = false;
    for (const t of ALL) {
      await run(`INSERT INTO auth_users (id, email, lang) VALUES (?, ?, 'en') ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email`, [`u-${t}`, main(t)]);
      await run(`INSERT INTO tenant_memberships (id, tenant_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', '2026-01-01') ON CONFLICT DO NOTHING`, [`m-${t}`, t, `u-${t}`]);
      await run(`INSERT INTO verify_destinations (id, tenant_id, kind, rail, value, label, registered_at) VALUES (?, ?, 'address', 'ethereum', ?, ?, '2026-12-01 00:00:00')`,
        [`d-${t}`, t, WALLET[t], `Shop of ${t}`]);
    }
  });

  // ── 1. Proving a website ────────────────────────────────────────────────────
  describe('proving a website', () => {
    it.each(['file', 'list', 'dns'] as const)('the code alone records nothing until the wallet and both addresses are settled (%s)', async (how) => {
      await publish(FIRST, how);
      expect(await verifyNow(FIRST)).toBe('website_setup');
      expect(await wallet(FIRST)).toMatchObject({ proof_status: 'unproven', proof_domain: null });
      expect(await owner()).toBeUndefined();
      await setUp(FIRST);
      expect(await verifyNow(FIRST)).toBe(how === 'dns' ? 'name_attached' : 'proven');
      expect(await owner()).toBe(FIRST);
      if (how !== 'dns') expect(await wallet(FIRST)).toMatchObject({ proof_status: 'proven', proof_domain: SHOP });
    });

    it.each([
      ['the wallet was named but not tested', async () => {
        await act(FIRST, { action: 'begin', domain: SHOP });
        await act(FIRST, { action: 'wallet', website: SHOP, slot: 1, rail: 'ethereum', address: CONTROL[FIRST] });
        await act(FIRST, { action: 'email', website: SHOP, email: second(FIRST) });
        await open(linkIn(second(FIRST)), 'yes');
      }],
      ['the second address has not answered', async () => {
        await act(FIRST, { action: 'begin', domain: SHOP });
        await pass(FIRST, { website: SHOP, slot: 1 }, CONTROL[FIRST]);
        await act(FIRST, { action: 'email', website: SHOP, email: second(FIRST) });
        expect(await open(linkIn(second(FIRST)))).toBe('invite'); // Opening it is not an answer.
      }],
      ['the second address said no', async () => {
        await act(FIRST, { action: 'begin', domain: SHOP });
        await pass(FIRST, { website: SHOP, slot: 1 }, CONTROL[FIRST]);
        await act(FIRST, { action: 'email', website: SHOP, email: second(FIRST) });
        expect(await open(linkIn(second(FIRST)), 'no')).toBe('declined');
      }],
      ['the sign-in address is at the website', async () => {
        await run(`UPDATE auth_users SET email = 'me@shop.com' WHERE id = ?`, [`u-${FIRST}`]);
        await act(FIRST, { action: 'begin', domain: SHOP });
        await pass(FIRST, { website: SHOP, slot: 1 }, CONTROL[FIRST]);
        await act(FIRST, { action: 'email', website: SHOP, email: second(FIRST) });
        await open(linkIn(second(FIRST)), 'yes');
      }],
    ] as [string, () => Promise<void>][])('is refused while %s', async (_why, steps) => {
      await steps();
      await publish(FIRST);
      expect(await verifyNow(FIRST)).toBe('website_setup');
      expect(await act(FIRST, { action: 'check', website: SHOP })).toMatchObject({ ok: false, error: 'not_ready' });
      expect(await owner()).toBeUndefined();
    });

    it('a test that nobody sent for proves nothing', async () => {
      await act(FIRST, { action: 'begin', domain: SHOP });
      const { testId } = await act(FIRST, { action: 'wallet', website: SHOP, slot: 1, rail: 'ethereum', address: CONTROL[FIRST] });
      await act(FIRST, { action: 'testAmount', testId });
      expect((await act(FIRST, { action: 'testCheck', testId })).outcome).toBe('not_yet');
      expect((await view(FIRST)).setups[0].wallets).toEqual([]);
    });

    it('a second address at the website, or the sign-in mailbox again, is refused', async () => {
      await run(`UPDATE auth_users SET email = 'owner@gmail.com' WHERE id = ?`, [`u-${FIRST}`]);
      await act(FIRST, { action: 'begin', domain: SHOP });
      for (const [email, error] of [['me@shop.com', 'at_website'], ['me@mail.shop.com', 'at_website'], ['o.wner+x@googlemail.com', 'same_mailbox'], ['nope', 'invalid']]) {
        expect(await act(FIRST, { action: 'email', website: SHOP, email })).toMatchObject({ ok: false, error });
      }
      expect(mail.sent).toEqual([]);
    });

    it('when the database fails, nothing is recorded for anyone', async () => {
      await setUp(FIRST); await publish(FIRST);
      fault.claim = true;
      expect(await verifyNow(FIRST)).toBe('website_unknown');
      fault.claim = false;
      expect(await wallet(FIRST)).toMatchObject({ proof_status: 'unproven' });
      expect(await owner()).toBeUndefined();
      expect(await verifyNow(FIRST)).toBe('proven');
    });

    it('two accounts at the same moment: one gets the website', async () => {
      for (const t of [FIRST, SECOND, THIRD]) { await setUp(t); await code(t); }
      const claims = await Promise.all([FIRST, SECOND, THIRD].map((t) => reg.recordDomainControlProof(t, SHOP)));
      expect([...claims].sort()).toEqual(['proven', 'taken', 'taken']);
      expect(await run('SELECT tenant_id FROM verify_domain_proofs WHERE proven_at IS NOT NULL')).toHaveLength(1);
    });
  });

  // ── 2. The first account keeps it ───────────────────────────────────────────
  describe('the first account keeps the website', () => {
    it.each(['file', 'list', 'dns'] as const)('another account with its code on the website gets nothing (%s), and the owner is told', async (how) => {
      await own(FIRST);
      const before = await wallet(FIRST);
      await setUp(THIRD, 'other.com');
      mail.sent = [];
      net.files = {}; net.txt = {};
      await publish(SECOND, how);
      expect(await verifyNow(SECOND)).toBe('website_taken');
      expect(await wallet(SECOND)).toMatchObject({ proof_status: 'unproven', proof_domain: null });
      expect((await proof(SECOND)).proven_at).toBeNull();
      expect(await wallet(FIRST)).toEqual(before);
      for (const email of [main(FIRST), second(FIRST)]) expect(subjectsTo(email)).toEqual([`Another account tried to prove ${SHOP}`]);
      expect(mail.sent).toHaveLength(2);
      await verifyNow(SECOND); at(3 * DAY); await verifyNow(SECOND);
      expect(mail.sent).toHaveLength(2); // At most once a week.
      expect(await act(SECOND, { action: 'begin', domain: SHOP })).toMatchObject({ ok: false, error: 'website_taken' });
    });

    it('covers www and the names under it, and nothing beside it', async () => {
      await own(FIRST);
      for (const name of ['www.shop.com', 'pay.shop.com', 'a.b.shop.com']) {
        await publish(SECOND, 'file', name);
        expect(await verifyNow(SECOND, name)).toBe('website_taken');
      }
      await publish(FIRST, 'file', 'pay.shop.com');
      expect(await verifyNow(FIRST, 'pay.shop.com')).not.toBe('website_taken');
      await setUp(SECOND, 'myshop.com'); await publish(SECOND, 'file', 'myshop.com');
      expect(await verifyNow(SECOND, 'myshop.com')).toBe('proven');
    });

    it('shops on a shared host are websites of their own', async () => {
      await own(FIRST, 'first.myshopify.com');
      await own(SECOND, 'second.myshopify.com');
      expect([await owner('first.myshopify.com'), await owner('second.myshopify.com')]).toEqual([FIRST, SECOND]);
    });

    it('stays locked when the code is gone, wrong, or the website is down', async () => {
      await own(FIRST);
      for (const file of [404, 503, JSON.stringify({ almstins: { version: 1, challenge: 'x', addresses: [] } })]) {
        net.files[wellKnown(SHOP)] = file;
        await routes.monitor.GET({ request: new Request('https://app.test/x', { headers: { 'x-cron-secret': 'test-secret' } }) });
        await publish(SECOND);
        expect(await verifyNow(SECOND)).toBe('website_taken');
      }
      expect(await owner()).toBe(FIRST);
    });

    it('an approved platform follows the same rule, both ways', async () => {
      await run(`INSERT INTO verified_entities (id, tenant_id, domain, challenge_token, proof_status) VALUES ('e1', ?, ?, 'plat-code', 'unproven')`, [PLATFORM, SHOP]);
      const entities = await import('../src/lib/verifyEntities');
      net.files[wellKnown(SHOP)] = JSON.stringify({ almstins: { version: 1, challenge: 'plat-code', addresses: [] } });
      expect(await entities.proveEntity(PLATFORM, 'e1')).toMatchObject({ ok: false, code: 'website_setup' });
      await own(FIRST);
      net.files[wellKnown(SHOP)] = JSON.stringify({ almstins: { version: 1, challenge: 'plat-code', addresses: [] } });
      expect(await entities.proveEntity(PLATFORM, 'e1')).toMatchObject({ ok: false, code: 'website_taken' });
    });
  });

  describe('a website proven before control wallets were asked for', () => {
    const before = async (tenant: string, provenAt = '2026-12-01 00:00:00') => {
      await publish(tenant);
      await run(`UPDATE verify_domain_proofs SET status = 'proven', proven_at = ? WHERE tenant_id = ?`, [provenAt, tenant]);
    };
    it('stays with the account that proved it while its code is there, and lands on its dashboard', async () => {
      await before(FIRST);
      expect(await tick()).toMatchObject({ setups_started: 1 });
      expect(await tick()).toMatchObject({ setups_started: 0 });
      expect((await view(FIRST)).setups).toMatchObject([{ website: SHOP, shown: true, taken: false }]);
      await setUp(SECOND); await publish(SECOND);
      expect(await verifyNow(SECOND)).toBe('website_taken');
      await setUp(FIRST); await publish(FIRST);
      expect(await verifyNow(FIRST)).toBe('proven');
      expect(await owner()).toBe(FIRST);
    });
    it('of two from before, the earlier one has it', async () => {
      await before(FIRST); await before(SECOND, '2026-12-05 00:00:00');
      await setUp(SECOND); await setUp(FIRST);
      await publish(SECOND); expect(await verifyNow(SECOND)).toBe('website_taken');
      await publish(FIRST); expect(await verifyNow(FIRST)).toBe('proven');
    });
    it('is free once its code has been gone for 6 hours', async () => {
      await before(FIRST);
      await reg.markDomainProofRechecked(FIRST, SHOP, false); // The first check under the new rule: it counts from here.
      await setUp(SECOND); await publish(SECOND);
      at(5 * HOUR); expect(await verifyNow(SECOND)).toBe('website_taken');
      at(7 * HOUR); expect(await verifyNow(SECOND)).toBe('proven');
    });
  });

  // ── 3. Moving it ────────────────────────────────────────────────────────────
  describe('who can move a website', () => {
    /** What was shown, and whether the 14 days start. */
    it.each([
      ['wallet and main email', ['wallet', 'main'], true],
      ['wallet and second email', ['wallet', 'second'], true],
      ['wallet and website', ['wallet', 'site'], true],
      ['website, then wallet', ['site', 'wallet'], true],
      ['email and website', ['main', 'site'], false],
      ['website only', ['site'], false],
      ['wallet only', ['wallet'], false],
      ['email only', ['main'], false],
      ['a wallet that is not the control wallet, and website', ['strange', 'site'], false],
      ['nothing', [], false],
    ] as [string, string[], boolean][])('%s', async (_what, shown, moves) => {
      const id = await readyToMove();
      for (const what of shown) {
        if (what === 'wallet') expect(await pass(SECOND, { changeId: id, purpose: 'current' }, CONTROL[FIRST])).toBe('proven');
        if (what === 'strange') expect(await pass(SECOND, { changeId: id, purpose: 'current' }, STRANGE)).toBe('not_control_wallet');
        if (what === 'site') { await publish(SECOND); expect(await act(SECOND, { action: 'confirmSite', changeId: id })).toMatchObject({ ok: true }); }
        if (what === 'main' || what === 'second') {
          const sent = await act(SECOND, { action: 'confirmEmail', changeId: id });
          if (!shown.includes('wallet')) { expect(sent).toMatchObject({ ok: false, error: 'wallets_first' }); expect(mail.sent).toEqual([]); continue; }
          const link = linkIn(what === 'main' ? main(FIRST) : second(FIRST));
          expect(await open(link)).toBe('confirm');
          expect(await change(id)).toMatchObject({ state: 'open', confirmed_by: null }); // Opening it does nothing.
          expect(await open(link, 'press')).toBe('confirmed');
        }
      }
      expect((await change(id)).state).toBe(moves ? 'waiting' : 'open');
      at(8 * DAY); await tick(); at(15 * DAY); await tick();
      expect(await owner()).toBe(moves ? SECOND : FIRST);
      if (!moves) expect((await change(id)).state).toBe('canceled');
    });

    it('with two control wallets, both are needed', async () => {
      const id = await readyToMove([CONTROL[FIRST], SPARE]);
      await publish(SECOND);
      await act(SECOND, { action: 'confirmSite', changeId: id });
      expect(await pass(SECOND, { changeId: id, purpose: 'current', slot: 1 }, SPARE)).toBe('proven');
      expect((await change(id)).state).toBe('open');
      expect(await pass(SECOND, { changeId: id, purpose: 'current', slot: 2 }, CONTROL[FIRST])).toBe('proven');
      expect((await change(id)).state).toBe('waiting');
    });

    it('the asking account needs its own control wallet and second address first, in whatever order they come', async () => {
      await own(FIRST);
      const id = await ask(SECOND, 'move');
      await publish(SECOND);
      await act(SECOND, { action: 'confirmSite', changeId: id });
      await pass(SECOND, { changeId: id, purpose: 'current' }, CONTROL[FIRST]);
      expect((await change(id)).state).toBe('open');
      await settleOwnSide();
      expect((await change(id)).state).toBe('waiting');
    });

    it("another account can't use somebody's request, test or link", async () => {
      const id = await readyToMove();
      for (const body of [{ action: 'confirmSite', changeId: id }, { action: 'confirmEmail', changeId: id }, { action: 'drop', changeId: id },
        { action: 'wallet', changeId: id, purpose: 'current', rail: 'ethereum', address: CONTROL[FIRST] }, { action: 'email', changeId: id, email: second(THIRD) }]) {
        expect(await act(THIRD, body)).toMatchObject({ ok: false, error: 'not_found' });
      }
      const { testId } = await act(SECOND, { action: 'wallet', changeId: id, purpose: 'current', rail: 'ethereum', address: CONTROL[FIRST] });
      for (const action of ['testRead', 'testAmount', 'testCheck']) expect(await act(THIRD, { action, testId })).toMatchObject({ ok: false });
      expect(await act(THIRD, { action: 'change', website: SHOP, kind: 'release' })).toMatchObject({ ok: false, error: 'not_found' });
      expect(await act(FIRST, { action: 'change', website: SHOP, kind: 'move' })).toMatchObject({ ok: false, error: 'own_website' });
      for (const t of ['', 'x', 'A'.repeat(43)]) expect(await open(`https://app.test/verify/website?t=${t}`, 'press')).toBe('over');
    });

    it('one send passes one test', async () => {
      const id = await readyToMove();
      const place = { action: 'wallet', changeId: id, purpose: 'current', rail: 'ethereum', address: CONTROL[FIRST] };
      const { testId } = await act(SECOND, place);
      // The send FIRST made for its own setup is still on the chain.
      await act(SECOND, { action: 'testAmount', testId });
      expect((await act(SECOND, { action: 'testCheck', testId })).outcome).toBe('not_yet');
    });
  });

  describe('the 14 days', () => {
    it('both addresses are told at the start, after a week, and when it is done', async () => {
      await started();
      const told = (email: string) => subjectsTo(email).filter((s) => !s.startsWith('May '));
      const planned = `${SHOP} moves to another Almstins account on January 3, 2027`;
      for (const email of [main(FIRST), second(FIRST)]) expect(told(email)).toEqual([planned]);
      at(6.9 * DAY); await tick();
      for (const email of [main(FIRST), second(FIRST)]) expect(told(email)).toHaveLength(1);
      at(7.1 * DAY); await tick(); await tick();
      for (const email of [main(FIRST), second(FIRST)]) expect(told(email)).toEqual([planned, `Reminder: ${planned}`]);
      at(13.9 * DAY); await tick();
      expect(await owner()).toBe(FIRST);
      expect(await wallet(FIRST)).toMatchObject({ proof_status: 'proven', proof_domain: SHOP });
      await publish(SECOND);
      at(14.1 * DAY); expect(await tick()).toMatchObject({ finished: 1, errors: 0 });
      expect(await owner()).toBe(SECOND);
      for (const email of [main(FIRST), second(FIRST)]) expect(told(email).at(-1)).toBe(`${SHOP} moved to another Almstins account`);
      expect(subjectsTo(main(SECOND))).toEqual([`${SHOP} is now on your Almstins account`]);
      // The old account's listing goes, the new one's shows because its code is there.
      expect(await wallet(FIRST)).toMatchObject({ proof_status: 'lapsed' });
      expect(await wallet(SECOND)).toMatchObject({ proof_status: 'proven', proof_domain: SHOP });
      const row = await lock();
      expect([row.wallet_1_address, row.second_email]).toEqual([CONTROL[SECOND], second(SECOND)]);
      await publish(FIRST); expect(await verifyNow(FIRST)).toBe('website_taken');
    });

    it('without its code on the website, the new account has the website and shows no name', async () => {
      await started();
      at(14.1 * DAY); await tick();
      expect(await owner()).toBe(SECOND);
      expect(await wallet(SECOND)).toMatchObject({ proof_status: 'unproven' });
    });

    it('a wallet the old owner proved with the satoshi test goes from Verified to Claimed', async () => {
      await started();
      await run(`UPDATE verify_destinations SET proof_method = 'micro_deposit', last_tested_at = '2026-12-02 00:00:00' WHERE id = ?`, [`d-${FIRST}`]);
      at(14.1 * DAY); await tick();
      expect(await wallet(FIRST)).toMatchObject({ proof_status: 'proven', proof_method: 'micro_deposit', proof_domain: null });
    });

    it('the owner stops it by showing the control wallet again, and nothing else stops it', async () => {
      const id = await started();
      const mine = (await view(FIRST)).websites[0];
      expect(mine.incoming).toMatchObject({ id, needed: 1, shown: 0 });
      expect(await act(FIRST, { action: 'drop', changeId: id })).toMatchObject({ ok: false });
      expect(await pass(FIRST, { changeId: id, purpose: 'cancel' }, STRANGE)).toBe('not_control_wallet');
      expect((await change(id)).state).toBe('waiting');
      mail.sent = [];
      expect(await pass(FIRST, { changeId: id, purpose: 'cancel' }, CONTROL[FIRST])).toBe('proven');
      expect((await change(id)).state).toBe('canceled');
      for (const email of [main(FIRST), second(FIRST)]) expect(subjectsTo(email)).toEqual([`The move of ${SHOP} was stopped`]);
      expect(subjectsTo(main(SECOND))).toEqual([`Your request for ${SHOP} was stopped`]);
      at(15 * DAY); await tick();
      expect(await owner()).toBe(FIRST);
    });

    it('the account that asked can take it back', async () => {
      const id = await started();
      expect(await act(SECOND, { action: 'drop', changeId: id })).toMatchObject({ ok: true });
      at(15 * DAY); await tick();
      expect(await owner()).toBe(FIRST);
    });

    it("don't start before a warning has gone out", async () => {
      const id = await readyToMove();
      await pass(SECOND, { changeId: id, purpose: 'current' }, CONTROL[FIRST]);
      await publish(SECOND);
      mail.down = true;
      await act(SECOND, { action: 'confirmSite', changeId: id });
      expect(await change(id)).toMatchObject({ state: 'waiting', ends_at: null });
      at(20 * DAY); await tick();
      expect(await owner()).toBe(FIRST);
      mail.down = false;
      at(21 * DAY); await tick();
      expect((await change(id)).ends_at).toBe('2027-01-24 12:00:00');
      at(34 * DAY); await tick(); expect(await owner()).toBe(FIRST);
      at(35.1 * DAY); await tick(); expect(await owner()).toBe(SECOND);
    });

    it('a second request waits its turn, and starts when the first one is over', async () => {
      const id = await started();
      const other = await ask(THIRD, 'move');
      await pass(THIRD, { website: SHOP, slot: 1 }, CONTROL[THIRD]);
      await act(THIRD, { action: 'email', website: SHOP, email: second(THIRD) });
      await open(linkIn(second(THIRD)), 'yes');
      await publish(THIRD); await act(THIRD, { action: 'confirmSite', changeId: other });
      expect(await pass(THIRD, { changeId: other, purpose: 'current' }, CONTROL[FIRST])).toBe('proven');
      expect((await change(other)).state).toBe('open');
      await act(SECOND, { action: 'drop', changeId: id });
      expect(await tick()).toMatchObject({ started: 1 });
      expect((await change(other)).state).toBe('waiting');
    });

    it('the owner can let the website go the same way, and then it is free', async () => {
      await own(FIRST);
      const id = await ask(FIRST, 'release');
      await act(FIRST, { action: 'confirmSite', changeId: id });
      expect((await change(id)).state).toBe('open');
      await pass(FIRST, { changeId: id, purpose: 'current' }, CONTROL[FIRST]);
      at(14.1 * DAY); await tick();
      expect(await owner()).toBeUndefined();
      await own(SECOND);
      expect(await owner()).toBe(SECOND);
    });
  });

  // ── 4. Changing what controls it ────────────────────────────────────────────
  describe('changing what controls a website', () => {
    it('a second control wallet can be added later: both wallets shown, 14 days, then both are needed', async () => {
      await own(FIRST);
      const id = await ask(FIRST, 'wallet', { slot: 2 });
      expect(await pass(FIRST, { changeId: id, purpose: 'new' }, CONTROL[FIRST])).toBe('same_wallet');
      expect(await pass(FIRST, { changeId: id, purpose: 'new' }, SPARE)).toBe('proven');
      expect((await change(id)).state).toBe('open');
      expect(await pass(FIRST, { changeId: id, purpose: 'current' }, CONTROL[FIRST])).toBe('proven');
      expect((await change(id)).state).toBe('waiting');
      expect((await lock()).wallet_2_print).toBeNull();
      at(14.1 * DAY); await tick();
      expect((await view(FIRST)).websites[0].wallets).toHaveLength(2);
      const next = await ask(FIRST, 'release');
      await act(FIRST, { action: 'confirmSite', changeId: next });
      await pass(FIRST, { changeId: next, purpose: 'current', slot: 1 }, CONTROL[FIRST]);
      expect((await change(next)).state).toBe('open');
      await pass(FIRST, { changeId: next, purpose: 'current', slot: 2 }, SPARE);
      expect((await change(next)).state).toBe('waiting');
    });

    it('the second address changes with the control wallet, the new address saying yes, and 14 days', async () => {
      await own(FIRST);
      const id = await ask(FIRST, 'email');
      await act(FIRST, { action: 'email', changeId: id, email: 'new@elsewhere.example.net' });
      expect(await open(linkIn('new@elsewhere.example.net'), 'yes')).toBe('accepted');
      expect((await change(id)).state).toBe('open');
      await pass(FIRST, { changeId: id, purpose: 'current' }, CONTROL[FIRST]);
      expect((await change(id)).state).toBe('waiting');
      expect(subjectsTo(second(FIRST))).toHaveLength(1); // The old address is warned.
      expect((await lock()).second_email).toBe(second(FIRST));
      at(14.1 * DAY); await tick();
      expect((await lock()).second_email).toBe('new@elsewhere.example.net');
    });

    it('a signed-in stranger without the control wallet changes nothing', async () => {
      await own(FIRST);
      const id = await ask(FIRST, 'wallet', { slot: 1 });
      await pass(FIRST, { changeId: id, purpose: 'new' }, STRANGE);
      expect(await pass(FIRST, { changeId: id, purpose: 'current' }, STRANGE)).toBe('not_control_wallet');
      at(15 * DAY); await tick();
      expect((await lock()).wallet_1_address).toBe(CONTROL[FIRST]);
    });

    it('the second address can stop the emails at any time, and the owner is asked for another', async () => {
      await setUp(FIRST); await publish(FIRST); await verifyNow(FIRST);
      await publish(SECOND); await verifyNow(SECOND);
      const stop = linkIn(second(FIRST), 's');
      mail.sent = [];
      expect(await open(stop)).toBe('stop');
      expect((await lock()).second_email).toBe(second(FIRST));
      expect(await open(stop, 'press')).toBe('stopped');
      expect((await lock()).second_email).toBeNull();
      expect(mail.sent.map((m) => [m.to, m.subject])).toEqual([[main(FIRST), `Name a new second email address for ${SHOP}`]]);
    });

    it('invitations are limited per account and per address', async () => {
      await act(FIRST, { action: 'begin', domain: SHOP });
      const invite = async (t: string, email: string) => (await act(t, { action: 'email', website: SHOP, email })).error ?? 'ok';
      const out: string[] = [];
      for (let i = 0; i < 4; i++) out.push(await invite(FIRST, 'one@post.example.net'));
      for (let i = 0; i < 3; i++) out.push(await invite(FIRST, `n${i}@post.example.net`));
      expect(out).toEqual(['ok', 'ok', 'ok', 'rate_limited', 'ok', 'ok', 'rate_limited']);
      await act(SECOND, { action: 'begin', domain: SHOP });
      expect(await invite(SECOND, 'one@post.example.net')).toBe('rate_limited');
    });
  });

  // ── 5. A deleted account ────────────────────────────────────────────────────
  describe('after the account is deleted', () => {
    const remove = async (t: string) => (await import('../src/lib/verifyAccountDelete')).deleteVerifyAccountData(t);

    it("the website stays locked, with only its name and the wallet's fingerprint kept", async () => {
      await own(FIRST);
      await remove(FIRST);
      const row = await lock();
      expect(row).toMatchObject({ website: SHOP, tenant_id: null, wallet_1_address: null, wallet_1_rail: null, second_email: null, second_email_stop: null });
      expect(row.wallet_1_print).toMatch(/^[0-9a-f]{64}$/);
      for (const t of ['verify_websites', 'verify_website_setups', 'verify_website_changes', 'verify_control_tests', 'verify_website_notices']) {
        const kept = JSON.stringify(await run(`SELECT * FROM ${t}`));
        for (const secret of [FIRST, CONTROL[FIRST], second(FIRST), main(FIRST)]) expect(kept).not.toContain(secret);
      }
      await publish(SECOND);
      expect(await verifyNow(SECOND)).toBe('website_taken');
      expect(mail.sent).toEqual([]);
    });

    it('its control wallet releases it: wallet and website, then 14 days', async () => {
      await own(FIRST); await remove(FIRST);
      const id = await ask(SECOND, 'move');
      await settleOwnSide();
      await publish(SECOND); await act(SECOND, { action: 'confirmSite', changeId: id });
      expect(await act(SECOND, { action: 'confirmEmail', changeId: id })).toMatchObject({ ok: false, error: 'no_email' });
      expect((await change(id)).state).toBe('open');
      await pass(SECOND, { changeId: id, purpose: 'current' }, CONTROL[FIRST]);
      expect(await change(id)).toMatchObject({ state: 'waiting', ends_at: '2027-01-03 12:00:00' });
      at(14.1 * DAY); await tick();
      expect(await owner()).toBe(SECOND);
    });

    it('deleted during a move: the 14 days still run out', async () => {
      await started();
      await remove(FIRST);
      at(14.1 * DAY); await tick();
      expect(await owner()).toBe(SECOND);
    });

    it('the delete screens know which websites are left', async () => {
      await own(FIRST);
      const { websitesToRelease } = await import('../src/lib/websiteGuard/server/views');
      expect(await websitesToRelease(FIRST)).toEqual([SHOP]);
      expect(await websitesToRelease(SECOND)).toEqual([]);
    });
  });

  // ── 6. Six hours ────────────────────────────────────────────────────────────
  describe('the hourly check', () => {
    const check = () => routes.monitor.GET({ request: new Request('https://app.test/x', { headers: { 'x-cron-secret': 'test-secret' } }) });
    const status = async () => {
      const { lookupVerifiedAddress } = await import('../src/lib/verifyEntities');
      return (await lookupVerifiedAddress(WALLET[FIRST]))?.domain ?? null;
    };

    it('a website that is down keeps its listing for 6 hours, and gets it back by itself', async () => {
      await own(FIRST);
      const file = net.files[wellKnown(SHOP)];
      net.files[wellKnown(SHOP)] = 503;
      at(5 * HOUR); await check();
      expect(await status()).toBe(SHOP);
      at(6.1 * HOUR); await check();
      expect(await status()).toBeNull();
      for (const email of [main(FIRST), second(FIRST)]) expect(subjectsTo(email)).toEqual([`We can’t find the Almstins code on ${SHOP}`]);
      at(8 * HOUR); await check();
      expect(mail.sent).toHaveLength(2); // Told once.
      net.files[wellKnown(SHOP)] = file;
      at(9 * HOUR); await check();
      expect(await status()).toBe(SHOP);
      expect(await owner()).toBe(FIRST);
    });

    it.each([SHOP, null])('the business name shows only while the website does (saved with website: %s)', async (saved) => {
      const name = async () => {
        const { lookupVerifiedAddress } = await import('../src/lib/verifyEntities');
        const hit = await lookupVerifiedAddress(WALLET[FIRST]);
        expect(hit).not.toBeNull();
        return hit!.label;
      };
      await own(FIRST);
      await run('DELETE FROM verify_claimed_names');
      await run(`INSERT INTO verify_claimed_names (name_key, tenant_id, display_name, domain) VALUES ('shop', ?, 'Shop', ?)`, [FIRST, saved]);
      // The satoshi test keeps the wallet in the answer once the listing is gone.
      await run(`UPDATE verify_destinations SET proof_method = 'micro_deposit', last_tested_at = '2026-12-02 00:00:00' WHERE id = ?`, [`d-${FIRST}`]);
      expect(await name()).toBe('Shop');
      net.files[wellKnown(SHOP)] = 503;
      at(6.1 * HOUR); await check();
      expect(await name()).toBeNull();
    });
  });

  // ── 7. Lists ────────────────────────────────────────────────────────────────
  describe('lists', () => {
    const many = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `0x${(0xabc0000 + from + i).toString(16).padStart(40, '0')}`);

    it('a new address on the encrypted list is added only after the owner says yes', async () => {
      await own(FIRST);
      net.files = {};
      await publish(FIRST, 'list', SHOP, [WALLET[FIRST], STRANGE]);
      const checkList = (accept?: string[]) => as(FIRST, () => call(routes.roster.POST, { domain: SHOP, accept }));
      const has = async () => (await run('SELECT 1 FROM verify_destinations WHERE tenant_id = ? AND lower(value) = ?', [FIRST, STRANGE])).length;
      expect((await checkList()).body).toMatchObject({ outcome: 'proven', newAddresses: [{ address: STRANGE }] });
      expect(await verifyNow(FIRST)).toBe('proven');
      expect(await has()).toBe(0);
      expect((await checkList([SPARE])).body.newAddresses).toHaveLength(1); // Not on the list: not added.
      expect((await checkList([STRANGE])).body).toMatchObject({ newAddresses: [], notAdded: [] });
      expect(await has()).toBe(1);
    });

    it('a platform list of any length is read in pages; when a page fails, the last good list stays', async () => {
      await own(PLATFORM, 'bigexchange.com');
      const entities = await import('../src/lib/verifyEntities');
      const { encryptSecret } = await import('../src/lib/verifyCrypto');
      const api = 'https://bigexchange.com/wallets';
      await run(`INSERT INTO verified_entities (id, tenant_id, domain, challenge_token, proof_status, proven_at, api_endpoint, api_key_encrypted) VALUES ('e2', ?, 'bigexchange.com', 'c', 'proven', '2026-12-20 12:00:00', ?, ?)`,
        [PLATFORM, api, encryptSecret('key')]);
      const list = many(2500);
      const pages = (xs: string[]) => {
        for (let p = 0; p * 1000 < xs.length; p++) {
          const more = (p + 1) * 1000 < xs.length;
          net.files[p ? `${api}?page=${p}` : api] = JSON.stringify({
            addresses: xs.slice(p * 1000, (p + 1) * 1000).map((address) => ({ address, chain: 'ethereum' })), ...(more ? { next: `?page=${p + 1}` } : {}),
          });
        }
      };
      const stored = async () => Number((await run(`SELECT COUNT(*) AS n FROM verified_address_mirror WHERE entity_id = 'e2'`))[0].n);
      pages(list);
      expect((await entities.monitorEntity(PLATFORM, 'e2')).pull).toMatchObject({ ok: true });
      expect(await stored()).toBe(2500);
      net.files[`${api}?page=2`] = 503;
      pages(many(1500, 5000).slice(0, 1000)); // A new first page…
      net.files[api] = JSON.stringify({ addresses: many(1000, 5000), next: '?page=2' }); // …whose second one fails.
      expect((await entities.monitorEntity(PLATFORM, 'e2')).pull).toMatchObject({ ok: false, code: 'unreachable' });
      expect(await stored()).toBe(2500);
      const { lookupVerifiedAddress } = entities;
      expect((await lookupVerifiedAddress(list[2400]))?.domain).toBe('bigexchange.com');
      at(6.1 * HOUR);
      expect(await lookupVerifiedAddress(list[2400])).toBeNull();
    }, 60_000);
  });

  // ── 8. What nobody is told ──────────────────────────────────────────────────
  it('neither account is ever told who the other one is', async () => {
    const names = (t: string) => [t, main(t), second(t), CONTROL[t], WALLET[t], `Shop of ${t}`];
    const seen: Record<string, string[]> = { [FIRST]: [], [SECOND]: [] };
    const look = async () => { for (const t of [FIRST, SECOND]) seen[t].push(JSON.stringify(await view(t))); };
    const id = await started();
    await look();
    at(7.1 * DAY); await tick(); at(14.1 * DAY); await tick();
    await look();
    for (const m of mail.sent) (m.to.includes(FIRST) ? seen[FIRST] : seen[SECOND]).push(`${m.subject} ${m.text} ${m.html}`);
    for (const t of [FIRST, SECOND]) seen[t].push(JSON.stringify(await run('SELECT * FROM account_messages WHERE tenant_id = ?', [t])));
    for (const text of seen[FIRST]) for (const s of names(SECOND)) expect(text).not.toContain(s);
    // SECOND typed the control wallet itself to show it: its own test is the one place it can appear.
    for (const text of seen[SECOND]) for (const s of names(FIRST).filter((x) => x !== CONTROL[FIRST])) expect(text).not.toContain(s);
    expect((await change(id)).state).toBe('done');
  });

  it('no working link is stored or kept in Messages', async () => {
    await started();
    const tokens = mail.sent.flatMap((m) => [...m.text.matchAll(/[?&]t=([\w-]{43})/g)].map((x) => x[1]));
    expect(tokens.length).toBeGreaterThan(1);
    const kept = JSON.stringify([await run('SELECT * FROM account_messages'), await run('SELECT * FROM verify_website_changes'), await run('SELECT * FROM verify_website_notices')]);
    for (const token of tokens) expect(kept).not.toContain(token);
  });

  it('the demo reads nothing and changes nothing', async () => {
    who.isDemo = true;
    expect((await as(FIRST, () => call(routes.guard.POST, { action: 'begin', domain: SHOP }))).status).toBe(403);
    expect(await view(FIRST)).toEqual({ mainEmail: null, websites: [], setups: [] });
    expect((await call(routes.guard.GET)).status).toBe(401);
    expect(await store.setupsOf(FIRST)).toEqual([]);
  });
});
