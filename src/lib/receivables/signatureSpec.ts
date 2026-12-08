/**
 * Where receivables keeps its signatures, for the hourly signature checkpoint
 * (src/lib/anchoring/signatureCheckpoint.ts). One entry per kind in ANCHOR_SPEC: the same records
 * that carry a Bitcoin timestamp of their content get one of their signature too.
 *
 * Pure: derived from ANCHOR_SPEC, no database.
 */
import type { SignatureTable } from '@/lib/anchoring/signatureSource';
import { ANCHOR_KINDS, ANCHOR_SPEC } from './anchorSpec';

/** This product's tag in the checkpoint's bookkeeping. */
export const RECEIVABLES_SIGNATURE_SOURCE = 'receivables';

export const RECEIVABLES_SIGNATURE_TABLES: readonly SignatureTable[] = ANCHOR_KINDS.map((kind) => ({
  kind,
  table: ANCHOR_SPEC[kind].table,
  idColumn: 'id',
  // The digest of what was signed: it changes if a record is ever signed again.
  refColumn: ANCHOR_SPEC[kind].digestColumn,
  signature: { jsonColumn: ANCHOR_SPEC[kind].signatureColumn },
}));
