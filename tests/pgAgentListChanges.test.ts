// REAL-POSTGRES TEST, opt-in (RUN_PG_AGENT_LIST_CHANGES=1 + a DATABASE_URL on localhost); it WRITES.
// The unit step of CI skips it (vitest.ci.config.ts excludes tests/pg*.test.ts); CI runs it in its own
// step against the job's throwaway Postgres (.github/workflows/ci.yml).
//
// Proves on a real Postgres what the in-memory tests cannot: that a change to an agent's approved list
// and its line in the record (src/lib/agentVault/listStore.ts) land together or not at all, that the
// statements are ones Postgres accepts, that racing changes of one address leave one new address and
// one line, and that the row-level policy file lets the web role add and read a line but never change
// one, and only for its own account.
//
//   RUN_PG_AGENT_LIST_CHANGES=1 DB_ENGINE=pg DATABASE_URL=postgres://postgres@127.0.0.1:54331/lists \
//     npx vitest run tests/pgAgentListChanges.test.ts
//
// Skips without the opt-in. With the opt-in but a DATABASE_URL that is not on this machine it throws.
// Tenants, addresses, emails and reasons are invented and unique to each run; their rows are deleted at
// the end.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { fakeDeps, tronResult, walletResult } from './helpers/agentVault';
import { ALICE, BOB } from './tron/fixtures';

const OPT_IN = process.env.RUN_PG_AGENT_LIST_CHANGES === '1';
const URL_HOST = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? '').hostname;
  } catch {
    return '';
  }
})();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
  throw new Error('RUN_PG_AGENT_LIST_CHANGES=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows.');
}

const d = OPT_IN ? describe : describe.skip;
const addr = (n: number) => `0x${'c0ffee'.padEnd(36, '0')}${n.toString(16).padStart(4, '0')}`;
const PAT = { userId: 'user-1', email: 'pat@ops.example' };
const CALL = { confirmedBy: 'call', reason: 'Supplier moved to a new wallet' };

d('the record of changes to the approved lists, on a real Postgres', () => {
  const run = randomUUID().slice(0, 8);
  const tenants: string[] = [];
  let db: typeof import('../src/lib/db').db;
  let vault: typeof import('../src/lib/agentVault/vault');
  let store: typeof import('../src/lib/agentVault/store');
  let lists: typeof import('../src/lib/agentVault/listStore');
  let client: pg.Client;

  const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
    if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r)}`);
    return r as Extract<T, { ok: true }>;
  };
  const start = async (name: string, text = `${addr(1)}, Acme Supplies`) => {
    const t = `pg-lists-${run}-${name}`;
    tenants.push(t);
    const tin = ok(await vault.createTin(t, { label: 'Agent' })).tin;
    const deps = fakeDeps();
    const destinations = ok(await vault.addDestinations(t, { tinId: tin.id, text, reason: 'New supplier' }, deps, PAT)).destinations;
    return { t, tin, deps, destinations };
  };
  const linesOf = async (t: string) =>
    (await db.execute({ sql: `SELECT * FROM agent_list_changes WHERE tenant_id = ? ORDER BY happened_at, id`, args: [t] })).rows as any[];

  beforeAll(async () => {
    ({ db } = await import('../src/lib/db'));
    vault = await import('../src/lib/agentVault/vault');
    store = await import('../src/lib/agentVault/store');
    lists = await import('../src/lib/agentVault/listStore');
    await store.ensureAgentVaultTables();
    await lists.ensureListChanges();
    client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
  });

  afterAll(async () => {
    await client.query('DROP TRIGGER IF EXISTS refuse_line ON agent_list_changes').catch(() => {});
    await client.query('DROP FUNCTION IF EXISTS refuse_line()').catch(() => {});
    for (const t of tenants) {
      for (const table of ['agent_list_changes', 'agent_destinations', 'agent_tins']) await client.query(`DELETE FROM ${table} WHERE tenant_id = $1`, [t]);
    }
    await client.end();
  });

  it('every path writes its line: add, change, a check that flags, remove, and an agent removed with its addresses', async () => {
    const { t, tin, deps, destinations } = await start('paths', `${addr(1)}, Acme Supplies\n${addr(2)}\n${addr(3)}`);
    const changed = ok(await vault.changeDestination(t, { id: destinations[0].id, address: addr(4), ...CALL }, deps, PAT));
    expect(changed.destination).toMatchObject({ address: addr(4), label: 'Acme Supplies', trustStatus: 'trusted' });
    deps.wallets[addr(2)] = walletResult({ flags: { sanctioned: true } });
    ok(await vault.trustDestinations(t, { tinId: tin.id, ids: [destinations[1].id] }, deps, PAT));
    ok(await vault.trustDestinations(t, { tinId: tin.id, ids: [destinations[1].id] }, deps, PAT));
    ok(await vault.removeDestination(t, destinations[2].id, { reason: 'Contract ended' }, PAT));
    ok(await vault.removeTin(t, tin.id, PAT));

    const lines = await linesOf(t);
    expect(lines.map((l) => `${l.change}/${l.source}`).sort()).toEqual(
      ['added/list', 'added/list', 'added/list', 'changed/list', 'flagged/list', 'removed/agent_removed', 'removed/agent_removed', 'removed/list'],
    );
    expect(lines.find((l) => l.change === 'changed')).toMatchObject({
      old_address: addr(1), new_address: addr(4), old_destination_id: destinations[0].id, new_destination_id: changed.destination.id, label: 'Acme Supplies',
      actor_email: 'pat@ops.example', confirmed_by: 'call', reason: 'Supplier moved to a new wallet',
    });
    expect(lines.every((l) => l.actor_user_id === 'user-1' && l.tin_id === tin.id)).toBe(true);
    expect(await store.listDestinations(t, tin.id)).toEqual([]);
  });

  it('a Tron address keeps its letters in the list and in its line, and is changed for another Tron address', async () => {
    const { t, tin, deps, destinations } = await start('tron', `${addr(1)}, Acme Supplies`);
    for (const a of [ALICE, BOB]) deps.wallets[a] = tronResult();
    const added = ok(await vault.addDestinations(t, { tinId: tin.id, text: `${ALICE}, USDT payouts` }, deps, PAT)).destinations[0];
    expect(added).toMatchObject({ chain: 'tron', address: ALICE, trustStatus: 'trusted', trust: { notRun: ['scam_screening'] } });
    expect(ok(await vault.addDestinations(t, { tinId: tin.id, text: ALICE }, deps, PAT)).skipped).toMatchObject([{ reason: 'already_registered' }]);
    const changed = ok(await vault.changeDestination(t, { id: added.id, address: BOB, ...CALL }, deps, PAT));
    expect(changed.destination).toMatchObject({ chain: 'tron', address: BOB, label: 'USDT payouts' });
    expect((await linesOf(t)).find((l) => l.change === 'changed')).toMatchObject({ chain: 'tron', old_address: ALICE, new_address: BOB });
    expect((await store.listDestinations(t, tin.id)).map((x) => x.address).sort()).toEqual([destinations[0].address, BOB].sort());
    expect(await vault.addWallet(t, { tinId: tin.id, chain: 'tron', address: ALICE })).toEqual({ ok: false, error: 'tron_wallet_not_watched' });
  });

  it('when the line cannot be written, the change is undone with it, on every path', async () => {
    const { t, tin, deps, destinations } = await start('undone');
    await client.query(`CREATE OR REPLACE FUNCTION refuse_line() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'no line today'; END $$ LANGUAGE plpgsql`);
    await client.query(`CREATE TRIGGER refuse_line BEFORE INSERT ON agent_list_changes FOR EACH ROW WHEN (NEW.tenant_id = '${t}') EXECUTE FUNCTION refuse_line()`);
    try {
      const id = destinations[0].id;
      await expect(vault.changeDestination(t, { id, address: addr(2), ...CALL }, deps, PAT)).rejects.toThrow('no line today');
      await expect(vault.removeDestination(t, id, {}, PAT)).rejects.toThrow('no line today');
      await expect(vault.removeTin(t, tin.id, PAT)).rejects.toThrow('no line today');
      await expect(vault.addDestinations(t, { tinId: tin.id, text: addr(5) }, deps, PAT)).rejects.toThrow('no line today');
      deps.wallets[addr(1)] = walletResult({ flags: { sanctioned: true } });
      await expect(vault.trustDestinations(t, { tinId: tin.id, ids: [id] }, deps, PAT)).rejects.toThrow('no line today');
    } finally {
      await client.query('DROP TRIGGER refuse_line ON agent_list_changes');
    }
    const live = await store.listDestinations(t, tin.id);
    expect(live.map((x) => [x.address, x.trustStatus])).toEqual([[addr(1), 'trusted']]);
    expect(await store.getTin(t, tin.id)).not.toBeNull();
    expect((await linesOf(t)).map((l) => l.change)).toEqual(['added']);
  });

  it('twenty changes of one address at once: one wins, the list holds one address, and there is one line', async () => {
    const { t, tin, deps, destinations } = await start('race');
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => vault.changeDestination(t, { id: destinations[0].id, address: addr(100 + i), ...CALL }, deps, PAT)));
    const won = results.filter((r) => r.ok);
    expect(won).toHaveLength(1);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.error === 'destination_not_found')).toBe(true);
    const live = await store.listDestinations(t, tin.id);
    expect(live.map((x) => x.id)).toEqual([(won[0] as any).destination.id]);
    expect((await linesOf(t)).map((l) => l.change).sort()).toEqual(['added', 'changed']);
  });

  it('two addresses changed to the same new one at once: one wins, the other keeps its old address', async () => {
    const { t, tin, deps, destinations } = await start('same-new', `${addr(1)}\n${addr(2)}`);
    const results = await Promise.all(destinations.map((x) => vault.changeDestination(t, { id: x.id, address: addr(9), ...CALL }, deps, PAT)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, error: 'already_registered' });
    const live = (await store.listDestinations(t, tin.id)).map((x) => x.address);
    expect(live).toHaveLength(2);
    expect(live).toContain(addr(9));
    expect((await linesOf(t)).filter((l) => l.change === 'changed')).toHaveLength(1);
  });

  it('a change works on a full plan, and takes no place', async () => {
    const { t, tin, deps } = await start('full');
    for (const [from, n] of [[11, 10], [21, 4]]) ok(await vault.addDestinations(t, { tinId: tin.id, text: Array.from({ length: n }, (_, i) => addr(from + i)).join('\n'), trust: false }, deps, PAT));
    expect(await vault.addDestinations(t, { tinId: tin.id, text: addr(99), trust: false }, deps, PAT)).toMatchObject({ ok: false, error: 'plan_limit' });
    const [first] = await store.listDestinations(t, tin.id);
    ok(await vault.changeDestination(t, { id: first.id, address: addr(99), ...CALL }, deps, PAT));
    expect(await store.countLiveDestinations(t)).toBe(15);
  });

  it('pages the ledger over lines, and over addresses from before the record', async () => {
    const { t, tin, deps, destinations } = await start('pages', Array.from({ length: 5 }, (_, i) => addr(1 + i)).join('\n'));
    ok(await vault.changeDestination(t, { id: destinations[0].id, address: addr(50), ...CALL }, deps, PAT));
    // Two of the adds lose their line, as if they came before the record did.
    await client.query(`DELETE FROM agent_list_changes WHERE tenant_id = $1 AND new_destination_id = ANY($2)`, [t, [destinations[1].id, destinations[2].id]]);
    const whole = ok(await vault.listTinEvents(t, tin.id)).events as any[];
    expect(whole).toHaveLength(6);
    expect(whole.filter((e) => !e.recorded).map((e) => e.newAddress).sort()).toEqual([addr(2), addr(3)]);
    const seen: string[] = [];
    let before: string | null = null;
    do {
      const page: { events: { id: string }[]; next: string | null } = ok(await vault.listTinEvents(t, tin.id, { limit: 2, before }));
      seen.push(...page.events.map((e) => e.id));
      before = page.next;
    } while (before);
    expect(seen).toEqual(whole.map((e) => e.id));
  });

  it('the policy file: the web role reads and adds only its own account\'s lines, and can never change one', async () => {
    const { t } = await start('policy');
    const other = await start('policy-other');
    const statements = readFileSync(path.resolve(__dirname, '../src/scripts/sql/20261219_agent_list_changes.sql'), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'almstins_web') THEN CREATE ROLE almstins_web NOLOGIN; END IF; END $$`);
      await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON agent_list_changes, agent_destinations TO almstins_web');
      await client.query(statements);
      await client.query(statements); // safe to run twice
      await client.query('SET LOCAL ROLE almstins_web');
      await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [t]);
      const seen = await client.query('SELECT DISTINCT tenant_id FROM agent_list_changes');
      expect(seen.rows).toEqual([{ tenant_id: t }]);
      const attempt = async (sql: string, args: unknown[] = []) => {
        await client.query('SAVEPOINT s');
        try {
          await client.query(sql, args);
          return 'done';
        } catch (e) {
          return (e as Error).message;
        } finally {
          await client.query('ROLLBACK TO SAVEPOINT s');
        }
      };
      expect(await attempt(`UPDATE agent_list_changes SET reason = 'edited'`)).toMatch(/permission denied/);
      const insert = `INSERT INTO agent_list_changes (id, tenant_id, tin_id, happened_at, change, source, chain) VALUES (gen_random_uuid()::text, $1, 'x', 'now', 'added', 'list', 'ethereum')`;
      expect(await attempt(insert, [t])).toBe('done');
      expect(await attempt(insert, [other.t])).toMatch(/row-level security/);
    } finally {
      await client.query('ROLLBACK');
    }
  });
});
