/**
 * The shared Bitcoin timestamp component: what any product hands it to describe one kind of
 * signed record, and the small helpers every product's stamping shares. Pure and import-free, so
 * a page script may read it without pulling in the database.
 *
 * A product (receivables, the milestone desk, ...) describes each of its timestamped record kinds
 * with an AnchorTable and passes them to the scans in ./server/anchorQueue.ts and the stamp in
 * ./server/stampRecord.ts. This module names no product: each product keeps its own list of kinds
 * in its own folder.
 */

export interface AnchorTable {
  /** The table holding the record. Its key is `id`; its owner is `tenant_id`. */
  readonly table: string;
  /** The column holding the digest that gets stamped. NULL means there is nothing to stamp yet. */
  readonly digestColumn: string;
  /** The column the timestamp receipt (an OpenTimestamps receipt, as JSON) is stored in. */
  readonly anchorColumn: string;
  /** When the record was written. The cron stamps oldest first by it, and leaves out rows where
   *  it is NULL (a record that is not final yet, or one written before the time was kept). */
  readonly writtenAtColumn: string;
  /** True when the anchor cron stamps this kind's unstamped records itself, in batches. */
  readonly cronStamps: boolean;
}

/**
 * A LIKE pattern that matches a stored receipt Bitcoin has confirmed: JSON.stringify writes a
 * confirmed receipt's time as "anchoredAt":"<ISO time>" and a pending one as "anchoredAt":null.
 * Used to leave confirmed receipts out of the pending scan in SQL; callers still re-check each row.
 */
export const CONFIRMED_RECEIPT = '%"anchoredAt":"%';

/** A stored receipt's Bitcoin block time, or null when there is none or it is still pending. */
export function receiptAnchoredAt(anchorJson: string | null | undefined): string | null {
  if (!anchorJson) return null;
  try {
    const a = JSON.parse(anchorJson);
    return a && typeof a.anchoredAt === 'string' ? a.anchoredAt : null;
  } catch {
    return null;
  }
}

/** Interleave lists one item at a time (a, b, c, a, b, ...) up to `limit` items. */
export function takeTurns<T>(lists: T[][], limit: number): T[] {
  const out: T[] = [];
  for (let i = 0; out.length < limit && lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      if (i < l.length && out.length < limit) out.push(l[i]);
    }
  }
  return out;
}
