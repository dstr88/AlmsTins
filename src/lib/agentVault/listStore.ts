/**
 * Storage for the record of changes to an agent's approved list (./listRules.ts). SQL only.
 *
 * The record only gains lines. This module holds the one INSERT that writes it and no statement that
 * changes or removes a line, and nothing else in the app does either (tests/agentics/guards.test.ts).
 * A mistake is put right with another line. The lines go when the whole account is deleted
 * (src/lib/accountDeleteTables.ts).
 *
 * A line is never written on its own. `listLine` is a statement for the same transaction as the change
 * it records (./store.ts), and it copies the address from the registry row it is about, so when the
 * change did not happen there is no row to copy and no line is written, and when the line cannot be
 * written the change is undone with it.
 *
 * Addresses listed or removed before this record existed have no line. `listUnrecorded` gives them from
 * the registry's own dates, marked as such: who did it and why were not kept.
 *
 * Every statement names tenant_id and there is no JOIN. The schema is created lazily, the house
 * pattern, and mirrored in migrations-pg/0098_agent_list_changes.sql (the guard test keeps the two
 * equal). The row-level policy is src/scripts/sql/20261219_agent_list_changes.sql.
 */
import { createHash } from 'node:crypto';
import { db } from '@/lib/db';
import type { Actor } from '@/lib/settingChanges/server/store';
import { parseListChain, type VaultListChain } from './addresses';
import { confirmationOf, LIST_CHANGES, LIST_SOURCES, type Confirmation, type ListChange, type ListSource } from './listRules';
import { parseReadout, type TrustReadout } from './trustPolicy';

export const AGENT_LIST_CHANGES_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS agent_list_changes (
    id                 TEXT NOT NULL PRIMARY KEY,
    tenant_id          TEXT NOT NULL,
    tin_id             TEXT NOT NULL,
    happened_at        TEXT NOT NULL,
    change             TEXT NOT NULL CHECK (change IN ('added', 'removed', 'changed', 'flagged')),
    source             TEXT NOT NULL CHECK (source IN ('list', 'agent_removed', 'agent_check')),
    chain              TEXT NOT NULL,
    old_destination_id TEXT,
    old_address        TEXT,
    new_destination_id TEXT,
    new_address        TEXT,
    label              TEXT,
    actor_user_id      TEXT,
    actor_email        TEXT,
    confirmed_by       TEXT CHECK (confirmed_by IN ('call', 'in_person', 'payment_or_signature', 'document', 'not_confirmed')),
    reason             TEXT,
    checks_json        TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS agent_list_changes_tin ON agent_list_changes (tenant_id, tin_id, happened_at, id)`,
];

let ensurePromise: Promise<void> | null = null;

/** Creates the table if it is missing. Runs once per process; a failed run is retried by the next call. */
export function ensureListChanges(): Promise<void> {
  if (!ensurePromise) {
    const run = (async () => {
      for (const sql of AGENT_LIST_CHANGES_DDL) await db.execute({ sql, args: [] });
    })();
    ensurePromise = run;
    run.catch(() => {
      if (ensurePromise === run) ensurePromise = null;
    });
  }
  return ensurePromise;
}

/** When no sign-in could be read. The change still has its line, which says so. */
export const NOBODY: Actor = { userId: null, email: null };

/** What a person gave with a change to the list: their sign-in, and the reason if they wrote one. */
export interface ListNote {
  by: Actor;
  reason?: string | null;
}

type Stmt = { sql: string; args: Array<string | null> };

/** The registry rows a line is written for: exactly the ones the statement beside it changes. */
export type LineRows =
  /** One live registered address. */
  | { id: string }
  /** One live registered address that is not flagged yet, so a flag is recorded once. */
  | { unflaggedId: string }
  /** Every live registered address of one agent: a line for each. */
  | { tinId: string };

export interface LineFacts {
  change: ListChange;
  source: ListSource;
  by: Actor;
  reason?: string | null;
  confirmedBy?: Confirmation | null;
  checks?: TrustReadout | null;
  /** For a change of address: the row it replaces. The line is then written for the new row. */
  replaces?: { id: string; address: string };
}

/**
 * The statement that writes the line (or, for an agent, the lines) of one change. It belongs in the
 * change's own batch: after the INSERT of a new row, before the UPDATE that removes or flags one. The
 * chain, the address and the label come from the registry row itself.
 */
export function listLine(tenantId: string, rows: LineRows, facts: LineFacts): Stmt {
  // The row's own address is the one that came off for a removal, and the new (or flagged) one otherwise.
  const [oldCols, newCols] = facts.change === 'removed' ? ['id, address', '?, ?'] : ['?, ?', 'id, address'];
  const [where, about] =
    'tinId' in rows
      ? [`tenant_id = ? AND tin_id = ?`, [tenantId, rows.tinId]]
      : 'unflaggedId' in rows
        ? [`id = ? AND tenant_id = ? AND trust_status <> 'flagged'`, [rows.unflaggedId, tenantId]]
        : [`id = ? AND tenant_id = ?`, [rows.id, tenantId]];
  return {
    sql: `INSERT INTO agent_list_changes (id, tenant_id, tin_id, happened_at, change, source, chain, old_destination_id, old_address, new_destination_id, new_address, label, actor_user_id, actor_email, confirmed_by, reason, checks_json)
          SELECT gen_random_uuid()::text, ?, tin_id, ?, ?, ?, chain, ${oldCols}, ${newCols}, label, ?, ?, ?, ?, ?
          FROM agent_destinations WHERE ${where} AND deleted_at IS NULL`,
    args: [
      tenantId,
      new Date().toISOString(),
      facts.change,
      facts.source,
      facts.replaces?.id ?? null,
      facts.replaces?.address ?? null,
      facts.by.userId,
      facts.by.email,
      facts.confirmedBy ?? null,
      facts.reason ?? null,
      facts.checks ? JSON.stringify(facts.checks) : null,
      ...about,
    ],
  };
}

// ── Reading ──────────────────────────────────────────────────────────────────

/** A line as the ledger shows it. The sign-in is its email; the account's own ids stay here. */
export interface ListChangeView {
  id: string;
  /** When it happened, UTC ISO-8601 with milliseconds. */
  at: string;
  kind: 'list';
  change: ListChange;
  source: ListSource;
  chain: VaultListChain | null;
  /** The address that came off the list, or null. */
  oldAddress: string | null;
  /** The address that went on the list, or the one that was flagged, or null. */
  newAddress: string | null;
  label: string | null;
  /** The sign-in behind it (its email), or null when none is on record. It names a sign-in, not a person. */
  by: string | null;
  confirmedBy: Confirmation | null;
  reason: string | null;
  /** What the checks said at that moment, when they had run by then. */
  checks: Pick<TrustReadout, 'result' | 'hits' | 'limits' | 'notRun'> | null;
  /** False for an address listed or removed before this record began: only the dates are known. */
  recorded: boolean;
}

const text = (v: unknown): string | null => (v == null ? null : String(v));
const oneOf = <T extends string>(allowed: readonly T[], v: unknown): T | null => (allowed.includes(v as T) ? (v as T) : null);

function viewFrom(r: any): ListChangeView | null {
  const change = oneOf(LIST_CHANGES, r.change);
  const source = oneOf(LIST_SOURCES, r.source);
  if (!change || !source) return null;
  const checks = parseReadout(r.checks_json);
  return {
    id: String(r.id),
    at: String(r.happened_at),
    kind: 'list',
    change,
    source,
    chain: parseListChain(r.chain),
    oldAddress: text(r.old_address),
    newAddress: text(r.new_address),
    label: text(r.label),
    by: text(r.actor_email),
    confirmedBy: confirmationOf(r.confirmed_by),
    reason: text(r.reason),
    checks: checks && { result: checks.result, hits: checks.hits, limits: checks.limits, ...(checks.notRun ? { notRun: checks.notRun } : {}) },
    recorded: true,
  };
}

const COLUMNS = `id, happened_at, change, source, chain, old_address, new_address, label, actor_email, confirmed_by, reason, checks_json`;

/** One agent's lines, newest first, at most `limit` of them, older than `before` when it is given. */
export async function listRecorded(
  tenantId: string,
  tinId: string,
  opts: { limit: number; before?: { at: string; id: string } | null },
): Promise<ListChangeView[]> {
  await ensureListChanges();
  const args: Array<string | number> = [tenantId, tinId];
  let older = '';
  if (opts.before) {
    older = ` AND (happened_at < ? OR (happened_at = ? AND id < ?))`;
    args.push(opts.before.at, opts.before.at, opts.before.id);
  }
  args.push(opts.limit);
  const r = await db.execute({
    sql: `SELECT ${COLUMNS} FROM agent_list_changes WHERE tenant_id = ? AND tin_id = ?${older} ORDER BY happened_at DESC, id DESC LIMIT ?`,
    args,
  });
  return (r.rows as any[]).map(viewFrom).filter((v): v is ListChangeView => v !== null);
}

/** A registry time ("YYYY-MM-DD HH:MM:SS", UTC) as the ledger writes one, or null when it is not a time. */
function ledgerTime(raw: unknown): string | null {
  const t = Date.parse(`${String(raw ?? '').replace(' ', 'T')}Z`);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** An id for a line nothing stored: the same every time for the same address and event, in the shape the ledger's cursor reads. */
function derivedId(change: 'added' | 'removed', destinationId: string): string {
  const h = createHash('sha256').update(`agent-list/${change}/${destinationId}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/**
 * The adds and removals of one agent that no line records, because they came before the record did.
 * Every later change has its line, so this set never grows, and it is read whole.
 */
export async function listUnrecorded(tenantId: string, tinId: string): Promise<ListChangeView[]> {
  await ensureListChanges();
  const missing = (column: 'new_destination_id' | 'old_destination_id') =>
    `NOT EXISTS (SELECT 1 FROM agent_list_changes c WHERE c.tenant_id = ? AND c.tin_id = ? AND c.${column} = d.id)`;
  const read = (column: 'new_destination_id' | 'old_destination_id', extra: string) =>
    db.execute({
      sql: `SELECT id, chain, address, label, created_at, deleted_at FROM agent_destinations d WHERE d.tenant_id = ? AND d.tin_id = ?${extra} AND ${missing(column)}`,
      args: [tenantId, tinId, tenantId, tinId],
    });
  const [adds, removals] = await Promise.all([read('new_destination_id', ''), read('old_destination_id', ' AND d.deleted_at IS NOT NULL')]);
  const view = (change: 'added' | 'removed') => (r: any): ListChangeView | null => {
    const at = ledgerTime(change === 'added' ? r.created_at : r.deleted_at);
    if (!at) return null;
    const address = String(r.address);
    return {
      id: derivedId(change, String(r.id)),
      at,
      kind: 'list',
      change,
      source: 'list',
      chain: parseListChain(r.chain),
      oldAddress: change === 'removed' ? address : null,
      newAddress: change === 'added' ? address : null,
      label: text(r.label),
      by: null,
      confirmedBy: null,
      reason: null,
      checks: null,
      recorded: false,
    };
  };
  return [...(adds.rows as any[]).map(view('added')), ...(removals.rows as any[]).map(view('removed'))].filter((v): v is ListChangeView => v !== null);
}

