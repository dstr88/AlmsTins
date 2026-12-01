/**
 * The shared Bitcoin timestamp component's database side: find the records that need a stamp or
 * a confirmation, read and write a record's receipt, and keep the attempt bookkeeping, for any
 * product that describes its record kinds as an AnchorSource.
 *
 * One copy of these rules for every product: kinds take turns, tenants take turns and are capped
 * per run, oldest first, and a record the cron has asked about rotates to the back. Each product
 * keeps its own kinds, its own tables and its own attempts table; this module names none of them.
 *
 * Server-only. Table and column names are interpolated into SQL from a product's constant
 * AnchorTable entries only, never from a request. Every read and write of a record is scoped by
 * tenant_id.
 */
import { db } from '@/lib/db';
import { CONFIRMED_RECEIPT, receiptAnchoredAt, takeTurns, type AnchorTable } from '../anchorTable';

export interface AnchorSource<K extends string> {
  /** Each kind's table and columns. */
  readonly kinds: Readonly<Record<K, AnchorTable>>;
  /** Kinds in the order their scans take turns. */
  readonly order: readonly K[];
  /** The product's attempt bookkeeping table: (kind, record_id, last_attempt_at, attempts). */
  readonly attemptsTable: string;
  /** Creates the product's tables (idempotent). Runs before every read or write here. */
  ensure(): Promise<void>;
  /** False while a kind's columns are not usable yet (a column added at runtime). */
  ready(kind: K): boolean;
}

export interface PendingAnchor<K extends string = string> { kind: K; id: string; tenantId: string; anchorJson: string }
export interface UnanchoredRecord<K extends string = string> { kind: K; id: string; tenantId: string }

/** Rows one kind's pending scan may return: enough to fill a whole run if no other kind has work. */
const scanLimit = (limit: number) => Math.max(1, Math.min(500, Math.floor(limit) || 1));

/** How many unstamped rows of one kind the stamp batch looks at, so tenants beyond the first few
 *  rows still get their turn. */
const UNANCHORED_SCAN = 500;

const nowUtc = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

/** A record's digest and current receipt, scoped to its tenant; null when not found, not this
 *  tenant's, or with nothing to stamp yet. */
export async function readRecordForAnchor<K extends string>(
  source: AnchorSource<K>, tenantId: string, kind: K, id: string,
): Promise<{ digest: string; anchorJson: string | null } | null> {
  await source.ensure();
  if (!Object.prototype.hasOwnProperty.call(source.kinds, kind) || !source.ready(kind)) return null;
  const { table, digestColumn, anchorColumn } = source.kinds[kind];
  const r = await db.execute({
    sql: `SELECT ${digestColumn} AS digest, ${anchorColumn} AS anchor_json FROM ${table} WHERE id = ? AND tenant_id = ? LIMIT 1`,
    args: [String(id || '').trim(), tenantId],
  });
  if (!r.rows.length) return null;
  const row = r.rows[0] as any;
  if (row.digest == null) return null;
  return { digest: String(row.digest), anchorJson: row.anchor_json != null ? String(row.anchor_json) : null };
}

/** Store a record's receipt, scoped to its tenant. */
export async function writeRecordAnchor<K extends string>(
  source: AnchorSource<K>, tenantId: string, kind: K, id: string, anchorJson: string,
): Promise<void> {
  await source.ensure();
  if (!Object.prototype.hasOwnProperty.call(source.kinds, kind) || !source.ready(kind)) return;
  const { table, digestColumn, anchorColumn } = source.kinds[kind];
  await db.execute({
    sql: `UPDATE ${table} SET ${anchorColumn} = ? WHERE id = ? AND tenant_id = ? AND ${digestColumn} IS NOT NULL`,
    args: [anchorJson, String(id || '').trim(), tenantId],
  });
}

/**
 * Every still-pending receipt across the source's kinds (cross-tenant maintenance): a receipt is
 * stored but Bitcoin has not confirmed it yet. Kinds take turns filling the run; within a kind,
 * records asked about least recently come first, and records never asked about first of all,
 * newest first.
 */
export async function listPending<K extends string>(source: AnchorSource<K>, limit = 100): Promise<PendingAnchor<K>[]> {
  await source.ensure();
  const perKind: PendingAnchor<K>[][] = [];
  for (const kind of source.order) {
    if (!source.ready(kind)) continue;
    const { table, anchorColumn } = source.kinds[kind];
    const r = await db.execute({
      sql: `SELECT t.id, t.tenant_id, t.${anchorColumn} AS anchor_json
            FROM ${table} t
            LEFT JOIN ${source.attemptsTable} a ON a.record_id = t.id AND a.kind = ?
            WHERE t.${anchorColumn} IS NOT NULL AND t.${anchorColumn} NOT LIKE ?
            ORDER BY a.last_attempt_at ASC NULLS FIRST, t.created_at DESC
            LIMIT ${scanLimit(limit)}`,
      args: [kind, CONFIRMED_RECEIPT],
    });
    const rows: PendingAnchor<K>[] = [];
    for (const row of r.rows as any[]) {
      const aj = String(row.anchor_json);
      if (receiptAnchoredAt(aj)) continue; // already confirmed: nothing to pull
      rows.push({ kind, id: String(row.id), tenantId: String(row.tenant_id), anchorJson: aj });
    }
    perKind.push(rows);
  }
  return takeTurns(perKind, limit);
}

/**
 * Records of the source's cron-stamped kinds that have a digest and a written-at time but no
 * receipt, for the cron to stamp in a batch. Fair by tenant: every tenant with work gets one
 * record before any gets a second, and none gets more than `perTenant`. Within a tenant the kinds
 * take turns. Oldest first; a record already asked about rotates behind those never asked about.
 */
export async function listUnanchored<K extends string>(
  source: AnchorSource<K>, limit = 20, perTenant = 10,
): Promise<UnanchoredRecord<K>[]> {
  await source.ensure();
  const perKind: UnanchoredRecord<K>[][] = [];
  for (const kind of source.order) {
    const spec = source.kinds[kind];
    if (!spec.cronStamps || !source.ready(kind)) continue;
    const r = await db.execute({
      sql: `SELECT t.id, t.tenant_id
            FROM ${spec.table} t
            LEFT JOIN ${source.attemptsTable} a ON a.record_id = t.id AND a.kind = ?
            WHERE t.${spec.anchorColumn} IS NULL AND t.${spec.digestColumn} IS NOT NULL
              AND t.${spec.writtenAtColumn} IS NOT NULL
            ORDER BY a.last_attempt_at ASC NULLS FIRST, t.${spec.writtenAtColumn} ASC
            LIMIT ${UNANCHORED_SCAN}`,
      args: [kind],
    });
    perKind.push((r.rows as any[]).map((row) => ({ kind, id: String(row.id), tenantId: String(row.tenant_id) })));
  }
  // Kinds take turns, then each tenant's share is capped and the tenants take turns, in the order
  // their first record came up.
  const cap = Math.max(1, Math.floor(perTenant) || 1);
  const byTenant = new Map<string, UnanchoredRecord<K>[]>();
  for (const rec of takeTurns(perKind, Number.MAX_SAFE_INTEGER)) {
    const mine = byTenant.get(rec.tenantId) ?? [];
    if (!byTenant.has(rec.tenantId)) byTenant.set(rec.tenantId, mine);
    if (mine.length < cap) mine.push(rec);
  }
  return takeTurns([...byTenant.values()], limit);
}

/** Note that the cron just asked about a record, so it rotates to the back of the next scan.
 *  Bookkeeping only, keyed by kind and record ID (no tenant data); never throws. */
export async function noteAttempt<K extends string>(source: AnchorSource<K>, kind: K, id: string): Promise<void> {
  try {
    await source.ensure();
    await db.execute({
      sql: `INSERT INTO ${source.attemptsTable} (kind, record_id, last_attempt_at, attempts)
            VALUES (?, ?, ?, 1)
            ON CONFLICT (kind, record_id) DO UPDATE
            SET last_attempt_at = excluded.last_attempt_at, attempts = ${source.attemptsTable}.attempts + 1`,
      args: [kind, String(id), nowUtc()],
    });
  } catch { /* bookkeeping only */ }
}

/** Forget a record's attempts once its timestamp is stamped or confirmed. Never throws. */
export async function clearAttempts<K extends string>(source: AnchorSource<K>, kind: K, id: string): Promise<void> {
  try {
    await source.ensure();
    await db.execute({
      sql: `DELETE FROM ${source.attemptsTable} WHERE kind = ? AND record_id = ?`,
      args: [kind, String(id)],
    });
  } catch { /* bookkeeping only */ }
}
