import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';
import { addr, expectOk, fakeDeps, fakeScreening, tronResult, upper, walletResult, type FakeDeps } from '../helpers/agentVault';
import { ALICE, BOB, CAROL } from '../tron/fixtures';
import { parseDestinationText, storedCase, VAULT_CHAINS, VAULT_LIST_CHAINS } from '../../src/lib/agentVault/addresses';
import { looksLikeListed } from '../../src/lib/agentVault/lookalike';
import { isLookalike } from '../../src/lib/addressPoisoning';
import { screenForCheck } from '../../src/lib/agentVault/checkScreening';
import { summarizeChecks, parseReadout } from '../../src/lib/agentVault/trustPolicy';

/**
 * Tron on an agent's approved list: what is taken and what is refused, the checks a Pass there needs,
 * a Pass that says fewer checks ran, a remembered Pass that asks Tether again, and an agent's own
 * wallet, which can never be on Tron. The database is the in-memory stand-in, fetch is off, and every
 * address is made from invented bytes (tests/tron/fixtures.ts).
 */
const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({ db: { execute: (s: any) => holder.db.execute(s), batch: (s: any, m?: any) => holder.db.batch(s, m) } }));
vi.mock('@/lib/verifyEntities', () => ({ lookupVerifiedAddress: async () => null, lookupVerifiedUrl: async () => null }));
const outside = vi.hoisted(() => ({ wallet: {} as Record<string, unknown>, asked: [] as string[], freeze: 'not_frozen' as string, freezeAsked: 0 }));
vi.mock('@/lib/walletChecker', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/lib/walletChecker')>()),
  checkWallet: async (address: string) => {
    outside.asked.push(address);
    const h = await import('../helpers/agentVault');
    return outside.wallet[address] ?? (address.startsWith('T') ? h.tronResult() : h.walletResult());
  },
}));
vi.mock('@/lib/tron/tetherFreeze', () => ({ readTetherFreeze: async () => { outside.freezeAsked += 1; return outside.freeze; } }));
const KEY = 'a1'.repeat(12);
vi.mock('@/lib/agentKeys', () => ({
  listAgentKeys: async (t: string) => (t === 'tenant-a' ? [{ id: 'a1'.repeat(12), status: 'active' }] : []),
  authenticateAgentKey: async (b: string) => (b === 'avk_linked' ? { id: 'a1'.repeat(12), domain: 'agent.example' } : null),
}));

const A = 'tenant-a';
const PAT = { userId: 'user-1', email: 'pat@ops.example' };
const HOW = { confirmedBy: 'call', reason: 'Supplier moved to a new wallet' };
/** ALICE with one character changed: the right shape, the wrong checksum. */
const TYPO = ALICE.slice(0, -1) + (ALICE.endsWith('a') ? 'b' : 'a');
/** The first four and last four characters of ALICE after the T, and a different middle. */
const TWIN = `${ALICE.slice(0, 5)}${BOB.slice(5, -4)}${ALICE.slice(-4)}`;

let fake: ReceivablesDbFake;
let deps: FakeDeps;
let vault: typeof import('../../src/lib/agentVault/vault');
let route: typeof import('../../src/pages/api/verify/check');

beforeEach(async () => {
  vi.stubGlobal('fetch', () => { throw new Error('the network is off in this test'); });
  vi.resetModules();
  fake = createReceivablesDbFake();
  holder.db = fake;
  Object.assign(outside, { wallet: {}, asked: [], freeze: 'not_frozen', freezeAsked: 0 });
  deps = fakeDeps();
  for (const t of [ALICE, BOB, CAROL]) deps.wallets[t] = tronResult();
  await fake.execute({ sql: `CREATE TABLE IF NOT EXISTS verify_agent_keys (id TEXT NOT NULL PRIMARY KEY, tenant_id TEXT NOT NULL, domain TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending')`, args: [] });
  fake.seed('verify_agent_keys', { id: KEY, tenant_id: A, domain: 'agent.example', status: 'active' });
  vault = await import('../../src/lib/agentVault/vault');
  route = await import('../../src/pages/api/verify/check');
});

const tin = async () => expectOk(await vault.createTin(A, { label: 'Payouts agent', agentKeyId: KEY })).tin;
const add = async (tinId: string, text: string, extra: Record<string, unknown> = {}) => expectOk(await vault.addDestinations(A, { tinId, text, ...extra }, deps, PAT));
const rows = (t: string) => { try { return fake.rows(t); } catch { return []; } };
const check = async (value: string) => {
  const url = new URL('https://almstins.com/api/verify/check');
  url.searchParams.set('value', value);
  const res = await (route.GET as any)({ request: new Request(url, { headers: { authorization: 'Bearer avk_linked' } }), url, clientAddress: '203.0.113.1' });
  return (await res.json()) as any;
};

describe('reading a paste', () => {
  it('a T address is Tron whatever chain was picked, and keeps its letters; a 0x address beside it keeps the picked one', () => {
    for (const chain of VAULT_CHAINS) {
      const r = parseDestinationText(`${ALICE}, USDT payouts\n${upper(addr(1))}\n\n  ${BOB}  `, chain);
      expect(r.rejected).toEqual([]);
      expect(r.entries.map((e) => [e.chain, e.address, e.label])).toEqual([['tron', ALICE, 'USDT payouts'], [chain, addr(1), null], ['tron', BOB, null]]);
    }
  });

  it('a line may name Tron or TRX, and the name is not its label', () => {
    for (const name of ['tron', 'TRX', 'Tron']) {
      expect(parseDestinationText(`${name}, ${ALICE}, Payroll`, 'ethereum').entries).toMatchObject([{ chain: 'tron', address: ALICE, label: 'Payroll' }]);
    }
  });

  it('a 0x address is never Tron, and a T address is never anything else', () => {
    for (const [text, chain] of [[addr(1), 'tron'], [`tron, ${addr(1)}`, 'ethereum'], [`${ALICE}, polygon`, 'tron']] as const) {
      const r = parseDestinationText(text, chain);
      expect(r.entries).toEqual([]);
      expect(r.rejected).toMatchObject([{ reason: 'wrong_chain' }]);
    }
    // A 0x line that names its own network goes through even with Tron picked.
    expect(parseDestinationText(`${addr(1)}, polygon`, 'tron').entries).toMatchObject([{ chain: 'polygon' }]);
  });

  it('a mistyped, cut, lowercase or capitalized T address is refused as one, never stored', () => {
    for (const bad of [TYPO, ALICE.slice(0, -1), `${ALICE}a`, ALICE.toLowerCase(), ALICE.toUpperCase()]) {
      const r = parseDestinationText(`${bad}, Payroll`, 'ethereum');
      expect(r.entries, bad).toEqual([]);
      expect(r.rejected, bad).toMatchObject([{ reason: 'bad_tron_address' }]);
    }
  });

  it('two addresses on a line are refused, whichever networks they are on', () => {
    expect(parseDestinationText(`${ALICE}, ${addr(1)}`, 'ethereum').rejected).toMatchObject([{ reason: 'several_addresses' }]);
    expect(parseDestinationText(`${ALICE}, ${BOB}`, 'ethereum').rejected).toMatchObject([{ reason: 'several_addresses' }]);
  });

  it('only a 0x address is lowercased for storage', () => {
    expect(storedCase(upper(addr(1)))).toBe(addr(1));
    expect(storedCase(ALICE)).toBe(ALICE);
  });
});

describe('what a Pass on Tron needs', () => {
  const read = (over: Parameters<typeof tronResult>[0] = {}, verify: any = { level: null, domain: null, claimedElsewhere: false }) =>
    summarizeChecks({ wallet: tronResult(over), verify, checkedAt: '2026-12-19T12:00:00.000Z', tron: true });

  it('sanctions, the freeze list and Verify all ran: Pass, and it says scam screening was not run', () => {
    expect(read()).toMatchObject({ result: 'pass', hits: [], limits: [], sanctions: 'clear', tetherFreeze: 'clear', screening: 'not_covered', notRun: ['scam_screening'] });
  });

  it('any one of the three that could not run leaves it Limited', () => {
    expect(read({ coverage: { sanctions: 'error' } })).toMatchObject({ result: 'limited', limits: ['sanctions'] });
    expect(read({ coverage: { tetherFreeze: 'error' } })).toMatchObject({ result: 'limited', limits: ['tetherFreeze'] });
    expect(read({}, null)).toMatchObject({ result: 'limited', limits: ['verify'] });
    expect(summarizeChecks({ wallet: null, verify: null, checkedAt: '2026-12-19T12:00:00.000Z', tron: true })).toMatchObject({ result: 'limited', limits: ['sanctions', 'tetherFreeze', 'verify'] });
  });

  it('a frozen address fails with its own reason, even when the rest could not run', () => {
    expect(read({ flags: { tetherFrozen: true } })).toMatchObject({ result: 'fail', hits: ['tetherFrozen'], tetherFreeze: 'hit' });
    expect(read({ flags: { tetherFrozen: true }, coverage: { sanctions: 'error' } })).toMatchObject({ result: 'fail', hits: ['tetherFrozen'] });
  });

  it('survives being stored and read back, and another network\'s readout has neither field', () => {
    const r = read();
    expect(parseReadout(JSON.stringify(r))).toEqual(r);
    const evm = summarizeChecks({ wallet: walletResult(), verify: { level: null, domain: null, claimedElsewhere: false }, checkedAt: '2026-12-19T12:00:00.000Z' });
    expect(evm.result).toBe('pass');
    expect(Object.keys(evm)).not.toContain('tetherFreeze');
    expect(Object.keys(evm)).not.toContain('notRun');
  });
});

describe('the list', () => {
  it('a mixed paste: Tron and Ethereum together, each with its own checks, and a bad line with its reason', async () => {
    const t = await tin();
    const r = await add(t.id, `${ALICE}, USDT payouts\n${addr(1)}, Acme\n${TYPO}`);
    expect(r.summary).toMatchObject({ added: 2, trusted: 2, rejected: 1 });
    expect(r.rejected).toMatchObject([{ line: 3, reason: 'bad_tron_address' }]);
    const [tron, eth] = [r.destinations.find((d) => d.chain === 'tron')!, r.destinations.find((d) => d.chain === 'ethereum')!];
    expect(tron).toMatchObject({ address: ALICE, trustStatus: 'trusted', trust: { result: 'pass', notRun: ['scam_screening'] } });
    expect(eth.trust).not.toHaveProperty('notRun');
    expect(rows('agent_destinations').map((d) => d.address)).toContain(ALICE);
    expect(rows('agent_list_changes').map((l) => l.new_address).sort()).toEqual([ALICE, addr(1)].sort());
  });

  it('a frozen address is added and flagged, and the record says so', async () => {
    const t = await tin();
    deps.wallets[BOB] = tronResult({ flags: { tetherFrozen: true } });
    const r = await add(t.id, BOB);
    expect(r.destinations[0]).toMatchObject({ trustStatus: 'flagged', trust: { result: 'fail', hits: ['tetherFrozen'] } });
  });

  it('takes one place on the plan, like any address, and the same one twice is already there', async () => {
    const t = await tin();
    await add(t.id, ALICE);
    expect((await add(t.id, ALICE)).skipped).toMatchObject([{ address: ALICE, reason: 'already_registered' }]);
    const { getPlanSummary } = await import('../../src/lib/agentVault/entitlements');
    expect((await getPlanSummary(A)).use).toMatchObject({ addresses: 1, wallets: 0 });
  });

  it('changes a Tron address for a Tron address, in one line with its letters kept', async () => {
    const t = await tin();
    const [d] = (await add(t.id, `${ALICE}, USDT payouts`)).destinations;
    const r = expectOk(await vault.changeDestination(A, { id: d.id, address: CAROL, ...HOW }, deps, PAT));
    expect(r.destination).toMatchObject({ chain: 'tron', address: CAROL, label: 'USDT payouts', trustStatus: 'trusted' });
    const line = rows('agent_list_changes').at(-1)!;
    expect(line).toMatchObject({ change: 'changed', chain: 'tron', old_address: ALICE, new_address: CAROL });
    const shown = expectOk(await vault.listTinEvents(A, t.id, {})).events as any[];
    expect(shown.find((e) => e.change === 'changed')).toMatchObject({ oldAddress: ALICE, newAddress: CAROL, checks: { result: 'pass', notRun: ['scam_screening'] } });
  });

  it('a Tron address cannot become a 0x address, a mistyped one, or the same one; and a 0x address cannot become a Tron one', async () => {
    const t = await tin();
    const all = (await add(t.id, `${ALICE}\n${addr(1)}`)).destinations;
    const [tron, eth] = [all.find((d) => d.chain === 'tron')!, all.find((d) => d.chain === 'ethereum')!];
    for (const address of [addr(2), TYPO, BOB.toLowerCase()]) expect(await vault.changeDestination(A, { id: tron.id, address, ...HOW }, deps, PAT)).toMatchObject({ ok: false, error: 'invalid_tron_address' });
    expect(await vault.changeDestination(A, { id: tron.id, address: ALICE, ...HOW }, deps, PAT)).toMatchObject({ ok: false, error: 'same_address' });
    expect(await vault.changeDestination(A, { id: eth.id, address: BOB, ...HOW }, deps, PAT)).toMatchObject({ ok: false, error: 'invalid_address' });
  });
});

describe('an agent\'s own wallet is never on Tron', () => {
  it('refuses a Tron wallet with its own reason, by chain or by address, and stores nothing', async () => {
    const t = await tin();
    for (const input of [{ chain: 'tron', address: ALICE }, { chain: 'TRX', address: addr(1) }, { chain: 'ethereum', address: ALICE }, { chain: 'ethereum', address: ALICE.toLowerCase() }]) {
      expect(await vault.addWallet(A, { tinId: t.id, ...input })).toEqual({ ok: false, error: 'tron_wallet_not_watched' });
    }
    expect(rows('agent_wallets')).toEqual([]);
  });

  it('the chains a wallet can be on, which are the ones the watcher reads, do not include Tron', () => {
    expect(VAULT_CHAINS).not.toContain('tron');
    expect([...VAULT_LIST_CHAINS]).toEqual([...VAULT_CHAINS, 'tron']);
  });
});

describe('a look-alike on Tron', () => {
  it('is compared as on other networks', () => {
    expect(isLookalike(TWIN, ALICE)).toBe(true);
    expect(looksLikeListed(TWIN, [{ address: ALICE, trustStatus: 'trusted' }])).toBe(true);
    expect(looksLikeListed(BOB, [{ address: ALICE, trustStatus: 'trusted' }])).toBe(false);
    expect(looksLikeListed(ALICE, [{ address: ALICE, trustStatus: 'trusted' }])).toBe(false);
  });
});

describe('a remembered Pass asks Tether again', () => {
  const NOW = new Date('2026-12-19T14:00:00.000Z');
  const later = (ms: number) => new Date(NOW.getTime() + ms);
  const setup = () => {
    const s = fakeScreening();
    s.answers[ALICE] = tronResult({ checkedAt: NOW.toISOString() });
    let state: 'frozen' | 'not_frozen' | 'unread' = 'not_frozen';
    const asked: string[] = [];
    return { s: { ...s, freeze: async (a: string) => { asked.push(a); return state; } }, fake: s, asked, set: (v: typeof state) => { state = v; } };
  };

  it('not frozen: the remembered pass, marked cached, still saying fewer checks', async () => {
    const t = setup();
    expect(await screenForCheck(A, ALICE, NOW, t.s)).toMatchObject({ result: 'pass', cached: false, notRun: ['scam_screening'] });
    expect(await screenForCheck(A, ALICE, later(60_000), t.s)).toEqual({ result: 'pass', hits: [], limits: [], checkedAt: NOW.toISOString(), cached: true, notRun: ['scam_screening'] });
    expect(t.asked).toEqual([ALICE]);
    expect(t.fake.calls.screen).toEqual([ALICE]);
  });

  it('the read failed or threw: Limited, never the remembered pass', async () => {
    const t = setup();
    await screenForCheck(A, ALICE, NOW, t.s);
    t.set('unread');
    expect(await screenForCheck(A, ALICE, later(60_000), t.s)).toEqual({ result: 'limited', hits: [], limits: ['tetherFreeze'], checkedAt: null, cached: false, notRun: ['scam_screening'] });
    const throws = { ...t.s, freeze: async () => { throw new Error('down'); } };
    expect(await screenForCheck(A, ALICE, later(90_000), throws)).toMatchObject({ result: 'limited', limits: ['tetherFreeze'] });
    const slow = { ...t.s, timeoutMs: 5, freeze: () => new Promise<never>(() => {}) };
    expect(await screenForCheck(A, ALICE, later(95_000), slow)).toMatchObject({ result: 'limited', limits: ['tetherFreeze'] });
  });

  it('frozen since: flagged at once, out of the memory, and it costs no check from the budget', async () => {
    const t = setup();
    await screenForCheck(A, ALICE, NOW, t.s);
    t.set('frozen');
    t.fake.budget = false;
    const out = await screenForCheck(A, ALICE, later(60_000), t.s);
    expect(out).toMatchObject({ result: 'fail', hits: ['tetherFrozen'], cached: false, readout: { result: 'fail', tetherFreeze: 'hit' } });
    expect(t.fake.calls.evict).toEqual([ALICE]);
  });

  it('a remembered pass on any other network asks nothing of Tether and reads as it did', async () => {
    const t = setup();
    await screenForCheck(A, addr(1), NOW, t.s);
    const out = await screenForCheck(A, addr(1), later(60_000), t.s);
    expect(out).toMatchObject({ result: 'pass', cached: true });
    expect(out).not.toHaveProperty('notRun');
    expect(t.asked).toEqual([]);
  });

  it('the list\'s own memory (Add, Check again) does the same', async () => {
    const { defaultTrustDeps, forgetAnswers } = await import('../../src/lib/agentVault/trustChecks');
    forgetAnswers();
    const first = await defaultTrustDeps.wallet(ALICE, { tenantId: A });
    expect(first.coverage.tetherFreeze).toBe('ran');
    expect(outside.asked).toEqual([ALICE]);
    outside.freeze = 'unread';
    expect((await defaultTrustDeps.wallet(ALICE, { tenantId: A })).coverage.tetherFreeze).toBe('error');
    outside.freeze = 'frozen';
    expect((await defaultTrustDeps.wallet(ALICE, { tenantId: A })).flags.tetherFrozen).toBe(true);
    expect(outside.asked).toEqual([ALICE]);
    expect(outside.freezeAsked).toBe(2);
    await defaultTrustDeps.wallet(addr(1), { tenantId: A });
    await defaultTrustDeps.wallet(addr(1), { tenantId: A });
    expect(outside.freezeAsked).toBe(2);
  });
});

describe('the agent\'s keyed check', () => {
  it('a listed Tron address: found in its own letters, and the answer says what was not run', async () => {
    const t = await tin();
    await add(t.id, ALICE);
    const body = await check(ALICE);
    expect(body.addressFormat).toBeNull();
    expect(body.vault).toMatchObject({ cleared: true, registry: 'trusted', screening: { result: 'pass', notRun: ['scam_screening'] } });
    expect(body.vault.screening).not.toHaveProperty('tetherFrozen');
    const event = rows('agent_events')[0];
    expect(event.address).toBe(ALICE);
    expect(JSON.parse(String(event.detail_json)).screening.notRun).toEqual(['scam_screening']);
  });

  it('every other network\'s answer has the fields it had, and no more', async () => {
    const t = await tin();
    await add(t.id, addr(1));
    expect(Object.keys((await check(addr(1))).vault.screening).sort()).toEqual(['cached', 'checkedAt', 'result']);
  });

  it('frozen: flagged with its own basis, on the list too, and the answer says tetherFrozen', async () => {
    const t = await tin();
    await add(t.id, ALICE);
    outside.wallet[ALICE] = tronResult({ flags: { tetherFrozen: true } });
    const body = await check(ALICE);
    expect(body.vault).toMatchObject({ cleared: false, answer: 'flagged', registry: 'trusted', screening: { result: 'fail', tetherFrozen: true, notRun: ['scam_screening'] } });
    expect(JSON.parse(String(rows('agent_events')[0].detail_json)).basis).toBe('tether_frozen');
    expect(rows('agent_destinations')[0].trust_status).toBe('flagged');
  });

  it('frozen and sanctioned: the wider reason, since a freeze is not all that was found', async () => {
    await tin();
    outside.wallet[ALICE] = tronResult({ flags: { tetherFrozen: true, sanctioned: true } });
    await check(ALICE);
    expect(JSON.parse(String(rows('agent_events')[0].detail_json)).basis).toBe('screening_flagged');
  });

  it('a mistyped T address is called a typo, and never clears', async () => {
    const t = await tin();
    await add(t.id, ALICE);
    const body = await check(TYPO);
    expect(body.addressFormat).toBe('typo');
    expect(body.warning).toMatch(/^This address has a typo/);
    expect(body.vault?.cleared ?? false).toBe(false);
  });

  it('an address that is not on a list but looks like a listed Tron one is flagged', async () => {
    const t = await tin();
    await add(t.id, ALICE);
    const body = await check(TWIN);
    expect(body.lookalike ?? body.vault?.lookalike).toBe(true);
    expect(body.vault).toMatchObject({ cleared: false, answer: 'flagged', registry: 'none' });
  });

  it('a lowercase T address never clears', async () => {
    const t = await tin();
    await add(t.id, ALICE);
    const body = await check(ALICE.toLowerCase());
    expect(body.status ?? 'refused').not.toBe('proven');
    expect(body.vault?.cleared ?? false).toBe(false);
  });
});
