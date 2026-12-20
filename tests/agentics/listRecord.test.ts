import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';
import { addr, upper, expectOk, fakeDeps, walletResult, type FakeDeps } from '../helpers/agentVault';
import { cleanReason, confirmationOf, CONFIRMATIONS, MAX_REASON_LENGTH } from '../../src/lib/agentVault/listRules';

/**
 * The record of changes to an agent's approved list (listRules.ts, listStore.ts), over the Vault's real
 * SQL in the in-memory database. What matters: every path that changes the list writes its line in the
 * same transaction, a change that fails writes none, a change of address is one line with how it was
 * confirmed and why, and an account reads only its own. tests/pgAgentListChanges.test.ts proves the
 * transaction itself on a real Postgres. Every address, label, email and reason is invented.
 */
const holder = vi.hoisted(() => ({ db: null as any, intercept: null as null | ((sql: string) => void) }));
vi.mock('@/lib/db', () => {
  const sqlOf = (s: any) => (typeof s === 'string' ? s : s.sql).replace(/\s+/g, ' ').trim();
  return {
    db: {
      execute: async (s: any) => { holder.intercept?.(sqlOf(s)); return holder.db.execute(s); },
      batch: async (s: any, m?: any) => { for (const st of s) holder.intercept?.(sqlOf(st)); return holder.db.batch(s, m); },
    },
  };
});
vi.mock('@/lib/agentKeys', () => ({ listAgentKeys: async () => [] }));

const A = 'tenant-a';
const B = 'tenant-b';
const PAT = { userId: 'user-1', email: 'pat@ops.example' };
const SAM = { userId: 'user-2', email: 'sam@ops.example' };
const CALL = { confirmedBy: 'call', reason: 'Supplier moved to a new wallet' };

let fake: ReceivablesDbFake;
let store: typeof import('../../src/lib/agentVault/store');
let vault: typeof import('../../src/lib/agentVault/vault');
let deps: FakeDeps;

beforeEach(async () => {
  vi.stubGlobal('fetch', () => { throw new Error('the network is off in this test'); });
  vi.resetModules();
  fake = createReceivablesDbFake();
  holder.db = fake;
  holder.intercept = null;
  deps = fakeDeps();
  store = await import('../../src/lib/agentVault/store');
  vault = await import('../../src/lib/agentVault/vault');
});

const newTin = async (tenant = A, label = 'Treasury agent') => expectOk(await vault.createTin(tenant, { label })).tin;
const add = async (tinId: string, text: string, extra: Record<string, unknown> = {}, tenant = A) =>
  expectOk(await vault.addDestinations(tenant, { tinId, text, ...extra }, deps, PAT)).destinations;
const change = (id: string, address: unknown, extra: Record<string, unknown> = CALL, tenant = A) =>
  vault.changeDestination(tenant, { id, address, ...extra }, deps, SAM);
const table = (name: string) => { try { return fake.rows(name); } catch { return []; } };
const lines = () => table('agent_list_changes');
const live = (tinId: string, tenant = A) => store.listDestinations(tenant, tinId);
const sanctioned = (a: string) => { deps.wallets[a] = walletResult({ flags: { sanctioned: true } }); };
const ledger = async (tinId: string, opts: Record<string, unknown> = {}, tenant = A) => expectOk(await vault.listTinEvents(tenant, tinId, opts));

describe('the rules', () => {
  it('keeps a reason as one trimmed line, and nothing as nothing', () => {
    expect(cleanReason('  Supplier\n moved\tto  a new wallet ')).toEqual({ ok: true, reason: 'Supplier moved to a new wallet' });
    expect(cleanReason('abc\u202edef\u200b')).toEqual({ ok: true, reason: 'abc def' });
    for (const empty of ['', '   ', '...', '\n', undefined, null, 5, {}]) expect(cleanReason(empty)).toEqual({ ok: true, reason: null });
  });

  it('refuses a reason over the cap rather than cutting it, counting characters as a person does', () => {
    expect(cleanReason('é'.repeat(MAX_REASON_LENGTH))).toEqual({ ok: true, reason: 'é'.repeat(MAX_REASON_LENGTH) });
    expect(cleanReason('a'.repeat(MAX_REASON_LENGTH + 1))).toEqual({ ok: false, error: 'too_long' });
  });

  it('takes only the offered ways of confirming, "not confirmed" among them', () => {
    for (const c of CONFIRMATIONS) expect(confirmationOf(c)).toBe(c);
    for (const other of ['', 'phone', 'Call', null, undefined, 1, ['call']]) expect(confirmationOf(other)).toBeNull();
    expect(CONFIRMATIONS).toContain('not_confirmed');
  });
});

describe('every change to the list writes its line', () => {
  it('adding: one line for each address, with the sign-in and the reason, in the transaction that adds it', async () => {
    const tin = await newTin();
    const [one, two] = await add(tin.id, `${addr(1)}, Acme Supplies\n${addr(2)}`, { reason: ' New suppliers ' });
    expect(lines()).toHaveLength(2);
    expect(lines()[0]).toMatchObject({
      tenant_id: A, tin_id: tin.id, change: 'added', source: 'list', chain: 'ethereum', old_destination_id: null, old_address: null,
      new_destination_id: one.id, new_address: addr(1), label: 'Acme Supplies', actor_user_id: 'user-1', actor_email: 'pat@ops.example',
      confirmed_by: null, reason: 'New suppliers',
    });
    expect(lines()[1]).toMatchObject({ new_destination_id: two.id, new_address: addr(2), label: null });
    expect(new Set(lines().map((l) => l.id)).size).toBe(2);
    const batch = fake.batches.find((b) => b.some((s) => /^INSERT INTO agent_destinations /.test(s.sql)));
    expect(batch?.map((s) => s.sql.split(/ SET | \(/)[0])).toEqual([expect.stringMatching(/^SELECT pg_advisory_xact_lock/), 'INSERT INTO agent_destinations', 'INSERT INTO agent_list_changes']);
  });

  it('a line that was skipped or refused in a paste has no line in the record', async () => {
    const tin = await newTin();
    await add(tin.id, addr(1));
    await add(tin.id, `${addr(1)}\nnot an address`);
    expect(lines()).toHaveLength(1);
  });

  it('a reason over the cap refuses the whole paste before anything is stored or checked', async () => {
    const tin = await newTin();
    const r = await vault.addDestinations(A, { tinId: tin.id, text: addr(1), reason: 'a'.repeat(MAX_REASON_LENGTH + 1) }, deps, PAT);
    expect(r).toMatchObject({ ok: false, error: 'reason_too_long', max: MAX_REASON_LENGTH });
    expect(await live(tin.id)).toEqual([]);
    expect(lines()).toEqual([]);
    expect(deps.calls.wallet).toEqual([]);
  });

  it('removing: a line with the old address, the sign-in and the reason', async () => {
    const tin = await newTin();
    const [d] = await add(tin.id, `${addr(1)}, Acme Supplies`);
    expectOk(await vault.removeDestination(A, d.id, { reason: 'No longer a supplier' }, SAM));
    expect(lines()[1]).toMatchObject({
      change: 'removed', source: 'list', old_destination_id: d.id, old_address: addr(1), new_destination_id: null, new_address: null,
      label: 'Acme Supplies', actor_email: 'sam@ops.example', reason: 'No longer a supplier',
    });
    expect(await vault.removeDestination(A, d.id, {}, SAM)).toEqual({ ok: false, error: 'destination_not_found' });
    expect(lines()).toHaveLength(2);
  });

  it('removing an agent: a line for each live address it takes with it, none for one already gone or another agent\'s', async () => {
    const tin = await newTin();
    const other = await newTin(A, 'Another agent');
    const [gone, ...kept] = await add(tin.id, `${addr(1)}\n${addr(2)}\n${addr(3)}`);
    await add(other.id, addr(4));
    expectOk(await vault.removeDestination(A, gone.id, {}, PAT));
    const before = lines().length;
    expectOk(await vault.removeTin(A, tin.id, SAM));
    const added = lines().slice(before);
    expect(added.map((l) => [l.change, l.source, l.old_address, l.actor_email]).sort()).toEqual(
      kept.map((d) => ['removed', 'agent_removed', d.address, 'sam@ops.example']).sort(),
    );
    expect(await vault.removeTin(A, tin.id, SAM)).toEqual({ ok: false, error: 'tin_not_found' });
    expect(lines()).toHaveLength(before + 2);
  });

  it('a check that flags: one line with what it found and the sign-in that started it, once, and none for a check that passes', async () => {
    const tin = await newTin();
    sanctioned(addr(2));
    const [ok, bad] = await add(tin.id, `${addr(1)}\n${addr(2)}`);
    expect([ok.trustStatus, bad.trustStatus]).toEqual(['trusted', 'flagged']);
    const flags = () => lines().filter((l) => l.change === 'flagged');
    expect(flags()).toHaveLength(1);
    expect(flags()[0]).toMatchObject({ source: 'list', new_destination_id: bad.id, new_address: addr(2), old_address: null, actor_email: 'pat@ops.example' });
    expect(JSON.parse(String(flags()[0].checks_json))).toMatchObject({ result: 'fail', hits: ['sanctioned'] });
    // Checked again while flagged: still flagged, and nothing new happened.
    expectOk(await vault.trustDestinations(A, { tinId: tin.id, ids: [ok.id, bad.id] }, deps, SAM));
    expect(flags()).toHaveLength(1);
    // A trusted address that a later check flags is a new line, by whoever asked for that check.
    sanctioned(addr(1));
    expectOk(await vault.trustDestinations(A, { tinId: tin.id, ids: [ok.id] }, deps, SAM));
    expect(flags()).toHaveLength(2);
    expect(flags()[1]).toMatchObject({ new_address: addr(1), actor_email: 'sam@ops.example' });
  });

  it('with no sign-in to read, the change still has its line, which says nobody', async () => {
    const tin = await newTin();
    expectOk(await vault.addDestinations(A, { tinId: tin.id, text: addr(1) }, deps));
    expect(lines()[0]).toMatchObject({ actor_user_id: null, actor_email: null });
  });
});

describe('a change that fails writes no line, and a line that fails undoes the change', () => {
  const failOn = (re: RegExp) => { holder.intercept = (sql) => { if (re.test(sql)) throw new Error('database down'); }; };

  it('every path: when the line cannot be written, the list is as it was', async () => {
    const tin = await newTin();
    const [d] = await add(tin.id, addr(1));
    failOn(/^INSERT INTO agent_list_changes/);
    await expect(vault.addDestinations(A, { tinId: tin.id, text: addr(2) }, deps, PAT)).rejects.toThrow('database down');
    await expect(vault.removeDestination(A, d.id, {}, PAT)).rejects.toThrow('database down');
    await expect(change(d.id, addr(3))).rejects.toThrow('database down');
    await expect(vault.removeTin(A, tin.id, PAT)).rejects.toThrow('database down');
    holder.intercept = null;
    expect((await live(tin.id)).map((x) => x.address)).toEqual([addr(1)]);
    expect(lines()).toHaveLength(1);
  });

  it('every path: when the change cannot be written, there is no line', async () => {
    const tin = await newTin();
    const [d] = await add(tin.id, addr(1));
    failOn(/^(INSERT INTO|UPDATE) agent_destinations/);
    await expect(vault.addDestinations(A, { tinId: tin.id, text: addr(2) }, deps, PAT)).rejects.toThrow();
    await expect(vault.removeDestination(A, d.id, {}, PAT)).rejects.toThrow();
    await expect(change(d.id, addr(3))).rejects.toThrow();
    holder.intercept = null;
    expect(lines()).toHaveLength(1);
  });
});

describe('changing an address', () => {
  it('puts the new one in the old one\'s place in one step, with one line that carries everything', async () => {
    const tin = await newTin();
    const [old] = await add(tin.id, `${addr(1)}, Acme Supplies`, { chain: 'polygon' });
    const r = expectOk(await change(old.id, `  ${upper(addr(2))} `));
    expect(r.replaced).toBe(old.id);
    expect(r.destination).toMatchObject({ tinId: tin.id, chain: 'polygon', address: addr(2), label: 'Acme Supplies', trustStatus: 'trusted' });
    expect(await live(tin.id)).toEqual([r.destination]);
    expect(fake.rows('agent_destinations').find((x) => x.id === old.id)?.deleted_at).toBeTruthy();
    expect(lines()).toHaveLength(2);
    expect(lines()[1]).toMatchObject({
      change: 'changed', source: 'list', chain: 'polygon', old_destination_id: old.id, old_address: addr(1), new_destination_id: r.destination.id, new_address: addr(2),
      label: 'Acme Supplies', actor_user_id: 'user-2', actor_email: 'sam@ops.example', confirmed_by: 'call', reason: 'Supplier moved to a new wallet',
    });
    expect(JSON.parse(String(lines()[1].checks_json))).toMatchObject({ result: 'pass' });
    const batch = fake.batches.find((b) => b.some((s) => s.args.includes('changed')));
    expect(batch?.[0].sql).toMatch(/^SELECT pg_advisory_xact_lock\(/);
    expect(batch?.slice(1).map((s) => s.sql.split(/ SET | \(/)[0])).toEqual(['INSERT INTO agent_destinations', 'INSERT INTO agent_list_changes', 'UPDATE agent_destinations']);
  });

  it('asks for how it was confirmed and for a reason, before anything is checked', async () => {
    const tin = await newTin();
    const [old] = await add(tin.id, addr(1));
    const checks = deps.calls.wallet.length;
    for (const confirmedBy of [undefined, '', 'phone', null]) expect(await change(old.id, addr(2), { confirmedBy, reason: 'x' })).toEqual({ ok: false, error: 'confirmation_required' });
    for (const reason of [undefined, '', '  ', '...']) expect(await change(old.id, addr(2), { confirmedBy: 'call', reason })).toEqual({ ok: false, error: 'reason_required' });
    expect(await change(old.id, addr(2), { confirmedBy: 'call', reason: 'a'.repeat(201) })).toMatchObject({ ok: false, error: 'reason_too_long', max: 200 });
    expect(deps.calls.wallet.length).toBe(checks);
    expect(lines()).toHaveLength(1);
    // "Not confirmed" is an answer, and the record keeps it.
    expectOk(await change(old.id, addr(2), { confirmedBy: 'not_confirmed', reason: 'They asked by email' }));
    expect(lines()[1]).toMatchObject({ confirmed_by: 'not_confirmed' });
  });

  it('refuses the same address, one this agent already has, and one that is not an address', async () => {
    const tin = await newTin();
    const [one] = await add(tin.id, `${addr(1)}\n${addr(2)}`);
    const checks = deps.calls.wallet.length;
    expect(await change(one.id, upper(addr(1)))).toEqual({ ok: false, error: 'same_address' });
    expect(await change(one.id, addr(2))).toEqual({ ok: false, error: 'already_registered' });
    for (const bad of ['', 'hello', '0x12', undefined, 7]) expect(await change(one.id, bad)).toEqual({ ok: false, error: 'invalid_address' });
    expect(deps.calls.wallet.length).toBe(checks);
    expect((await live(tin.id)).map((d) => d.address).sort()).toEqual([addr(1), addr(2)]);
    expect(lines()).toHaveLength(2);
  });

  it('works on a full Free plan, where an add is refused', async () => {
    const tin = await newTin();
    for (const from of [1, 11]) await add(tin.id, Array.from({ length: from === 1 ? 10 : 5 }, (_, i) => addr(from + i)).join('\n'), { trust: false });
    expect(await vault.addDestinations(A, { tinId: tin.id, text: addr(99) }, deps, PAT)).toMatchObject({ ok: false, error: 'plan_limit' });
    const [first] = await live(tin.id);
    expectOk(await change(first.id, addr(99)));
    expect(await live(tin.id)).toHaveLength(15);
  });

  it('a flagged new address still goes on, marked flagged, and the one line says what the check found', async () => {
    const tin = await newTin();
    const [old] = await add(tin.id, addr(1));
    sanctioned(addr(2));
    const r = expectOk(await change(old.id, addr(2)));
    expect(r.destination.trustStatus).toBe('flagged');
    expect((await live(tin.id)).map((d) => [d.address, d.trustStatus])).toEqual([[addr(2), 'flagged']]);
    expect(lines().map((l) => l.change)).toEqual(['added', 'changed']);
    expect(JSON.parse(String(lines()[1].checks_json))).toMatchObject({ result: 'fail', hits: ['sanctioned'] });
  });

  it('when the checks cannot run, the change goes through and the new address is pending', async () => {
    const tin = await newTin();
    const [old] = await add(tin.id, addr(1));
    deps.wallets[addr(2)] = new Error('down');
    const r = expectOk(await change(old.id, addr(2)));
    expect(r.destination.trustStatus).toBe('pending');
    expect(JSON.parse(String(lines()[1].checks_json))).toMatchObject({ result: 'limited' });
  });

  it('spends the same check budget as an add, and over it nothing is checked or changed', async () => {
    const tin = await newTin();
    const [old] = await add(tin.id, addr(1));
    const spent: number[] = [];
    deps.budget = { spend: (_t: string, n: number) => { spent.push(n); return false; } } as any;
    const checks = deps.calls.wallet.length;
    expect(await change(old.id, addr(2))).toEqual({ ok: false, error: 'rate_limited' });
    expect(spent).toEqual([1]);
    expect(deps.calls.wallet.length).toBe(checks);
    expect((await live(tin.id)).map((d) => d.address)).toEqual([addr(1)]);
  });

  it('two changes of one address: the second finds it gone and writes nothing', async () => {
    const tin = await newTin();
    const [old] = await add(tin.id, addr(1));
    expectOk(await change(old.id, addr(2)));
    expect(await change(old.id, addr(3))).toEqual({ ok: false, error: 'destination_not_found' });
    // The same, when the other request lands between this one's checks and its write.
    const kept = expectOk({ ok: true as const, d: (await live(tin.id))[0] }).d;
    expect(await store.replaceDestination(A, { ...kept, id: old.id }, { address: addr(4), status: 'pending', readout: null, checkedAt: null, at: '2026-10-01 00:00:00' }, { by: PAT, reason: 'x', confirmedBy: 'call' })).toEqual({ kind: 'gone' });
    expect((await live(tin.id)).map((d) => d.address)).toEqual([addr(2)]);
    expect(lines()).toHaveLength(2);
  });

  it('a request that loses the race for the new address is told it is registered, and the old one stays', async () => {
    const tin = await newTin();
    const [old] = await add(tin.id, addr(1));
    holder.intercept = (sql) => { if (/^INSERT INTO agent_destinations/.test(sql)) throw Object.assign(new Error('duplicate key'), { code: '23505' }); };
    expect(await change(old.id, addr(2))).toEqual({ ok: false, error: 'already_registered' });
    holder.intercept = null;
    expect((await live(tin.id)).map((d) => d.id)).toEqual([old.id]);
    expect(lines()).toHaveLength(1);
  });

  it('another account\'s address is not found, whatever is sent with it', async () => {
    const tin = await newTin();
    const [old] = await add(tin.id, addr(1));
    expect(await change(old.id, addr(2), CALL, B)).toEqual({ ok: false, error: 'destination_not_found' });
    expect(await change('', addr(2))).toEqual({ ok: false, error: 'invalid_id' });
    expect((await live(tin.id)).map((d) => d.address)).toEqual([addr(1)]);
    expect(lines()).toHaveLength(1);
  });
});

describe('reading the record in the ledger', () => {
  const check = async (tinId: string, n: number, at: string) => {
    const events = await import('../../src/lib/agentVault/events');
    await events.insertCheckedEvent(A, { tinId, address: addr(n), chain: null, answer: 'unknown', registry: 'none', status: 'unknown', keyId: 'a1'.repeat(12), sourceIp: null, detail: {}, at });
  };
  /** A fixed time on a line, so the order is the test's and not the clock's. */
  const stamp = (i: number, at: string) => { fake.rows('agent_list_changes')[i].happened_at = at; };

  it('puts the lines among the checks in time order, with who, how and why, and no account id', async () => {
    const tin = await newTin();
    const [old] = await add(tin.id, `${addr(1)}, Acme Supplies`);
    expectOk(await change(old.id, addr(2)));
    stamp(0, '2026-10-17T08:00:00.000Z');
    stamp(1, '2026-10-17T10:00:00.000Z');
    await check(tin.id, 7, '2026-10-17T09:00:00.000Z');
    const page = await ledger(tin.id);
    expect(page.events.map((e) => [e.kind, e.at])).toEqual([['list', '2026-10-17T10:00:00.000Z'], ['checked', '2026-10-17T09:00:00.000Z'], ['list', '2026-10-17T08:00:00.000Z']]);
    expect(page.events[0]).toMatchObject({
      change: 'changed', chain: 'ethereum', oldAddress: addr(1), newAddress: addr(2), label: 'Acme Supplies', by: 'sam@ops.example', confirmedBy: 'call',
      reason: 'Supplier moved to a new wallet', checks: { result: 'pass' }, recorded: true,
    });
    expect(JSON.stringify(page)).not.toMatch(/user-1|user-2|tenant-a/);
    expect(page.next).toBeNull();
  });

  it('one cursor pages over both kinds: every line once, in order, whatever the page size', async () => {
    const tin = await newTin();
    await add(tin.id, [1, 2, 3, 4, 5].map((n) => addr(n)).join('\n'));
    // Lines and checks share some moments, so the id decides.
    [0, 1, 2, 3, 4].forEach((i) => stamp(i, `2026-10-17T08:00:0${i}.000Z`));
    for (let i = 0; i < 6; i += 1) await check(tin.id, 20 + i, `2026-10-17T08:00:0${i}.000Z`);
    const whole = (await ledger(tin.id)).events.map((e) => e.id);
    expect(whole).toHaveLength(11);
    for (const limit of [1, 2, 3, 4, 10, 11]) {
      const seen: string[] = [];
      let before: string | null = null;
      do {
        const page = await ledger(tin.id, { limit, before });
        expect(page.events.length).toBeLessThanOrEqual(limit);
        seen.push(...page.events.map((e) => e.id));
        before = page.next;
      } while (before);
      expect(seen, `limit ${limit}`).toEqual(whole);
    }
  });

  it('the switch to transfers not on the list leaves the lines out', async () => {
    const tin = await newTin();
    await add(tin.id, addr(1));
    expect((await ledger(tin.id, { filter: 'unregistered' })).events).toEqual([]);
  });

  it('an address from before the record shows its dates, marked as such, with no who, how or why', async () => {
    const tin = await newTin();
    const [kept, gone] = await add(tin.id, `${addr(1)}, Acme Supplies\n${addr(2)}`);
    expectOk(await vault.removeDestination(A, gone.id, {}, PAT));
    fake.rows('agent_list_changes').splice(0); // as if all of it came before the record
    const rows = fake.rows('agent_destinations');
    Object.assign(rows.find((r) => r.id === kept.id)!, { created_at: '2026-10-01 09:00:00' });
    Object.assign(rows.find((r) => r.id === gone.id)!, { created_at: '2026-10-02 09:00:00', deleted_at: '2026-10-03 09:00:00' });
    const page = await ledger(tin.id);
    const base = { kind: 'list', by: null, confirmedBy: null, reason: null, checks: null, recorded: false };
    expect(page.events).toMatchObject([
      { ...base, change: 'removed', oldAddress: addr(2), newAddress: null, at: '2026-10-03T09:00:00.000Z' },
      { ...base, change: 'added', newAddress: addr(2), oldAddress: null, at: '2026-10-02T09:00:00.000Z' },
      { ...base, change: 'added', newAddress: addr(1), label: 'Acme Supplies', at: '2026-10-01T09:00:00.000Z' },
    ]);
    // The same ids each time, so paging over them works.
    const first = await ledger(tin.id, { limit: 1 });
    expect((await ledger(tin.id, { limit: 5, before: first.next })).events.map((e) => e.id)).toEqual(page.events.slice(1).map((e) => e.id));
    // Changing one now records the change, and the older add still shows.
    expectOk(await change(kept.id, addr(3)));
    const after = (await ledger(tin.id)).events as any[];
    expect(after.map((e) => [e.change, e.recorded])).toEqual([['changed', true], ['removed', false], ['added', false], ['added', false]]);
  });

  it('an account reads only its own, and another agent\'s lines stay on that agent', async () => {
    const tin = await newTin();
    const second = await newTin(A, 'Another agent');
    await add(tin.id, addr(1));
    expect((await ledger(second.id)).events).toEqual([]);
    expect(await vault.listTinEvents(B, tin.id)).toEqual({ ok: false, error: 'tin_not_found' });
    const listStore = await import('../../src/lib/agentVault/listStore');
    expect(await listStore.listRecorded(B, tin.id, { limit: 10 })).toEqual([]);
    expect(await listStore.listUnrecorded(B, tin.id)).toEqual([]);
  });

  it('every statement on the record names the account', async () => {
    const tin = await newTin();
    const [d] = await add(tin.id, addr(1));
    expectOk(await change(d.id, addr(2)));
    await ledger(tin.id);
    const statements = fake.log.filter((s) => /agent_list_changes/.test(s.sql) && !/^CREATE /.test(s.sql));
    expect(statements.length).toBeGreaterThan(3);
    for (const s of statements) {
      expect(s.sql).toMatch(/\btenant_id\b/);
      expect(s.args).toContain(A);
      expect(s.sql).not.toMatch(/\bJOIN\b/);
    }
  });
});
