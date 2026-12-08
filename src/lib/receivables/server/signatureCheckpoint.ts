/**
 * The signature checkpoint for one receivables record, for its proof file: the Bitcoin timestamp
 * that covers the record's signature (src/lib/anchoring/signatureCheckpoint.ts).
 *
 * Call it only for a record the asker has already been shown to hold (getRecordProofSource is
 * tenant-scoped; getAnswerProofSource goes by the answer's own link). A read: nothing is stamped
 * or written. Fail-soft: any fault means "no checkpoint in this file", never a failed download.
 */
import { getSignatureCheckpoint } from '@/lib/anchoring/server/signatureCheckpoints';
import type { SignatureCheckpointProof } from '@/lib/anchoring/signatureCheckpoint';
import type { AnchorRecordKind } from '@/lib/receivables/anchorSpec';
import { RECEIVABLES_SIGNATURE_SOURCE } from '@/lib/receivables/signatureSpec';

export async function recordSignatureCheckpoint(
  kind: AnchorRecordKind,
  recordId: string,
  src: { signatureJson: string | null; digest: string },
): Promise<SignatureCheckpointProof | null> {
  if (!src.signatureJson) return null;
  try {
    const sig = JSON.parse(src.signatureJson);
    if (!sig || typeof sig.keyId !== 'string' || typeof sig.signatureHex !== 'string') return null;
    return await getSignatureCheckpoint(
      { source: RECEIVABLES_SIGNATURE_SOURCE, kind, recordId, ref: src.digest },
      { keyId: sig.keyId, signatureHex: sig.signatureHex },
    );
  } catch {
    return null;
  }
}
