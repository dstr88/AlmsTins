/**
 * The Bitcoin date of a stored record proof's signature (the Year Summary records in
 * record_proofs): the checkpoint for one record's bundle, and the list of a year's records with
 * the state of each one's signature date. The rules are in @/lib/anchoring/signatureCheckpoint.ts;
 * the wording is in ../signatureDateText.ts.
 *
 * Tenant scoping: the record rows are read WHERE tenant_id = ? first (here, or by the caller's
 * getStoredRecord). The checkpoint tables hold no tenant data and are read only for records that
 * read has already returned. Reads only: nothing is stamped or written.
 */
import { db } from '@/lib/db';
import { getSignatureCheckpoint, listSignatureCheckpoints } from '@/lib/anchoring/server/signatureCheckpoints';
import { checkSignatureCheckpoint, type SignatureCheckpointProof } from '@/lib/anchoring/signatureCheckpoint';
import { ensureRecordProofTables, type StoredRecord } from '../store';
import { RECORD_PROOF_SIGNATURE_SOURCE, RECORD_PROOF_SIGNATURE_TABLES } from '../signatureSpec';
import { signatureDateOf, YEAR_RECORDS_MAX, type SignatureDate } from '../signatureDateText';

const KIND = RECORD_PROOF_SIGNATURE_TABLES[0].kind;

/**
 * The signature checkpoint for one stored record, for its bundle, or null when none covers it yet.
 * Call it only with a record already read under the asking tenant. Only a checkpoint that passes
 * the same check a reader will run is returned, so a bundle that would fail its own check is never
 * produced. Fail-soft: any fault means "no signature date in this bundle", never a failed download.
 */
export async function storedRecordSignatureCheckpoint(
  rec: Pick<StoredRecord, 'manifest' | 'signatureHex'>,
): Promise<SignatureCheckpointProof | null> {
  const keyId = rec.manifest.signing_key_id;
  if (!rec.signatureHex || !keyId) return null;
  try {
    const cp = await getSignatureCheckpoint(
      { source: RECORD_PROOF_SIGNATURE_SOURCE, kind: KIND, recordId: rec.manifest.record_id, ref: rec.manifest.merkle_root },
      { keyId, signatureHex: rec.signatureHex },
    );
    return cp && checkSignatureCheckpoint(cp, keyId, rec.signatureHex) === 'ok' ? cp : null;
  } catch {
    return null;
  }
}

export interface YearRecord {
  recordId: string;
  generatedAt: string;
  signatureDate: SignatureDate;
}

export interface YearRecords {
  /** Newest first, at most `limit`. */
  records: YearRecord[];
  /** How many records the year has, counted up to YEAR_RECORDS_MAX. */
  total: number;
  /** True when the year has more records than YEAR_RECORDS_MAX. */
  capped: boolean;
}

/**
 * The tenant's records for a year, newest first, each with the state of its signature date. The
 * state is what that record's bundle would carry if it were downloaded now. A fault reading the
 * checkpoints lists the records with no signature date rather than failing the page.
 */
export async function listYearRecords(tenantId: string, year: number, limit: number): Promise<YearRecords> {
  await ensureRecordProofTables();
  const r = await db.execute({
    sql: `SELECT record_id, merkle_root, signing_key_id, signature_hex, generated_at FROM record_proofs
          WHERE tenant_id = ? AND year = ? ORDER BY generated_at DESC LIMIT ${YEAR_RECORDS_MAX + 1}`,
    args: [tenantId, year],
  });
  const all = r.rows as Record<string, unknown>[];
  const capped = all.length > YEAR_RECORDS_MAX;
  const total = Math.min(all.length, YEAR_RECORDS_MAX);
  const rows = all.slice(0, Math.max(0, Math.min(Math.floor(limit) || 0, YEAR_RECORDS_MAX)));

  const signed = rows.map((x) => ({
    recordId: String(x.record_id), ref: String(x.merkle_root),
    keyId: x.signing_key_id ? String(x.signing_key_id) : '',
    signatureHex: x.signature_hex ? String(x.signature_hex) : '',
  }));
  let checkpoints: Array<SignatureCheckpointProof | null> = signed.map(() => null);
  try {
    const found = await listSignatureCheckpoints(RECORD_PROOF_SIGNATURE_SOURCE, KIND, signed.filter((s) => s.keyId && s.signatureHex));
    let i = 0;
    checkpoints = signed.map((s) => {
      if (!s.keyId || !s.signatureHex) return null;
      const cp = found[i++];
      return cp && checkSignatureCheckpoint(cp, s.keyId, s.signatureHex) === 'ok' ? cp : null;
    });
  } catch {
    /* listed with no signature date */
  }

  return {
    records: rows.map((x, i) => ({
      recordId: signed[i].recordId,
      generatedAt: String(x.generated_at),
      signatureDate: signatureDateOf(!!(signed[i].keyId && signed[i].signatureHex), checkpoints[i]),
    })),
    total,
    capped,
  };
}
