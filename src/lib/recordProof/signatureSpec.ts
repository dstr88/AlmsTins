/**
 * Where the stored record proofs (Year Summary and the other signed reports in record_proofs)
 * keep their signatures, for the hourly signature checkpoint
 * (src/lib/anchoring/signatureCheckpoint.ts). These records carry no Bitcoin timestamp of their
 * own, so the checkpoint is the only thing that dates their signature.
 *
 * Pure: constants only.
 */
import type { SignatureTable } from '@/lib/anchoring/signatureSource';

/** The tag these records carry in the checkpoint's bookkeeping. */
export const RECORD_PROOF_SIGNATURE_SOURCE = 'record_proofs';

export const RECORD_PROOF_SIGNATURE_TABLES: readonly SignatureTable[] = [{
  kind: 'record',
  table: 'record_proofs',
  idColumn: 'record_id',
  // The table is insert-only: a correction is a new record_id. The root stands for what was signed.
  refColumn: 'merkle_root',
  signature: { keyIdColumn: 'signing_key_id', signatureHexColumn: 'signature_hex' },
}];
