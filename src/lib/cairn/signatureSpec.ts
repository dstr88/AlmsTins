/**
 * Where this desk keeps its signatures, for the hourly signature checkpoint
 * (src/lib/anchoring/signatureCheckpoint.ts): the same three kinds of record that carry a Bitcoin
 * timestamp of their content (./anchorSpec.ts).
 *
 * Pure: derived from CAIRN_ANCHOR_SPEC, no database.
 */
import type { SignatureTable } from '@/lib/anchoring/signatureSource';
import { CAIRN_ANCHOR_KINDS, CAIRN_ANCHOR_SPEC } from './anchorSpec';

/** This desk's tag in the checkpoint's bookkeeping. */
export const CAIRN_SIGNATURE_SOURCE = 'cairn';

export const CAIRN_SIGNATURE_TABLES: readonly SignatureTable[] = CAIRN_ANCHOR_KINDS.map((kind) => ({
  kind,
  table: CAIRN_ANCHOR_SPEC[kind].table,
  idColumn: 'id',
  refColumn: CAIRN_ANCHOR_SPEC[kind].digestColumn,
  signature: { jsonColumn: 'signature_json' },
  // A draft schedule is signed again on every edit; only the sealed one (signed_at set) counts.
  ...(kind === 'cairn_seal' ? { finalWhen: 't.signed_at IS NOT NULL' } : {}),
}));
