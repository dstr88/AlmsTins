/**
 * Agent Vault storage: one tin per agent, the agent's own wallets, and the destinations it may
 * send to. SQL only; the rules (what a label may be, which key may be linked, what the checks
 * decide) live in ./vault.ts.
 *
 * Tenant isolation is enforced here, in the app, like the rest of the product: every statement
 * below that reads or writes a row names tenant_id, and there is no JOIN, so a row id from
 * another account can never match. A tin, wallet or destination of someone else answers exactly
 * like one that does not exist.
 *
 * Soft delete only. A removed tin, wallet or destination keeps its row with deleted_at set, and
 * every read here skips those rows. The partial unique indexes count live rows only, so removing
 * a destination frees its slot (adding the same address again makes a new row, and a fresh check)
 * while the old row stays as history. Removing a tin removes its wallets and destinations in the
 * same transaction. A hard delete happens only when the whole account is deleted
 * (src/lib/accountDeleteTables.ts).
 *
 * A plan's caps (./entitlements.ts) are enforced here, in the statement, not only in the code that
 * calls it: the *WithinCap inserts count the account's live rows and insert in one transaction
 * that first takes an advisory lock for the account, so any number of requests at once can never
 * fill more slots than the plan has. Rows that were removed (deleted_at set) do not count.
 *
 * Every change to a destination (added, removed, its address changed, flagged by a check) writes its
 * line in the record of list changes (./listStore.ts) in the same transaction, so neither exists
 * without the other. Those transactions all take the account's lock first, so they take turns.
 *
 * Schema is created lazily by ensureAgentVaultTables, the house pattern, and mirrored in
 * migrations-pg/0050_agent_vault.sql (tests/agentics/guards.test.ts keeps the two equal).
 */
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { parseChain, parseListChain, type VaultChain, type VaultListChain } from './addresses';
import type { Confirmation, ListSource } from './listRules';
import { ensureListChanges, listLine, NOBODY, type ListNote } from './listStore';
import { parseReadout, statusFromStored, type TrustReadout, type TrustStatus } from './trustPolicy';

const TS_DEFAULT = `DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`;

/** The tables and indexes, in creation order. The migration file holds the same statements. */
export const AGENT_VAULT_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS agent_tins (
    id           TEXT NOT NULL PRIMARY KEY,
    tenant_id    TEXT NOT NULL,
    label        TEXT NOT NULL,
    agent_key_id TEXT,
    created_at   TEXT NOT NULL ${TS_DEFAULT},
    deleted_at   TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS agent_tins_tenant ON agent_tins (tenant_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS agent_tins_live_key ON agent_tins (tenant_id, agent_key_id) WHERE agent_key_id IS NOT NULL AND deleted_at IS NULL`,
  `CREATE TABLE IF NOT EXISTS agent_wallets (
    id         TEXT NOT NULL PRIMARY KEY,
    tenant_id  TEXT NOT NULL,
    tin_id     TEXT NOT NULL,
    chain      TEXT NOT NULL,
    address    TEXT NOT NULL,
    created_at TEXT NOT NULL ${TS_DEFAULT},
    deleted_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS agent_wallets_tin ON agent_wallets (tenant_id, tin_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS agent_wallets_live ON agent_wallets (tenant_id, tin_id, chain, address) WHERE deleted_at IS NULL`,
  `CREATE TABLE IF NOT EXISTS agent_destinations (
    id                TEXT NOT NULL PRIMARY KEY,
    tenant_id         TEXT NOT NULL,
    tin_id            TEXT NOT NULL,
    chain             TEXT NOT NULL,
    address           TEXT NOT NULL,
    label             TEXT,
    trust_status      TEXT NOT NULL DEFAULT 'pending' CHECK (trust_status IN ('trusted', 'flagged', 'pending')),
    trust_checked_at  TEXT,
    trust_detail_json TEXT,
    created_at        TEXT NOT NULL ${TS_DEFAULT},
    deleted_at        TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS agent_destinations_tin ON agent_destinations (tenant_id, tin_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS agent_destinations_live ON agent_destinations (tenant_id, tin_id, chain, address) WHERE deleted_at IS NULL`,
];

let ensurePromise: Promise<void> | null = null;

/** Creates the Vault tables if they are missing. Runs once per process; a failed run is retried by the next call. */
export function ensureAgentVaultTables(): Promise<void> {
  if (!ensurePromise) {
    const run = (async () => {
      for (const sql of AGENT_VAULT_DDL) await db.execute({ sql, args: [] });
    })();
    ensurePromise = run;
    run.catch(() => {
      if (ensurePromise === run) ensurePromise = null;
    });
  }
  return ensurePromise;
}

/** UTC time as the other tables store it: YYYY-MM-DD HH:MM:SS. */
export function nowUtc(date: Date = new Date()): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

/** Postgres unique_violation: the partial unique index refused a second live row. */
export const isUniqueViolation = (e: unknown): boolean => (e as { code?: unknown } | null)?.code === '23505';

// ── Shapes handed to callers (never a tenant id) ─────────────────────────────

export interface Tin {
  id: string;
  label: string;
  agentKeyId: string | null;
  createdAt: string;
}

export interface AgentWallet {
  id: string;
  tinId: string;
  chain: VaultChain;
  address: string;
  createdAt: string;
}

export interface Destination {
  id: string;
  tinId: string;
  chain: VaultListChain;
  address: string;
  label: string | null;
  trustStatus: TrustStatus;
  /** When the checks last ran for this destination, or null if they never have. */
  trustCheckedAt: string | null;
  /** The readout behind the pill, or null if the checks never ran. */
  trust: TrustReadout | null;
  createdAt: string;
}

const text = (v: unknown): string | null => (v == null ? null : String(v));

function tinFrom(r: any): Tin {
  return { id: String(r.id), label: String(r.label), agentKeyId: text(r.agent_key_id), createdAt: String(r.created_at) };
}

function walletFrom(r: any): AgentWallet {
  return {
    id: String(r.id),
    tinId: String(r.tin_id),
    chain: (parseChain(r.chain) ?? String(r.chain)) as VaultChain,
    address: String(r.address),
    createdAt: String(r.created_at),
  };
}

function destinationFrom(r: any): Destination {
  return {
    id: String(r.id),
    tinId: String(r.tin_id),
    chain: (parseListChain(r.chain) ?? String(r.chain)) as VaultListChain,
    address: String(r.address),
    label: text(r.label),
    trustStatus: statusFromStored(r.trust_status),
    trustCheckedAt: text(r.trust_checked_at),
    trust: parseReadout(r.trust_detail_json),
    createdAt: String(r.created_at),
  };
}

// ── Plan caps ────────────────────────────────────────────────────────────────

/** The first key of the advisory locks taken here ("AGVL"), so they never meet another feature's. */
const CAP_LOCK_CLASS = 0x4147564c;

/**
 * The statement that opens a capped insert: an advisory lock for this account, held until the
 * transaction ends. Two requests for one account take turns, so the second one counts the rows the
 * first one wrote. Other accounts do not wait for each other (the second key is a hash of the
 * account id). A hash collision only makes two accounts take turns, never share a count.
 */
const capLock = (tenantId: string): { sql: string; args: string[] } => ({
  sql: `SELECT pg_advisory_xact_lock(${CAP_LOCK_CLASS}, hashtext(?))`,
  args: [tenantId],
});

const count = (r: { rows: unknown[] }): number => Number((r.rows[0] as { n?: unknown } | undefined)?.n ?? 0);

/** How many live agents the account has. */
export async function countLiveTins(tenantId: string): Promise<number> {
  await ensureAgentVaultTables();
  return count(await db.execute({ sql: `SELECT COUNT(*) AS n FROM agent_tins WHERE tenant_id = ? AND deleted_at IS NULL`, args: [tenantId] }));
}

/**
 * The registered destinations that count toward the plan: the account's live ones under a live
 * agent. A destination whose agent has been removed counts for nothing, even if one is somehow still
 * marked live, so a place on the plan can never be held by a row no screen shows.
 */
const COUNTED_DESTINATIONS = `FROM agent_destinations d
  WHERE d.tenant_id = ? AND d.deleted_at IS NULL
    AND EXISTS (SELECT 1 FROM agent_tins t WHERE t.id = d.tin_id AND t.tenant_id = d.tenant_id AND t.deleted_at IS NULL)`;

/** A live agent of this account, as a condition on the statement that writes under it (one `?` for the id, one for the account). */
const LIVE_TIN = `EXISTS (SELECT 1 FROM agent_tins WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL)`;

/** How many live registered destinations the account has, over all its live agents. */
export async function countLiveDestinations(tenantId: string): Promise<number> {
  await ensureAgentVaultTables();
  return count(await db.execute({ sql: `SELECT COUNT(*) AS n ${COUNTED_DESTINATIONS}`, args: [tenantId] }));
}

/** The live own wallets the plan counts: every live wallet of the account under a live agent (one `?`, the account). */
const COUNTED_WALLETS = `FROM agent_wallets w
  WHERE w.tenant_id = ? AND w.deleted_at IS NULL
    AND EXISTS (SELECT 1 FROM agent_tins t WHERE t.id = w.tin_id AND t.tenant_id = w.tenant_id AND t.deleted_at IS NULL)`;

/** How many live own wallets the account has, over all its live agents. */
export async function countLiveWallets(tenantId: string): Promise<number> {
  await ensureAgentVaultTables();
  return count(await db.execute({ sql: `SELECT COUNT(*) AS n ${COUNTED_WALLETS}`, args: [tenantId] }));
}

// ── Tins ─────────────────────────────────────────────────────────────────────

const TIN_COLUMNS = `id, label, agent_key_id, created_at`;

export async function insertTin(tenantId: string, input: { label: string; agentKeyId: string | null; at: string }): Promise<Tin> {
  await ensureAgentVaultTables();
  const id = randomUUID();
  await db.execute({
    sql: `INSERT INTO agent_tins (id, tenant_id, label, agent_key_id, created_at) VALUES (?, ?, ?, ?, ?)`,
    args: [id, tenantId, input.label, input.agentKeyId, input.at],
  });
  return { id, label: input.label, agentKeyId: input.agentKeyId, createdAt: input.at };
}

/**
 * Adds a tin only while the account has fewer than `cap` live tins. The count and the insert run in
 * one transaction, behind the account's lock (see capLock), so twenty requests at once for the
 * last slot add one tin and refuse nineteen. `over_limit` writes nothing.
 */
export async function insertTinWithinCap(
  tenantId: string,
  input: { label: string; agentKeyId: string | null; at: string },
  cap: number,
): Promise<{ kind: 'inserted'; tin: Tin } | { kind: 'over_limit' }> {
  await ensureAgentVaultTables();
  const id = randomUUID();
  const results = await db.batch(
    [
      capLock(tenantId),
      {
        sql: `INSERT INTO agent_tins (id, tenant_id, label, agent_key_id, created_at)
              SELECT ?, ?, ?, ?, ?
              WHERE (SELECT COUNT(*) FROM agent_tins WHERE tenant_id = ? AND deleted_at IS NULL) < ?`,
        args: [id, tenantId, input.label, input.agentKeyId, input.at, tenantId, cap],
      },
    ],
    'write',
  );
  if ((results[1]?.rowsAffected ?? 0) === 0) return { kind: 'over_limit' };
  return { kind: 'inserted', tin: { id, label: input.label, agentKeyId: input.agentKeyId, createdAt: input.at } };
}

export async function listTins(tenantId: string): Promise<Tin[]> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT ${TIN_COLUMNS} FROM agent_tins WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, id ASC`,
    args: [tenantId],
  });
  return r.rows.map(tinFrom);
}

export async function getTin(tenantId: string, id: string): Promise<Tin | null> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT ${TIN_COLUMNS} FROM agent_tins WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL LIMIT 1`,
    args: [id, tenantId],
  });
  return r.rows.length ? tinFrom(r.rows[0]) : null;
}

/** The live tin this agent key is linked to, if any: one tin is one agent, so one key is one tin. */
export async function findLiveTinByKey(tenantId: string, agentKeyId: string): Promise<Tin | null> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT ${TIN_COLUMNS} FROM agent_tins WHERE tenant_id = ? AND agent_key_id = ? AND deleted_at IS NULL LIMIT 1`,
    args: [tenantId, agentKeyId],
  });
  return r.rows.length ? tinFrom(r.rows[0]) : null;
}

/** Sets a live tin's label and linked key. False when there is no such live tin. */
export async function updateTin(tenantId: string, id: string, next: { label: string; agentKeyId: string | null }): Promise<boolean> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `UPDATE agent_tins SET label = ?, agent_key_id = ? WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL`,
    args: [next.label, next.agentKeyId, id, tenantId],
  });
  return (r.rowsAffected ?? 0) > 0;
}

/**
 * Removes a tin and its wallets and destinations in one transaction (rows stay, deleted_at is
 * set). False when there is no such live tin; nothing else is touched then, because the child
 * statements are scoped to the same tenant and tin.
 * Each live address gets its own line in the record of list changes.
 */
export async function softDeleteTin(tenantId: string, id: string, at: string, note: ListNote = { by: NOBODY }): Promise<boolean> {
  await ensureAgentVaultTables();
  await ensureListChanges();
  // Behind the same lock the capped inserts take, so a removal and an add for this account take
  // turns: an add either lands before the removal (and is removed with its agent) or after it (and
  // finds the agent gone). Nothing can slip a live row in under an agent that has just been removed.
  const results = await db.batch(
    [
      capLock(tenantId),
      // One line for each address the agent takes with it.
      listLine(tenantId, { tinId: id }, { change: 'removed', source: 'agent_removed', by: note.by, reason: note.reason }),
      { sql: `UPDATE agent_destinations SET deleted_at = ? WHERE tenant_id = ? AND tin_id = ? AND deleted_at IS NULL`, args: [at, tenantId, id] },
      { sql: `UPDATE agent_wallets SET deleted_at = ? WHERE tenant_id = ? AND tin_id = ? AND deleted_at IS NULL`, args: [at, tenantId, id] },
      { sql: `UPDATE agent_tins SET deleted_at = ? WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL`, args: [at, id, tenantId] },
    ],
    'write',
  );
  return (results[4]?.rowsAffected ?? 0) > 0;
}

// ── The agent's own wallets ──────────────────────────────────────────────────

const WALLET_COLUMNS = `id, tin_id, chain, address, created_at`;

export async function findLiveWallet(tenantId: string, tinId: string, chain: VaultChain, address: string): Promise<AgentWallet | null> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT ${WALLET_COLUMNS} FROM agent_wallets WHERE tenant_id = ? AND tin_id = ? AND chain = ? AND address = ? AND deleted_at IS NULL LIMIT 1`,
    args: [tenantId, tinId, chain, address],
  });
  return r.rows.length ? walletFrom(r.rows[0]) : null;
}

/**
 * Adds a wallet unless the tin already has this one live. The plain insert: it never checks that the
 * agent is still live and takes no lock, so it is for tests and one-off scripts only. Every request
 * path adds through insertWalletWithinCap (a `cap` of null for a plan with no limit), which does both
 * (tests/agentics/guards.test.ts keeps the request code from importing this one).
 */
export async function insertWallet(
  tenantId: string,
  input: { tinId: string; chain: VaultChain; address: string; at: string },
): Promise<{ kind: 'inserted'; wallet: AgentWallet } | { kind: 'duplicate'; wallet: AgentWallet }> {
  const existing = await findLiveWallet(tenantId, input.tinId, input.chain, input.address);
  if (existing) return { kind: 'duplicate', wallet: existing };
  const id = randomUUID();
  try {
    await db.execute({
      sql: `INSERT INTO agent_wallets (id, tenant_id, tin_id, chain, address, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      args: [id, tenantId, input.tinId, input.chain, input.address, input.at],
    });
  } catch (e) {
    // A concurrent add won the race for the live slot.
    if (!isUniqueViolation(e)) throw e;
    const raced = await findLiveWallet(tenantId, input.tinId, input.chain, input.address);
    if (raced) return { kind: 'duplicate', wallet: raced };
    throw e;
  }
  return { kind: 'inserted', wallet: { id, tinId: input.tinId, chain: input.chain, address: input.address, createdAt: input.at } };
}

/**
 * Adds a wallet unless the tin already has this one live, and only while the tin is a live agent of
 * the account and, when there is a `cap`, the account has fewer than that many live wallets over all
 * its live agents (counted and inserted in one transaction, behind the account's lock). A `cap` of null is a plan with no limit:
 * nothing is counted, but the agent is still checked and the lock still taken, so a removal and an
 * add for one account take turns whoever the account is. A wallet the tin already holds is a
 * duplicate whatever the cap says: it takes no new slot. Nothing is written when the agent has been
 * removed (`no_tin`).
 */
export async function insertWalletWithinCap(
  tenantId: string,
  input: { tinId: string; chain: VaultChain; address: string; at: string },
  cap: number | null,
): Promise<{ kind: 'inserted'; wallet: AgentWallet } | { kind: 'duplicate'; wallet: AgentWallet } | { kind: 'over_limit' } | { kind: 'no_tin' }> {
  const existing = await findLiveWallet(tenantId, input.tinId, input.chain, input.address);
  if (existing) return { kind: 'duplicate', wallet: existing };
  const id = randomUUID();
  try {
    const results = await db.batch(
      [
        capLock(tenantId),
        {
          sql: `INSERT INTO agent_wallets (id, tenant_id, tin_id, chain, address, created_at)
                SELECT ?, ?, ?, ?, ?, ?
                WHERE ${LIVE_TIN}${cap === null ? '' : `
                  AND (SELECT COUNT(*) ${COUNTED_WALLETS}) < ?`}`,
          args: [id, tenantId, input.tinId, input.chain, input.address, input.at, input.tinId, tenantId, ...(cap === null ? [] : [tenantId, cap])],
        },
      ],
      'write',
    );
    if ((results[1]?.rowsAffected ?? 0) === 0) {
      // Nothing was written. Why: the same wallet was added a moment ago by another request (it is
      // registered, so say that, not "full"); the agent is gone; or the account is at its limit.
      const raced = await findLiveWallet(tenantId, input.tinId, input.chain, input.address);
      if (raced) return { kind: 'duplicate', wallet: raced };
      return (await getTin(tenantId, input.tinId)) ? { kind: 'over_limit' } : { kind: 'no_tin' };
    }
  } catch (e) {
    // A concurrent add won the race for the live slot.
    if (!isUniqueViolation(e)) throw e;
    const raced = await findLiveWallet(tenantId, input.tinId, input.chain, input.address);
    if (raced) return { kind: 'duplicate', wallet: raced };
    throw e;
  }
  return { kind: 'inserted', wallet: { id, tinId: input.tinId, chain: input.chain, address: input.address, createdAt: input.at } };
}

export async function listWallets(tenantId: string, tinId: string): Promise<AgentWallet[]> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT ${WALLET_COLUMNS} FROM agent_wallets WHERE tenant_id = ? AND tin_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, id ASC`,
    args: [tenantId, tinId],
  });
  return r.rows.map(walletFrom);
}

export async function softDeleteWallet(tenantId: string, id: string, at: string): Promise<boolean> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `UPDATE agent_wallets SET deleted_at = ? WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL`,
    args: [at, id, tenantId],
  });
  return (r.rowsAffected ?? 0) > 0;
}

// ── Destinations ─────────────────────────────────────────────────────────────

const DESTINATION_COLUMNS = `id, tin_id, chain, address, label, trust_status, trust_checked_at, trust_detail_json, created_at`;

export async function findLiveDestination(tenantId: string, tinId: string, chain: VaultListChain, address: string): Promise<Destination | null> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT ${DESTINATION_COLUMNS} FROM agent_destinations WHERE tenant_id = ? AND tin_id = ? AND chain = ? AND address = ? AND deleted_at IS NULL LIMIT 1`,
    args: [tenantId, tinId, chain, address],
  });
  return r.rows.length ? destinationFrom(r.rows[0]) : null;
}

/**
 * Adds a destination as pending, with no check recorded, unless the tin already has this address
 * live on this chain. Nothing becomes trusted here: trust is written only by recordTrust, from a
 * stored readout. The plain insert: it never checks that the agent is still live and takes no lock,
 * so it is for tests and one-off scripts only. Every request path adds through
 * insertDestinationWithinCap (a `cap` of null for a plan with no limit).
 */
export async function insertDestination(
  tenantId: string,
  input: { tinId: string; chain: VaultListChain; address: string; label: string | null; at: string },
): Promise<{ kind: 'inserted'; destination: Destination } | { kind: 'duplicate'; destination: Destination }> {
  const existing = await findLiveDestination(tenantId, input.tinId, input.chain, input.address);
  if (existing) return { kind: 'duplicate', destination: existing };
  await ensureListChanges();
  const id = randomUUID();
  try {
    await db.batch(
      [
        {
          sql: `INSERT INTO agent_destinations (id, tenant_id, tin_id, chain, address, label, trust_status, trust_checked_at, trust_detail_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [id, tenantId, input.tinId, input.chain, input.address, input.label, 'pending', null, null, input.at],
        },
        listLine(tenantId, { id }, { change: 'added', source: 'list', by: NOBODY }),
      ],
      'write',
    );
  } catch (e) {
    // A concurrent add won the race for the live slot.
    if (!isUniqueViolation(e)) throw e;
    const raced = await findLiveDestination(tenantId, input.tinId, input.chain, input.address);
    if (raced) return { kind: 'duplicate', destination: raced };
    throw e;
  }
  return {
    kind: 'inserted',
    destination: {
      id,
      tinId: input.tinId,
      chain: input.chain,
      address: input.address,
      label: input.label,
      trustStatus: 'pending',
      trustCheckedAt: null,
      trust: null,
      createdAt: input.at,
    },
  };
}

/**
 * Adds a destination as pending, like insertDestination, and only while the tin is a live agent of
 * the account and, when there is a `cap`, the account has fewer than that many live destinations over
 * all its live agents (counted and inserted in one transaction, behind the account's lock). A `cap`
 * of null is a plan with no limit: nothing is counted, but the agent is still checked and the lock
 * still taken (see insertWalletWithinCap). An address the tin already holds live is a duplicate
 * whatever the cap says: it takes no new slot. Nothing is written when the agent has been removed
 * (`no_tin`). The line that records the add goes in with the row.
 */
export async function insertDestinationWithinCap(
  tenantId: string,
  input: { tinId: string; chain: VaultListChain; address: string; label: string | null; at: string; note?: ListNote },
  cap: number | null,
): Promise<{ kind: 'inserted'; destination: Destination } | { kind: 'duplicate'; destination: Destination } | { kind: 'over_limit' } | { kind: 'no_tin' }> {
  const existing = await findLiveDestination(tenantId, input.tinId, input.chain, input.address);
  if (existing) return { kind: 'duplicate', destination: existing };
  await ensureListChanges();
  const id = randomUUID();
  try {
    const results = await db.batch(
      [
        capLock(tenantId),
        {
          sql: `INSERT INTO agent_destinations (id, tenant_id, tin_id, chain, address, label, trust_status, trust_checked_at, trust_detail_json, created_at)
                SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                WHERE ${LIVE_TIN}${cap === null ? '' : `
                  AND (SELECT COUNT(*) ${COUNTED_DESTINATIONS}) < ?`}`,
          args: [id, tenantId, input.tinId, input.chain, input.address, input.label, 'pending', null, null, input.at, input.tinId, tenantId, ...(cap === null ? [] : [tenantId, cap])],
        },
        listLine(tenantId, { id }, { change: 'added', source: 'list', by: input.note?.by ?? NOBODY, reason: input.note?.reason }),
      ],
      'write',
    );
    if ((results[1]?.rowsAffected ?? 0) === 0) {
      // Nothing was written. Why: the same address was added a moment ago by another request (it is
      // registered, so say that, not "full"); the agent is gone; or the account is at its limit.
      const raced = await findLiveDestination(tenantId, input.tinId, input.chain, input.address);
      if (raced) return { kind: 'duplicate', destination: raced };
      return (await getTin(tenantId, input.tinId)) ? { kind: 'over_limit' } : { kind: 'no_tin' };
    }
  } catch (e) {
    // A concurrent add won the race for the live slot.
    if (!isUniqueViolation(e)) throw e;
    const raced = await findLiveDestination(tenantId, input.tinId, input.chain, input.address);
    if (raced) return { kind: 'duplicate', destination: raced };
    throw e;
  }
  return {
    kind: 'inserted',
    destination: {
      id,
      tinId: input.tinId,
      chain: input.chain,
      address: input.address,
      label: input.label,
      trustStatus: 'pending',
      trustCheckedAt: null,
      trust: null,
      createdAt: input.at,
    },
  };
}

export async function listDestinations(tenantId: string, tinId: string): Promise<Destination[]> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT ${DESTINATION_COLUMNS} FROM agent_destinations WHERE tenant_id = ? AND tin_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, id ASC`,
    args: [tenantId, tinId],
  });
  return r.rows.map(destinationFrom);
}

/**
 * Every live destination of one tin with this normalized address, on any chain (an EVM address is
 * the same wallet on each EVM chain, so the owner may have listed it on more than one).
 */
export async function listDestinationsByAddress(tenantId: string, tinId: string, address: string): Promise<Destination[]> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT ${DESTINATION_COLUMNS} FROM agent_destinations WHERE tenant_id = ? AND tin_id = ? AND address = ? AND deleted_at IS NULL ORDER BY created_at ASC, id ASC`,
    args: [tenantId, tinId, address],
  });
  return r.rows.map(destinationFrom);
}

/**
 * Every live destination address in the account, on every agent's list, with its registry word: the
 * reference for the look-alike check (./checkLog.ts). Addresses and statuses only.
 */
export async function listAccountDestinations(tenantId: string): Promise<Array<{ address: string; trustStatus: Destination['trustStatus'] }>> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT address, trust_status FROM agent_destinations WHERE tenant_id = ? AND deleted_at IS NULL`,
    args: [tenantId],
  });
  return r.rows.map((row: any) => ({ address: String(row.address), trustStatus: statusFromStored(row.trust_status) }));
}

/** The live destinations of one tin among `ids`. An id that is not this tenant's, or not this tin's, simply is not returned. */
export async function getDestinations(tenantId: string, tinId: string, ids: readonly string[]): Promise<Destination[]> {
  if (!ids.length) return [];
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT ${DESTINATION_COLUMNS} FROM agent_destinations WHERE tenant_id = ? AND tin_id = ? AND deleted_at IS NULL AND id IN (${ids.map(() => '?').join(', ')}) ORDER BY created_at ASC, id ASC`,
    args: [tenantId, tinId, ...ids],
  });
  return r.rows.map(destinationFrom);
}

/**
 * Records a check on a live destination. The flag is a ratchet enforced here, in the statement:
 * a row that is flagged is only ever rewritten by another flag, so two checks racing, or a later
 * clean answer, cannot clear it. False when nothing was written (the destination was removed, or
 * it is flagged and this result is not).
 *
 * The check that turns a destination flagged also writes a line in the record of list changes, in
 * the same transaction. One that finds it flagged already writes none: the list did not change.
 * `found` says whose check it was.
 */
export async function recordTrust(
  tenantId: string,
  id: string,
  result: { status: TrustStatus; readout: TrustReadout; checkedAt: string },
  found: { by: ListNote['by']; source?: ListSource } = { by: NOBODY },
): Promise<boolean> {
  await ensureAgentVaultTables();
  const flags = result.status === 'flagged';
  const update = {
    sql: `UPDATE agent_destinations SET trust_status = ?, trust_checked_at = ?, trust_detail_json = ? WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL${flags ? '' : ` AND trust_status <> 'flagged'`}`,
    args: [result.status, result.checkedAt, JSON.stringify(result.readout), id, tenantId],
  };
  if (!flags) return ((await db.execute(update)).rowsAffected ?? 0) > 0;
  await ensureListChanges();
  const line = listLine(tenantId, { unflaggedId: id }, { change: 'flagged', source: found.source ?? 'list', by: found.by, checks: result.readout });
  const results = await db.batch([capLock(tenantId), line, update], 'write');
  return (results[2]?.rowsAffected ?? 0) > 0;
}

/**
 * Removes a destination from the watched set (the row stays as history) and writes its line. False,
 * with nothing written, when there is no such live destination.
 */
export async function softDeleteDestination(tenantId: string, id: string, at: string, note: ListNote = { by: NOBODY }): Promise<boolean> {
  await ensureAgentVaultTables();
  await ensureListChanges();
  const results = await db.batch(
    [
      capLock(tenantId),
      listLine(tenantId, { id }, { change: 'removed', source: 'list', by: note.by, reason: note.reason }),
      { sql: `UPDATE agent_destinations SET deleted_at = ? WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL`, args: [at, id, tenantId] },
    ],
    'write',
  );
  return (results[2]?.rowsAffected ?? 0) > 0;
}

/** One live destination by its id, or null when this account has no such row. */
export async function getLiveDestination(tenantId: string, id: string): Promise<Destination | null> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT ${DESTINATION_COLUMNS} FROM agent_destinations WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL LIMIT 1`,
    args: [id, tenantId],
  });
  return r.rows.length ? destinationFrom(r.rows[0]) : null;
}

/**
 * Puts a new address in the place of a live one, in one transaction behind the account's lock: the new
 * row goes in with what its checks said, the line is written, and the old row comes off and stays as
 * history. It is one for one, so it needs no free place and the plan's limit is not counted. Nothing is
 * written when the old destination or its agent has gone (`gone`), or when the agent already has the
 * new address (`duplicate`).
 */
export async function replaceDestination(
  tenantId: string,
  old: Destination,
  next: { address: string; status: TrustStatus; readout: TrustReadout | null; checkedAt: string | null; at: string },
  note: ListNote & { confirmedBy: Confirmation },
): Promise<{ kind: 'changed'; destination: Destination } | { kind: 'duplicate' } | { kind: 'gone' }> {
  await ensureAgentVaultTables();
  await ensureListChanges();
  const id = randomUUID();
  try {
    const results = await db.batch(
      [
        capLock(tenantId),
        {
          sql: `INSERT INTO agent_destinations (id, tenant_id, tin_id, chain, address, label, trust_status, trust_checked_at, trust_detail_json, created_at)
                SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                WHERE ${LIVE_TIN}
                  AND EXISTS (SELECT 1 FROM agent_destinations WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL)`,
          args: [
            id, tenantId, old.tinId, old.chain, next.address, old.label, next.status, next.checkedAt, next.readout ? JSON.stringify(next.readout) : null, next.at,
            old.tinId, tenantId, old.id, tenantId,
          ],
        },
        listLine(tenantId, { id }, {
          change: 'changed', source: 'list', by: note.by, reason: note.reason, confirmedBy: note.confirmedBy, checks: next.readout,
          replaces: { id: old.id, address: old.address },
        }),
        // Only while the new row is there: if it did not go in, the old one stays.
        {
          sql: `UPDATE agent_destinations SET deleted_at = ? WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL
                AND EXISTS (SELECT 1 FROM agent_destinations n WHERE n.id = ? AND n.tenant_id = ?)`,
          args: [next.at, old.id, tenantId, id, tenantId],
        },
      ],
      'write',
    );
    if ((results[1]?.rowsAffected ?? 0) === 0) return { kind: 'gone' };
  } catch (e) {
    if (isUniqueViolation(e)) return { kind: 'duplicate' };
    throw e;
  }
  return {
    kind: 'changed',
    destination: { ...old, id, address: next.address, trustStatus: next.status, trustCheckedAt: next.checkedAt, trust: next.readout, createdAt: next.at },
  };
}

// ── What the watcher reads ───────────────────────────────────────────────────


/** A tin with something to watch, as the daily job finds it. */
export interface WatchTarget {
  tenantId: string;
  tinId: string;
}

/**
 * Every live tin of every account, for the daily report job: ids only, oldest account first. The
 * other read here that spans accounts, because the job has to visit each tin; every statement
 * after it is scoped to the account of the row it came from.
 */
export async function listAllTins(limit: number): Promise<WatchTarget[]> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT tenant_id, id FROM agent_tins WHERE deleted_at IS NULL ORDER BY tenant_id ASC, created_at ASC, id ASC LIMIT ?`,
    args: [limit],
  });
  return (r.rows as any[]).map((row) => ({ tenantId: String(row.tenant_id), tinId: String(row.id) }));
}

/**
 * The tins the daily job reads: every live tin of every account that has at least one live wallet,
 * once each, in a fixed order. A tin with no wallet has nothing to read, whatever its registry says.
 */
export async function listWatchTargets(limit: number): Promise<WatchTarget[]> {
  await ensureAgentVaultTables();
  const r = await db.execute({
    sql: `SELECT w.tenant_id, w.tin_id FROM agent_wallets w
          WHERE w.deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM agent_tins t WHERE t.id = w.tin_id AND t.tenant_id = w.tenant_id AND t.deleted_at IS NULL)
          ORDER BY w.tenant_id ASC, w.tin_id ASC LIMIT ?`,
    args: [limit],
  });
  const seen = new Set<string>();
  const out: WatchTarget[] = [];
  for (const row of r.rows as any[]) {
    const tenantId = String(row.tenant_id);
    const tinId = String(row.tin_id);
    const key = `${tenantId}|${tinId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ tenantId, tinId });
  }
  return out;
}
