/**
 * How a product tells the signature checkpoint (./signatureCheckpoint.ts) where its signatures
 * are stored. Pure types, import-free. Each product keeps its own list in its own folder; this
 * module names no product.
 *
 * Table and column names here are constants in the product's code, never taken from a request.
 */

export interface SignatureTable {
  /** The record kind, unique within its source. */
  readonly kind: string;
  /** The table holding the signed record. */
  readonly table: string;
  /** Its key column. */
  readonly idColumn: string;
  /** A column that changes whenever the record is signed again: the digest of what was signed.
   *  A signature is checkpointed once per (record, ref), so a record that is signed again gets a
   *  new leaf and an unchanged one is never read twice. */
  readonly refColumn: string;
  /** Where the signature is: one JSON column ({ keyId, signatureHex }), or two plain columns. */
  readonly signature:
    | { readonly jsonColumn: string }
    | { readonly keyIdColumn: string; readonly signatureHexColumn: string };
  /** A constant SQL condition on the row (alias t) for records that are final, when some are not. */
  readonly finalWhen?: string;
}

export interface SignatureSource {
  /** The product's tag in the checkpoint's bookkeeping. */
  readonly source: string;
  readonly tables: readonly SignatureTable[];
  /** Creates the product's tables (idempotent). Runs before any read. */
  ensure(): Promise<void>;
  /** False while a kind's columns are not usable yet (a column added at runtime). */
  ready?(kind: string): boolean;
}
