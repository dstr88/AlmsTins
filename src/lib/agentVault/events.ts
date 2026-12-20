/**
 * The Agent Vault ledger: a dated record of what happened on one tin, kept append-only.
 *
 * Two kinds of event. `checked` (slice 2): an agent asked, through its API key, whether it may
 * send to an address, and this is what it was answered, and when. `transaction` (slice 3, widened
 * in slice 8): the chain confirmed funds moving between the agent's own wallet and one other
 * address, in either direction, and this is the transfer, its USD value at the time, what the
 * agent's registry said about the other side at the moment of writing (`registry`: trusted,
 * pending or flagged for a registered destination, `none` for an address that was not on the
 * list), and the verify-status it inherits from the check that came before it (./link.ts). The
 * kind column allows both because a CHECK constraint is not something the web database role can
 * change later.
 *
 * Append-only by construction: this module inserts and reads, and nothing in it rewrites or
 * removes a row. A correction is a new event. The only way a row leaves is the whole account
 * being removed (src/lib/accountDeleteTables.ts), and tests/agentics/guards.test.ts fails the day
 * any other file names this table in a write that is not an insert.
 *
 * Tenant isolation is the same rule as store.ts: every statement names tenant_id, and a row of
 * another account answers exactly like one that does not exist. Times are UTC ISO-8601 with
 * milliseconds, so two events in one second still order, and a plain string comparison sorts them.
 * A `transaction` event is stamped with the time of its block; a `checked` event with the time the
 * check was answered.
 *
 * A transfer is written at most once. Its event id is derived from the tenant, the tin, the chain,
 * the transaction hash and the leg of that transaction (transactionEventId), and the insert skips
 * an id that exists. Reading the same chain history again, after a restart or an overlapping
 * window, therefore cannot add a second row for the same movement.
 *
 * Schema is created lazily by ensureAgentEventsTable and mirrored in
 * migrations-pg/0051_agent_events.sql (tests/agentics/guards.test.ts keeps the two equal).
 */
import { createHash, randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { parseListChain, storedCase, type VaultChain, type VaultListChain } from './addresses';
import { applyDailyPrices } from './dailyPrices';
import { addTransfer, emptySums, toSideTotal, type SideTotal } from './money';

export type { SideTotal };

const TS_DEFAULT = `DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`;

export const EVENT_KINDS = ['checked', 'transaction'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** The four verify-statuses an event carries. Proven is a domain proof; the rest are about this tin. */
export const VAULT_ANSWERS = ['proven', 'consistent-with-history', 'flagged', 'unknown'] as const;
export type VaultAnswer = (typeof VAULT_ANSWERS)[number];

/** What the tin's registry says about the address: the owner's own list, never a verdict on the address itself. */
export const REGISTRY_VERDICTS = ['trusted', 'flagged', 'pending', 'none'] as const;
export type RegistryVerdict = (typeof REGISTRY_VERDICTS)[number];

/** The table and indexes, in creation order. The migration file holds the same statements. */
export const AGENT_EVENTS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS agent_events (
    id             TEXT NOT NULL PRIMARY KEY,
    tenant_id      TEXT NOT NULL,
    tin_id         TEXT NOT NULL,
    kind           TEXT NOT NULL CHECK (kind IN ('checked', 'transaction')),
    address        TEXT NOT NULL,
    chain          TEXT,
    answer         TEXT CHECK (answer IN ('proven', 'consistent-with-history', 'flagged', 'unknown')),
    registry       TEXT CHECK (registry IN ('trusted', 'flagged', 'pending', 'none')),
    status         TEXT,
    key_id         TEXT,
    source_ip      TEXT,
    tx_hash        TEXT,
    direction      TEXT CHECK (direction IN ('in', 'out')),
    wallet         TEXT,
    amount         TEXT,
    asset          TEXT,
    asset_contract TEXT,
    usd_value      DOUBLE PRECISION,
    block_number   INTEGER,
    detail_json    TEXT,
    occurred_at    TEXT NOT NULL,
    created_at     TEXT NOT NULL ${TS_DEFAULT},
    CHECK (kind <> 'transaction' OR (chain IS NOT NULL AND tx_hash IS NOT NULL AND direction IS NOT NULL AND wallet IS NOT NULL AND amount IS NOT NULL AND asset IS NOT NULL))
  )`,
  `CREATE INDEX IF NOT EXISTS agent_events_tin_time ON agent_events (tenant_id, tin_id, occurred_at, id)`,
  `CREATE INDEX IF NOT EXISTS agent_events_tin_address ON agent_events (tenant_id, tin_id, address, occurred_at)`,
  `CREATE INDEX IF NOT EXISTS agent_events_tin_transactions ON agent_events (tenant_id, tin_id, occurred_at, id) WHERE kind = 'transaction'`,
];

let ensurePromise: Promise<void> | null = null;

/** Creates the ledger table if it is missing. Runs once per process; a failed run is retried by the next call. */
export function ensureAgentEventsTable(): Promise<void> {
  if (!ensurePromise) {
    const run = (async () => {
      for (const sql of AGENT_EVENTS_DDL) await db.execute({ sql, args: [] });
    })();
    ensurePromise = run;
    run.catch(() => {
      if (ensurePromise === run) ensurePromise = null;
    });
  }
  return ensurePromise;
}

/** The movement of funds a `transaction` event records, as the chain showed it. */
export interface TransactionFacts {
  hash: string;
  /** `in` is value that reached the agent's wallet (bought); `out` is value that left it (sold). */
  direction: 'in' | 'out';
  /** The agent's own wallet on this transfer. The other side is the event's `address`. */
  wallet: string;
  /** The exact amount as a decimal string, in whole units of the asset. Never a float. */
  amount: string;
  /** The asset's symbol as the explorer reported it (ETH, POL, AVAX for a chain's own coin). */
  asset: string;
  /** The token's contract, lowercase; null for the chain's own coin. */
  assetContract: string | null;
  /** USD value at the time of the transfer, or null when it could not be priced (never 0 for "unknown"). */
  usd: number | null;
  blockNumber: number | null;
}

/** One event as callers see it (never a tenant id). */
export interface LedgerEvent {
  id: string;
  tinId: string;
  kind: EventKind;
  /** When it happened, UTC ISO-8601 with milliseconds. */
  at: string;
  /** Normalized: lowercase for an EVM address, as given (trimmed) for any other chain. For a transaction, the other side of the transfer. */
  address: string;
  /** For a check, the chain of the tin's registry row for this address, or null when the address is not registered. For a transaction, the chain it happened on. */
  chain: VaultListChain | null;
  /** For a check, what it answered. For a transaction, the answer of the check that came before it (`unknown` when none did). */
  answer: VaultAnswer | null;
  registry: RegistryVerdict | null;
  /** The public check's own status (proven, mismatch, unanchored, unknown), as it answered. */
  status: string | null;
  /** The API key that asked. */
  keyId: string | null;
  /**
   * A salted one-way hash of the caller's address as the rate limiter sees it, kept as metadata only
   * (the column is still called source_ip; the address itself is never stored). Never part of an
   * export, and never sent to the owner either (the events endpoint leaves it out).
   */
  sourceIp: string | null;
  /** The funds, for a `transaction`; null for a check. */
  tx: TransactionFacts | null;
  /** The basis and the rest of what was answered. */
  detail: Record<string, unknown> | null;
}

const text = (v: unknown): string | null => (v == null ? null : String(v));
const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function oneOf<T extends string>(allowed: readonly T[], v: unknown): T | null {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : null;
}

function parseDetail(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function txFrom(r: any): TransactionFacts | null {
  if (r.tx_hash == null) return null;
  return {
    hash: String(r.tx_hash),
    direction: r.direction === 'out' ? 'out' : 'in',
    wallet: String(r.wallet ?? ''),
    amount: String(r.amount ?? ''),
    asset: String(r.asset ?? ''),
    assetContract: text(r.asset_contract),
    usd: num(r.usd_value),
    blockNumber: num(r.block_number),
  };
}

function eventFrom(r: any): LedgerEvent {
  return {
    id: String(r.id),
    tinId: String(r.tin_id),
    kind: oneOf(EVENT_KINDS, r.kind) ?? 'checked',
    at: String(r.occurred_at),
    address: String(r.address),
    chain: parseListChain(r.chain),
    answer: oneOf(VAULT_ANSWERS, r.answer),
    registry: oneOf(REGISTRY_VERDICTS, r.registry),
    status: text(r.status),
    keyId: text(r.key_id),
    sourceIp: text(r.source_ip),
    tx: txFrom(r),
    detail: parseDetail(r.detail_json),
  };
}

const EVENT_COLUMNS = `id, tin_id, kind, address, chain, answer, registry, status, key_id, source_ip, tx_hash, direction, wallet, amount, asset, asset_contract, usd_value, block_number, detail_json, occurred_at`;

/** Everything an event row can hold, as one insert takes it. */
interface EventRow {
  id: string;
  tinId: string;
  kind: EventKind;
  address: string;
  chain: VaultListChain | null;
  answer: VaultAnswer | null;
  registry: RegistryVerdict | null;
  status: string | null;
  keyId: string | null;
  sourceIp: string | null;
  tx: TransactionFacts | null;
  detail: Record<string, unknown>;
  at: string;
}

/**
 * The one statement that writes the ledger, and the only INSERT INTO this table anywhere in src
 * (tests/agentics/guards.test.ts counts it). An id that already exists is skipped, which is how
 * a transfer read twice is stored once; the return value says whether a row was written.
 */
async function insertEvent(tenantId: string, row: EventRow): Promise<boolean> {
  await ensureAgentEventsTable();
  const r = await db.execute({
    sql: `INSERT INTO agent_events (id, tenant_id, tin_id, kind, address, chain, answer, registry, status, key_id, source_ip, tx_hash, direction, wallet, amount, asset, asset_contract, usd_value, block_number, detail_json, occurred_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (id) DO NOTHING`,
    args: [
      row.id, tenantId, row.tinId, row.kind, row.address, row.chain, row.answer, row.registry, row.status, row.keyId, row.sourceIp,
      row.tx?.hash ?? null, row.tx?.direction ?? null, row.tx?.wallet ?? null, row.tx?.amount ?? null, row.tx?.asset ?? null,
      row.tx?.assetContract ?? null, row.tx?.usd ?? null, row.tx?.blockNumber ?? null,
      JSON.stringify(row.detail), row.at,
    ],
  });
  return (r.rowsAffected ?? 0) > 0;
}

export interface CheckedEventInput {
  tinId: string;
  address: string;
  chain: VaultListChain | null;
  answer: VaultAnswer;
  registry: RegistryVerdict;
  status: string;
  keyId: string;
  sourceIp: string | null;
  detail: Record<string, unknown>;
  /** UTC ISO-8601 with milliseconds. */
  at: string;
}

/** Appends a `checked` event. A check is never written twice, so a skipped insert is an error. */
export async function insertCheckedEvent(tenantId: string, input: CheckedEventInput): Promise<LedgerEvent> {
  const id = randomUUID();
  const written = await insertEvent(tenantId, {
    id,
    tinId: input.tinId,
    kind: 'checked',
    address: input.address,
    chain: input.chain,
    answer: input.answer,
    registry: input.registry,
    status: input.status,
    keyId: input.keyId,
    sourceIp: input.sourceIp,
    tx: null,
    detail: input.detail,
    at: input.at,
  });
  if (!written) throw new Error('agent_events: the check was not written');
  return {
    id,
    tinId: input.tinId,
    kind: 'checked',
    at: input.at,
    address: input.address,
    chain: input.chain,
    answer: input.answer,
    registry: input.registry,
    status: input.status,
    keyId: input.keyId,
    sourceIp: input.sourceIp,
    tx: null,
    detail: input.detail,
  };
}

/**
 * How many checks the agent has had written to its ledger since `sinceIso` (UTC ISO-8601 with
 * milliseconds). Only `checked` events count: the transfers the chain watcher writes are not what a
 * looping key can fill. Used by the daily limit on recorded checks (./entitlements.ts).
 */
export async function countCheckedSince(tenantId: string, tinId: string, sinceIso: string): Promise<number> {
  await ensureAgentEventsTable();
  const r = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM agent_events WHERE tenant_id = ? AND tin_id = ? AND kind = 'checked' AND occurred_at >= ?`,
    args: [tenantId, tinId, sinceIso],
  });
  return Number((r.rows[0] as { n?: unknown } | undefined)?.n ?? 0);
}

/**
 * When the agent's daily limit on recorded checks was reached, for the day that starts at `sinceIso`: the
 * time of the earliest check written with the limit marker (`detail.limit.reached`), or null when none was.
 * The marker is a field of the check that filled the day, so the ledger shows the moment itself and every
 * export and report that carries the ledger carries it. Looks at one day's rows of one agent only.
 */
export async function limitMarkerSince(tenantId: string, tinId: string, sinceIso: string): Promise<string | null> {
  await ensureAgentEventsTable();
  const r = await db.execute({
    sql: `SELECT occurred_at FROM agent_events
          WHERE tenant_id = ? AND tin_id = ? AND kind = 'checked' AND occurred_at >= ? AND detail_json LIKE ?
          ORDER BY occurred_at ASC, id ASC LIMIT 1`,
    args: [tenantId, tinId, sinceIso, `%"limit":{"reached":true%`],
  });
  const at = (r.rows[0] as { occurred_at?: unknown } | undefined)?.occurred_at;
  return typeof at === 'string' ? at : null;
}

/**
 * The id of the event for one movement of funds: the same tenant, tin, chain, transaction hash and
 * leg always give the same id, and nothing else does. A hash of those parts, shaped like a UUID so
 * it fits the ledger's cursor. Hashing the tenant in keeps ids from ever being shared across accounts.
 */
export function transactionEventId(tenantId: string, tinId: string, chain: string, hash: string, leg: string): string {
  const hex = createHash('sha256').update(['agent-event', tenantId, tinId, chain, hash, leg].join('\u0000')).digest('hex');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export interface TransactionEventInput {
  tinId: string;
  /** The other side of the transfer: a registered destination, or any address the wallet paid or was paid by. */
  address: string;
  chain: VaultChain;
  /** What the tin's registry says about the other side at the moment of writing: `none` when it is not registered. */
  registry: RegistryVerdict;
  /** The leg of the transaction this event stands for (see transfers.ts); with the hash, it identifies the movement. */
  leg: string;
  /** The verify-status inherited from the check that came before (`unknown` when none did). */
  answer: VaultAnswer;
  /** The public status that check answered, or null. */
  status: string | null;
  tx: TransactionFacts;
  detail: Record<string, unknown>;
  /** The block's time, UTC ISO-8601 with milliseconds. */
  at: string;
}

/**
 * Appends a `transaction` event unless this movement is already in the ledger. `inserted` is false
 * when it was, so reading the chain again adds nothing. The registry verdict is the one at the
 * moment of writing (./watcher.ts looks the other side up in the tin's registry); it is not
 * revised when the registry changes later, so the Record shows what the Vault knew when it wrote.
 */
export async function insertTransactionEvent(
  tenantId: string,
  input: TransactionEventInput,
): Promise<{ id: string; inserted: boolean }> {
  const id = transactionEventId(tenantId, input.tinId, input.chain, input.tx.hash, input.leg);
  const inserted = await insertEvent(tenantId, {
    id,
    tinId: input.tinId,
    kind: 'transaction',
    address: input.address,
    chain: input.chain,
    answer: input.answer,
    registry: input.registry,
    status: input.status,
    keyId: null,
    sourceIp: null,
    tx: input.tx,
    detail: { ...input.detail, leg: input.leg },
    at: input.at,
  });
  return { id, inserted };
}

/** True when the ledger of this account already holds an event with this id (see transactionEventId). */
export async function transactionEventExists(tenantId: string, id: string): Promise<boolean> {
  await ensureAgentEventsTable();
  const r = await db.execute({
    sql: `SELECT id FROM agent_events WHERE id = ? AND tenant_id = ? LIMIT 1`,
    args: [id, tenantId],
  });
  return r.rows.length > 0;
}

/** True when this tin has already been asked about this exact address (the history the answer rests on). */
export async function hasPriorCheck(tenantId: string, tinId: string, address: string): Promise<boolean> {
  await ensureAgentEventsTable();
  const r = await db.execute({
    sql: `SELECT id FROM agent_events WHERE tenant_id = ? AND tin_id = ? AND kind = 'checked' AND address = ? LIMIT 1`,
    args: [tenantId, tinId, address],
  });
  return r.rows.length > 0;
}

/** A check as the link needs it: when it was answered, what it answered, and who asked. */
export interface CheckForLink {
  id: string;
  at: string;
  answer: VaultAnswer;
  status: string | null;
  keyId: string | null;
}

/**
 * The checks of this tin about this address answered between `fromIso` and `toIso` (inclusive),
 * newest first. `limit` bounds the read: the link only needs the latest few.
 */
export async function listChecksForLink(
  tenantId: string,
  tinId: string,
  address: string,
  range: { fromIso: string; toIso: string; limit: number },
): Promise<CheckForLink[]> {
  await ensureAgentEventsTable();
  const r = await db.execute({
    sql: `SELECT id, occurred_at, answer, status, key_id FROM agent_events
          WHERE tenant_id = ? AND tin_id = ? AND kind = 'checked' AND address = ? AND occurred_at >= ? AND occurred_at <= ?
          ORDER BY occurred_at DESC, id DESC LIMIT ?`,
    args: [tenantId, tinId, address, range.fromIso, range.toIso, range.limit],
  });
  const out: CheckForLink[] = [];
  for (const row of r.rows as any[]) {
    const answer = oneOf(VAULT_ANSWERS, row.answer);
    if (!answer) continue; // a check without a recognizable answer cannot stamp anything
    out.push({ id: String(row.id), at: String(row.occurred_at), answer, status: text(row.status), keyId: text(row.key_id) });
  }
  return out;
}

// ── Reading ──────────────────────────────────────────────────────────────────

const CURSOR = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([0-9a-f-]{36})$/;

/** An opaque cursor for "events older than this one". */
export const cursorOf = (e: { at: string; id: string }): string => `${e.at}|${e.id}`;

/** The time and id inside a cursor, or null when the text is not one. */
export function parseCursor(raw: unknown): { at: string; id: string } | null {
  const m = typeof raw === 'string' ? CURSOR.exec(raw) : null;
  return m ? { at: m[1], id: m[2] } : null;
}

/** The one narrowing a ledger page can ask for: the transfers whose other side was not on the agent's list when they were written. */
export type LedgerFilter = 'unregistered';

/**
 * One page of a tin's events, newest first. `limit` is trusted to be a small positive integer (vault.ts
 * clamps it). With `filter: 'unregistered'` the page holds only `transaction` events whose registry
 * verdict is `none`; the cursor (`before`, `next`) works the same way inside that narrower list.
 */
export async function listEvents(
  tenantId: string,
  tinId: string,
  opts: { limit: number; before?: { at: string; id: string } | null; filter?: LedgerFilter | null },
): Promise<{ events: LedgerEvent[]; next: string | null }> {
  await ensureAgentEventsTable();
  const args: Array<string | number> = [tenantId, tinId];
  const narrow = opts.filter === 'unregistered' ? ` AND kind = 'transaction' AND registry = 'none'` : '';
  let after = '';
  if (opts.before) {
    after = ` AND (occurred_at < ? OR (occurred_at = ? AND id < ?))`;
    args.push(opts.before.at, opts.before.at, opts.before.id);
  }
  args.push(opts.limit + 1);
  const r = await db.execute({
    sql: `SELECT ${EVENT_COLUMNS} FROM agent_events WHERE tenant_id = ? AND tin_id = ?${narrow}${after} ORDER BY occurred_at DESC, id DESC LIMIT ?`,
    args,
  });
  const rows = r.rows.map(eventFrom);
  const page = await applyDailyPrices(rows.slice(0, opts.limit));
  return { events: page, next: rows.length > opts.limit && page.length ? cursorOf(page[page.length - 1]) : null };
}

// ── The live feed reads the ledger in the order it was WRITTEN ───────────────

/** The index the feed reads by. Migration 0055 holds the same statement. */
export const AGENT_EVENTS_FEED_INDEX = 'agent_events_tenant_written';

/**
 * Kept out of AGENT_EVENTS_DDL on purpose: that list is migration 0051 word for word (a guard test holds
 * the two together), and 0051 has already run. The feed's index is its own migration, 0055.
 */
export const AGENT_EVENTS_FEED_DDL: readonly string[] = [
  `CREATE INDEX IF NOT EXISTS ${AGENT_EVENTS_FEED_INDEX} ON agent_events (tenant_id, created_at, id)`,
];

/** After a failed attempt the next one waits this long: a lock that stays busy must not cost every poll a two-second wait. */
export const FEED_INDEX_RETRY_MS = 5 * 60_000;

/**
 * A function that makes sure one index on agent_events exists, the careful way (see ensureFeedIndex for
 * why): it looks first and takes no lock when the index is there; when it is missing it builds it in a
 * transaction that waits at most two seconds for the table's lock. It never throws. A failed attempt is
 * logged by name and code as "<what> not ensured", and the next one waits FEED_INDEX_RETRY_MS.
 */
function lazyIndex(indexName: string, ddl: readonly string[], what: string): () => Promise<void> {
  let promise: Promise<void> | null = null;
  let retryAt = 0;
  return () => {
    if (promise) return promise;
    if (Date.now() < retryAt) return Promise.resolve();
    const attempt: Promise<void> = (async () => {
      const have = await db.execute({ sql: `SELECT 1 AS present FROM pg_indexes WHERE schemaname = current_schema() AND indexname = ?`, args: [indexName] });
      if (have.rows.length) return;
      await db.batch([{ sql: `SET LOCAL lock_timeout = '2s'`, args: [] }, ...ddl.map((sql) => ({ sql, args: [] }))], 'write');
    })().catch((err) => {
      const e = err as { name?: unknown; code?: unknown } | null;
      console.error(`[agent-vault] ${what} not ensured`, { name: String(e?.name ?? 'Error'), code: String(e?.code ?? '') });
      retryAt = Date.now() + FEED_INDEX_RETRY_MS;
      if (promise === attempt) promise = null;
    });
    promise = attempt;
    return attempt;
  };
}

/**
 * Makes sure the feed's index exists. Runs once per process, and only when the feed is read, never for a
 * check or a transfer being written. It never throws: the feed works without the index, only slower, and
 * a keyed check must not fail because an index could not be built.
 *
 * It looks first. When the index is there (every start after the first, and any start after migration 0055
 * was run by hand) it takes no lock and builds nothing: even CREATE INDEX IF NOT EXISTS takes a lock that
 * every writer waits behind. When it is missing it is built in a transaction that gives up after two seconds
 * of waiting for that lock. Note what the timeout does not bound: once the lock is held, the build itself
 * holds off the table's writers for as long as it takes, which on a ledger of millions of rows is long. That
 * is what the migration is for: run it by hand, with the build you choose, before the ledger is large.
 * A row written while it builds waits for it, and carries the time its transaction began, so it shows after
 * the build with a stamp older than the moment it shows: a Live page open at that moment may not show it
 * (the ledger, the agent's page and the reports have it). Another reason to run the migration first.
 * A failed attempt is logged by name and code, and the next one waits FEED_INDEX_RETRY_MS.
 */
export const ensureFeedIndex: () => Promise<void> = lazyIndex(AGENT_EVENTS_FEED_INDEX, AGENT_EVENTS_FEED_DDL, 'feed index');

// ── One wallet's transfers, one direction at a time ──────────────────────────

/** The index the wallet windows read by. Migration 0069 holds the same statement. */
export const AGENT_EVENTS_WALLET_INDEX = 'agent_events_wallet_transfers';

/**
 * Kept out of AGENT_EVENTS_DDL for the same reason as the feed's index: that list is migration 0051 word
 * for word. Built only when a wallet window is read, the careful way (lazyIndex); run migration 0069 by
 * hand before the ledger is large.
 */
export const AGENT_EVENTS_WALLET_DDL: readonly string[] = [
  `CREATE INDEX IF NOT EXISTS ${AGENT_EVENTS_WALLET_INDEX} ON agent_events (tenant_id, tin_id, wallet, direction, occurred_at, id) WHERE kind = 'transaction'`,
];

/** Makes sure the wallet windows' index exists. Never throws: the windows work without it, only slower. */
export const ensureWalletIndex: () => Promise<void> = lazyIndex(AGENT_EVENTS_WALLET_INDEX, AGENT_EVENTS_WALLET_DDL, 'wallet index');

/** Which way a transfer went for the agent's wallet: `in` reached it (received), `out` left it (sent). */
export type TransferDirection = 'in' | 'out';

/**
 * One page of the transfers of one of the agent's own wallets in one direction, newest first: what a
 * wallet window shows (src/components/agentics/WalletWindows.tsx). `wallet` is the wallet's stored
 * address (lowercase, as the watcher writes it) and `chain` its chain, so the same address on two chains
 * is two wallets. `limit` is trusted to be a small positive integer (vault.ts clamps it). The cursor
 * works as listEvents' does. Day prices are laid over the page as on every other read.
 */
export async function listWalletTransfers(
  tenantId: string,
  tinId: string,
  opts: { chain: string; wallet: string; direction: TransferDirection; limit: number; before?: { at: string; id: string } | null },
): Promise<{ events: LedgerEvent[]; next: string | null }> {
  await ensureAgentEventsTable();
  await ensureWalletIndex();
  const args: Array<string | number> = [tenantId, tinId, storedCase(opts.wallet), opts.direction, opts.chain];
  let after = '';
  if (opts.before) {
    after = ` AND (occurred_at < ? OR (occurred_at = ? AND id < ?))`;
    args.push(opts.before.at, opts.before.at, opts.before.id);
  }
  args.push(opts.limit + 1);
  const r = await db.execute({
    sql: `SELECT ${EVENT_COLUMNS} FROM agent_events WHERE tenant_id = ? AND tin_id = ? AND kind = 'transaction' AND wallet = ? AND direction = ? AND chain = ?${after} ORDER BY occurred_at DESC, id DESC LIMIT ?`,
    args,
  });
  const rows = r.rows.map(eventFrom);
  const page = await applyDailyPrices(rows.slice(0, opts.limit));
  return { events: page, next: rows.length > opts.limit && page.length ? cursorOf(page[page.length - 1]) : null };
}

/**
 * An event with the moment the Vault wrote it. `at` is when it happened: a check is written the moment it
 * is asked, but a transfer is written minutes after its block (the watcher reads only blocks old enough to
 * keep), so a feed that followed `at` would never see a transfer. `writtenAt` is the table's own created_at,
 * UTC to the second ("YYYY-MM-DD HH:MM:SS").
 */
export interface WrittenEvent extends LedgerEvent {
  writtenAt: string;
}

const WRITTEN_COLUMNS = `${EVENT_COLUMNS}, created_at`;
const writtenFrom = (r: any): WrittenEvent => ({ ...eventFrom(r), writtenAt: String(r.created_at) });

/** The newest events written for an account (for one agent when `tinId` is given), oldest first. */
export async function latestEventsWritten(tenantId: string, opts: { limit: number; tinId?: string | null }): Promise<WrittenEvent[]> {
  await ensureAgentEventsTable();
  await ensureFeedIndex();
  const args: Array<string | number> = [tenantId];
  let tin = '';
  if (opts.tinId) {
    tin = ' AND tin_id = ?';
    args.push(opts.tinId);
  }
  args.push(opts.limit);
  const r = await db.execute({
    sql: `SELECT ${WRITTEN_COLUMNS} FROM agent_events WHERE tenant_id = ?${tin} ORDER BY created_at DESC, id DESC LIMIT ?`,
    args,
  });
  return applyDailyPrices(r.rows.map(writtenFrom).reverse());
}

/**
 * Events written at or after `writtenAt`, oldest first, at most `limit` (`more` says there are others). The
 * bound is inclusive: created_at has one-second resolution, so an event written a moment after a reader saw
 * the second's others would otherwise be missed. The reader de-duplicates by id.
 */
export async function eventsWrittenSince(
  tenantId: string,
  opts: { writtenAt: string; limit: number; tinId?: string | null },
): Promise<{ events: WrittenEvent[]; more: boolean }> {
  await ensureAgentEventsTable();
  await ensureFeedIndex();
  const args: Array<string | number> = [tenantId, opts.writtenAt];
  let tin = '';
  if (opts.tinId) {
    tin = ' AND tin_id = ?';
    args.push(opts.tinId);
  }
  args.push(opts.limit + 1);
  const r = await db.execute({
    sql: `SELECT ${WRITTEN_COLUMNS} FROM agent_events WHERE tenant_id = ? AND created_at >= ?${tin} ORDER BY created_at ASC, id ASC LIMIT ?`,
    args,
  });
  const rows = r.rows.map(writtenFrom);
  return { events: await applyDailyPrices(rows.slice(0, opts.limit)), more: rows.length > opts.limit };
}

/** Events written strictly after the (writtenAt, id) position, oldest first: the next page of a backlog. */
export async function eventsWrittenAfter(
  tenantId: string,
  opts: { writtenAt: string; id: string; limit: number; tinId?: string | null },
): Promise<{ events: WrittenEvent[]; more: boolean }> {
  await ensureAgentEventsTable();
  await ensureFeedIndex();
  const args: Array<string | number> = [tenantId, opts.writtenAt, opts.writtenAt, opts.id];
  // created_at >= W AND (created_at > W OR id > I) is exactly "after (W, I)": a row in W's own second needs a larger id.
  let tin = '';
  if (opts.tinId) {
    tin = ' AND tin_id = ?';
    args.push(opts.tinId);
  }
  args.push(opts.limit + 1);
  const r = await db.execute({
    // `created_at >= ?` first, on purpose: it is the part the index can range over. Without it the OR below can only be a
    // filter, and a page late in a long ledger reads every row before it (measured: 21,600 rows read to return 101).
    sql: `SELECT ${WRITTEN_COLUMNS} FROM agent_events WHERE tenant_id = ? AND created_at >= ? AND (created_at > ? OR id > ?)${tin} ORDER BY created_at ASC, id ASC LIMIT ?`,
    args,
  });
  const rows = r.rows.map(writtenFrom);
  return { events: await applyDailyPrices(rows.slice(0, opts.limit)), more: rows.length > opts.limit };
}

/** When the newest event of one kind happened on a tin (UTC ISO-8601), or null when it has none. */
export async function latestEventTime(tenantId: string, tinId: string, kind: EventKind): Promise<string | null> {
  await ensureAgentEventsTable();
  const r = await db.execute({
    sql: `SELECT occurred_at FROM agent_events WHERE tenant_id = ? AND tin_id = ? AND kind = ? ORDER BY occurred_at DESC, id DESC LIMIT 1`,
    args: [tenantId, tinId, kind],
  });
  return r.rows.length ? String((r.rows[0] as any).occurred_at) : null;
}

// ── Totals ───────────────────────────────────────────────────────────────────

/** What a tin's recorded transfers add up to. Raw value in and out, nothing netted, no price after the fact. */
export interface TinTotals {
  transactions: number;
  /** Value that reached the agent's wallet, from any address. */
  bought: SideTotal;
  /** Value that left the agent's wallet, to any address. */
  sold: SideTotal;
}

const TOTALS_PAGE = 1000;

/** Adds up every `transaction` event of one tin, oldest first, a page at a time. Dollar amounts are summed as whole micro-dollars so the sum is exact. */
export async function sumTransactions(tenantId: string, tinId: string): Promise<TinTotals> {
  await ensureAgentEventsTable();
  const sides = { in: emptySums(), out: emptySums() };
  let afterAt = '';
  let afterId = '';
  for (;;) {
    const r = await db.execute({
      sql: `SELECT id, occurred_at, direction, usd_value, amount, detail_json FROM agent_events
            WHERE tenant_id = ? AND tin_id = ? AND kind = 'transaction' AND (occurred_at > ? OR (occurred_at = ? AND id > ?))
            ORDER BY occurred_at ASC, id ASC LIMIT ?`,
      args: [tenantId, tinId, afterAt, afterAt, afterId, TOTALS_PAGE],
    });
    const rows = r.rows as any[];
    // A transfer recorded with its price pending counts with the day's price once it is in (./dailyPrices.ts).
    const priced = await applyDailyPrices(rows.map((row) => ({ tx: { amount: String(row.amount ?? ''), usd: num(row.usd_value) }, detail: parseDetail(row.detail_json), direction: row.direction })));
    for (const p of priced) addTransfer(p.direction === 'out' ? sides.out : sides.in, p.tx.usd);
    if (rows.length < TOTALS_PAGE) break;
    const last = rows[rows.length - 1];
    const nextAt = String(last.occurred_at);
    const nextId = String(last.id);
    if (nextAt === afterAt && nextId === afterId) break; // the page did not move; never loop
    afterAt = nextAt;
    afterId = nextId;
  }
  return { transactions: sides.in.count + sides.out.count, bought: toSideTotal(sides.in), sold: toSideTotal(sides.out) };
}

// ── Reading a period ─────────────────────────────────────────────────────────

/** Rows per page when a period is read. */
export const PERIOD_PAGE = 1000;

/**
 * Hands every event of one tin that happened in [fromIso, toIso) to `onEvent`, oldest first, a
 * page at a time, so a busy day never sits in memory whole. Both bounds are UTC ISO-8601 with
 * milliseconds, the form `occurred_at` is stored in, so a plain string comparison is a time
 * comparison. The end is exclusive: an event stamped at the stroke of midnight belongs to the day
 * that begins there. Returns how many events it read.
 *
 * `direction` narrows the read to the transfers that went that way (on the transfers index); an
 * `onEvent` that returns false ends the read after that event.
 */
export async function readEventsInRange(
  tenantId: string,
  tinId: string,
  range: { fromIso: string; toIso: string },
  onEvent: (event: LedgerEvent) => unknown,
  opts: { pageSize?: number; direction?: TransferDirection } = {},
): Promise<number> {
  await ensureAgentEventsTable();
  const pageSize = opts.pageSize ?? PERIOD_PAGE;
  const only = opts.direction ? ` AND kind = 'transaction' AND direction = ?` : '';
  let afterAt = '';
  let afterId = '';
  let read = 0;
  for (;;) {
    const r = await db.execute({
      sql: `SELECT ${EVENT_COLUMNS} FROM agent_events
            WHERE tenant_id = ? AND tin_id = ? AND occurred_at >= ? AND occurred_at < ?${only} AND (occurred_at > ? OR (occurred_at = ? AND id > ?))
            ORDER BY occurred_at ASC, id ASC LIMIT ?`,
      args: [tenantId, tinId, range.fromIso, range.toIso, ...(opts.direction ? [opts.direction] : []), afterAt, afterAt, afterId, pageSize],
    });
    const rows = r.rows as any[];
    for (const event of await applyDailyPrices(rows.map(eventFrom))) {
      read += 1;
      if (onEvent(event) === false) return read;
    }
    if (rows.length < pageSize) break;
    const last = rows[rows.length - 1];
    const nextAt = String(last.occurred_at);
    const nextId = String(last.id);
    if (nextAt === afterAt && nextId === afterId) break; // the page did not move; never loop
    afterAt = nextAt;
    afterId = nextId;
  }
  return read;
}

/** How many events this tin has in [fromIso, toIso): what an export asks before it reads anything, so a range that is too large is refused cheaply. */
export async function countEventsInRange(tenantId: string, tinId: string, range: { fromIso: string; toIso: string }): Promise<number> {
  await ensureAgentEventsTable();
  const r = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM agent_events WHERE tenant_id = ? AND tin_id = ? AND occurred_at >= ? AND occurred_at < ?`,
    args: [tenantId, tinId, range.fromIso, range.toIso],
  });
  return Number((r.rows[0] as any)?.n ?? 0);
}

/**
 * How many unmatched payments one agent made to one address (./counterparty.ts isUnmatched): transfers out,
 * marked unmatched, made at or after `fromIso`, and, when `afterWritten` is given, written after that moment
 * (UTC "YYYY-MM-DD HH:MM:SS", the form created_at is stored in). What the unmatched-payment email counts
 * (./alerts.ts). On the tin and address index.
 */
export async function countUnmatchedPayments(tenantId: string, tinId: string, address: string, opts: { fromIso: string; afterWritten: string | null }): Promise<number> {
  await ensureAgentEventsTable();
  const written = opts.afterWritten ? ` AND created_at > ?` : '';
  const r = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM agent_events
          WHERE tenant_id = ? AND tin_id = ? AND address = ? AND occurred_at >= ? AND kind = 'transaction' AND direction = 'out' AND detail_json LIKE ?${written}`,
    args: [tenantId, tinId, address, opts.fromIso, '%"unmatched":true%', ...(opts.afterWritten ? [opts.afterWritten] : [])],
  });
  return Number((r.rows[0] as any)?.n ?? 0);
}

/** True when this tin has at least one event in [fromIso, toIso): the cheap question a daily job asks before it reads a whole day. */
export async function hasEventsInRange(tenantId: string, tinId: string, range: { fromIso: string; toIso: string }): Promise<boolean> {
  await ensureAgentEventsTable();
  const r = await db.execute({
    sql: `SELECT id FROM agent_events WHERE tenant_id = ? AND tin_id = ? AND occurred_at >= ? AND occurred_at < ? LIMIT 1`,
    args: [tenantId, tinId, range.fromIso, range.toIso],
  });
  return r.rows.length > 0;
}
