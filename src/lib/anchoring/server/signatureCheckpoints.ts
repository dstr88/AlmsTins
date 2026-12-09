/**
 * The signature checkpoint's database side: find the signatures no checkpoint covers yet, seal
 * them into one stamped tree, keep each one's path, and hand a record's path back for its proof
 * file. The rules (the leaf, the tree, the check) are in ../signatureCheckpoint.ts.
 *
 * Two tables, made on first use and mirrored in migrations-pg/0087_signature_checkpoints.sql:
 *   signature_checkpoints         one row an hour at most: the root and its OpenTimestamps receipt
 *   signature_checkpoint_leaves   one row per signature: which record, which checkpoint, its path
 *
 * Neither holds tenant data. A leaf row names a record by its product tag, kind and id, the way
 * the anchor attempt tables do, and holds hashes. It is read back only for a record its caller
 * has already shown to belong to the asking tenant (the proof file routes do that first).
 *
 * Only a tree root leaves Almstins, to the OpenTimestamps calendars: no key, no identity, no
 * record. Server-only. Table and column names are interpolated from the products' constant
 * SignatureTable entries, never from a request.
 */
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { CONFIRMED_RECEIPT, receiptAnchoredAt } from '../anchorTable';
import {
  SIGNATURE_CHECKPOINT_FORMAT,
  buildCheckpointTree,
  signatureLeaf,
  type SignatureCheckpointProof,
} from '../signatureCheckpoint';
import type { SignatureSource, SignatureTable } from '../signatureSource';
import type { AnchorReceipt } from '@/lib/rwaProof/types';

export const CREATE_SIGNATURE_CHECKPOINTS = `
  CREATE TABLE IF NOT EXISTS signature_checkpoints (
    id          TEXT PRIMARY KEY,
    root        TEXT NOT NULL,
    leaf_count  INTEGER NOT NULL,
    anchor_json TEXT NOT NULL,
    created_at  TEXT NOT NULL
  )
`;
export const CREATE_SIGNATURE_CHECKPOINT_LEAVES = `
  CREATE TABLE IF NOT EXISTS signature_checkpoint_leaves (
    source        TEXT NOT NULL,
    kind          TEXT NOT NULL,
    record_id     TEXT NOT NULL,
    ref           TEXT NOT NULL,
    key_id        TEXT NOT NULL,
    leaf          TEXT NOT NULL,
    checkpoint_id TEXT NOT NULL,
    path_json     TEXT NOT NULL,
    created_at    TEXT NOT NULL,
    PRIMARY KEY (source, kind, record_id, ref)
  )
`;
export const CREATE_SIGNATURE_CHECKPOINT_LEAVES_INDEX =
  `CREATE INDEX IF NOT EXISTS signature_checkpoint_leaves_checkpoint ON signature_checkpoint_leaves (checkpoint_id)`;

/** Every statement that makes the tables, in order (migrations-pg/0087 mirrors exactly these). */
export const SIGNATURE_CHECKPOINT_DDL = [
  CREATE_SIGNATURE_CHECKPOINTS, CREATE_SIGNATURE_CHECKPOINT_LEAVES, CREATE_SIGNATURE_CHECKPOINT_LEAVES_INDEX,
] as const;

let ensured = false;
export async function ensureSignatureCheckpointTables(): Promise<void> {
  if (ensured) return;
  for (const sql of SIGNATURE_CHECKPOINT_DDL) await db.execute({ sql, args: [] });
  ensured = true;
}

/** One signature waiting for a checkpoint. */
export interface PendingSignature {
  source: string;
  kind: string;
  recordId: string;
  ref: string;
  keyId: string;
  leaf: string;
}

const nowUtc = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const clamp = (n: number, max: number) => Math.max(1, Math.min(max, Math.floor(n) || 1));

function signatureOf(table: SignatureTable, row: any): { keyId: unknown; signatureHex: unknown } | null {
  if ('jsonColumn' in table.signature) {
    try {
      const s = JSON.parse(String(row.sig_json));
      return s && typeof s === 'object' ? { keyId: s.keyId, signatureHex: s.signatureHex } : null;
    } catch {
      return null;
    }
  }
  return { keyId: row.sig_key_id, signatureHex: row.sig_hex };
}

/**
 * A source's signatures that no checkpoint covers yet, up to `limit`, in a fixed order. A row
 * whose stored signature cannot be read is counted in `unreadable` and left out; it is never
 * guessed at.
 */
export async function listUncheckpointed(
  source: SignatureSource, limit: number,
): Promise<{ signatures: PendingSignature[]; unreadable: number }> {
  await ensureSignatureCheckpointTables();
  await source.ensure();
  const signatures: PendingSignature[] = [];
  let unreadable = 0;
  for (const table of source.tables) {
    const room = limit - signatures.length;
    if (room <= 0) break;
    if (source.ready && !source.ready(table.kind)) continue;
    const sig = table.signature;
    const columns = 'jsonColumn' in sig
      ? `t.${sig.jsonColumn} AS sig_json`
      : `t.${sig.keyIdColumn} AS sig_key_id, t.${sig.signatureHexColumn} AS sig_hex`;
    const signed = 'jsonColumn' in sig
      ? `t.${sig.jsonColumn} IS NOT NULL`
      : `t.${sig.keyIdColumn} IS NOT NULL AND t.${sig.signatureHexColumn} IS NOT NULL`;
    const r = await db.execute({
      sql: `SELECT t.${table.idColumn} AS id, t.${table.refColumn} AS ref, ${columns}
            FROM ${table.table} t
            WHERE ${signed} AND t.${table.refColumn} IS NOT NULL${table.finalWhen ? ` AND ${table.finalWhen}` : ''}
              AND NOT EXISTS (
                SELECT 1 FROM signature_checkpoint_leaves l
                WHERE l.source = ? AND l.kind = ? AND l.record_id = t.${table.idColumn} AND l.ref = t.${table.refColumn}
              )
            ORDER BY t.${table.idColumn}
            LIMIT ${clamp(room, 5000)}`,
      args: [source.source, table.kind],
    });
    for (const row of r.rows as any[]) {
      const s = signatureOf(table, row);
      const leaf = s ? signatureLeaf(s.keyId, s.signatureHex) : null;
      if (!leaf) { unreadable++; continue; }
      signatures.push({
        source: source.source, kind: table.kind, recordId: String(row.id), ref: String(row.ref),
        keyId: String(s!.keyId), leaf,
      });
    }
  }
  return { signatures, unreadable };
}

export type SealResult =
  | { sealed: true; checkpointId: string; root: string; leaves: number }
  | { sealed: false; reason: 'nothing' | 'stamp_failed'; error?: string };

/**
 * Seal a set of signatures into one checkpoint: build the tree, stamp its root, then store the
 * checkpoint and every signature's path in one transaction. The stamp comes first, so a stamp
 * that fails writes nothing and the same signatures are picked up by the next run.
 */
export async function sealCheckpoint(
  signatures: readonly PendingSignature[],
  stamp: (rootHex: string) => Promise<AnchorReceipt>,
): Promise<SealResult> {
  await ensureSignatureCheckpointTables();
  const tree = buildCheckpointTree(signatures.map((s) => s.leaf));
  if (!tree) return { sealed: false, reason: 'nothing' };

  let receipt: AnchorReceipt;
  try {
    receipt = await stamp(tree.root);
  } catch (err) {
    return { sealed: false, reason: 'stamp_failed', error: String((err as Error)?.message || err) };
  }

  const id = randomUUID();
  const at = nowUtc();
  const statements: Array<{ sql: string; args: Array<string | number> }> = [{
    sql: `INSERT INTO signature_checkpoints (id, root, leaf_count, anchor_json, created_at) VALUES (?, ?, ?, ?, ?)`,
    args: [id, tree.root, tree.leaves.length, JSON.stringify(receipt), at],
  }];
  // One row per signature. A signature another run sealed in the meantime keeps its first
  // checkpoint (the earlier date is the better one).
  for (const s of signatures) {
    statements.push({
      sql: `INSERT INTO signature_checkpoint_leaves (source, kind, record_id, ref, key_id, leaf, checkpoint_id, path_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (source, kind, record_id, ref) DO NOTHING`,
      args: [s.source, s.kind, s.recordId, s.ref, s.keyId, s.leaf, id, JSON.stringify(tree.pathOf(s.leaf) ?? []), at],
    });
  }
  await db.batch(statements, 'write');
  return { sealed: true, checkpointId: id, root: tree.root, leaves: tree.leaves.length };
}

/** Checkpoints Bitcoin has not confirmed yet, oldest first. */
export async function listPendingCheckpoints(limit = 24): Promise<Array<{ id: string; anchorJson: string }>> {
  await ensureSignatureCheckpointTables();
  const r = await db.execute({
    sql: `SELECT id, anchor_json FROM signature_checkpoints
          WHERE anchor_json NOT LIKE ? ORDER BY created_at ASC LIMIT ${clamp(limit, 200)}`,
    args: [CONFIRMED_RECEIPT],
  });
  return (r.rows as any[])
    .map((row) => ({ id: String(row.id), anchorJson: String(row.anchor_json) }))
    .filter((c) => !receiptAnchoredAt(c.anchorJson));
}

/** Store a checkpoint's upgraded receipt. */
export async function setCheckpointAnchor(id: string, anchorJson: string): Promise<void> {
  await ensureSignatureCheckpointTables();
  await db.execute({ sql: `UPDATE signature_checkpoints SET anchor_json = ? WHERE id = ?`, args: [anchorJson, id] });
}

const parse = (s: unknown): any => {
  try { return JSON.parse(String(s)); } catch { return null; }
};

/**
 * The checkpoint covering one record's signature, shaped for a proof file, or null when there is
 * none yet. The caller names the record and passes the signature it is about to hand out; a
 * stored leaf that is not the hash of that signature is treated as no checkpoint, so a file that
 * would fail its own check is never produced. The caller must already have shown that the record
 * belongs to whoever is asking.
 */
export async function getSignatureCheckpoint(
  where: { source: string; kind: string; recordId: string; ref: string },
  signature: { keyId: string; signatureHex: string },
): Promise<SignatureCheckpointProof | null> {
  await ensureSignatureCheckpointTables();
  const leaf = signatureLeaf(signature.keyId, signature.signatureHex);
  if (!leaf) return null;
  const r = await db.execute({
    sql: `SELECT l.leaf, l.path_json, c.root, c.anchor_json
          FROM signature_checkpoint_leaves l
          JOIN signature_checkpoints c ON c.id = l.checkpoint_id
          WHERE l.source = ? AND l.kind = ? AND l.record_id = ? AND l.ref = ? LIMIT 1`,
    args: [where.source, where.kind, where.recordId, where.ref],
  });
  return proofFromRow(r.rows[0], leaf);
}

/** A stored leaf row joined to its checkpoint, shaped for a proof file; null when the stored leaf
 *  is not `leaf` or the stored receipt is not an OpenTimestamps one for the checkpoint's root. */
function proofFromRow(row: any, leaf: string): SignatureCheckpointProof | null {
  if (!row || String(row.leaf).toLowerCase() !== leaf) return null;
  const siblings = parse(row.path_json);
  const receipt = parse(row.anchor_json);
  const root = String(row.root).toLowerCase();
  if (!Array.isArray(siblings) || !receipt || receipt.type !== 'opentimestamps'
    || typeof receipt.receipt !== 'string' || String(receipt.digest).toLowerCase() !== root) return null;
  return {
    format: SIGNATURE_CHECKPOINT_FORMAT,
    leaf,
    siblings,
    root,
    ots_base64: receipt.receipt,
    bitcoin_time: typeof receipt.anchoredAt === 'string' ? receipt.anchoredAt : null,
  };
}

/** How many record ids one listing query names. */
const LIST_CHUNK = 100;

/**
 * The checkpoints covering several records of one kind, in the order asked: each entry is that
 * record's checkpoint as getSignatureCheckpoint would give it, or null. For a page that lists
 * records with the state of each one's signature date. The caller must already have read every
 * one of these records under the asking tenant.
 */
export async function listSignatureCheckpoints(
  source: string, kind: string,
  records: ReadonlyArray<{ recordId: string; ref: string; keyId: string; signatureHex: string }>,
): Promise<Array<SignatureCheckpointProof | null>> {
  if (records.length === 0) return [];
  await ensureSignatureCheckpointTables();
  const rows = new Map<string, any>();
  for (let i = 0; i < records.length; i += LIST_CHUNK) {
    const ids = [...new Set(records.slice(i, i + LIST_CHUNK).map((x) => x.recordId))];
    const r = await db.execute({
      sql: `SELECT l.record_id, l.ref, l.leaf, l.path_json, c.root, c.anchor_json
            FROM signature_checkpoint_leaves l
            JOIN signature_checkpoints c ON c.id = l.checkpoint_id
            WHERE l.source = ? AND l.kind = ? AND l.record_id IN (${ids.map(() => '?').join(', ')})`,
      args: [source, kind, ...ids],
    });
    for (const row of r.rows as any[]) rows.set(`${row.record_id}\n${row.ref}`, row);
  }
  return records.map((x) => {
    const leaf = signatureLeaf(x.keyId, x.signatureHex);
    return leaf ? proofFromRow(rows.get(`${x.recordId}\n${x.ref}`), leaf) : null;
  });
}

/** Test seam: forget that the tables were made. */
export function _resetSignatureCheckpointTables(): void { ensured = false; }
