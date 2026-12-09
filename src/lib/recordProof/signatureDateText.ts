// The Bitcoin date of a Year Summary record's signature, in words: what the Year Summary page
// says about each record of a year, the line the PDF prints, and the row /verify-record shows for
// a bundle. Pure and isomorphic (no DB, no node:crypto), so pages and components can import it.
//
// A Year Summary record is never stamped by itself. Once an hour Almstins timestamps every new
// signature to Bitcoin (src/lib/anchoring/signatureCheckpoint.ts), and a bundle downloaded after
// that carries the proof as `signature_checkpoint`. The signature covers the manifest and the
// manifest holds the Merkle root, so a date on the signature also dates the report lines.

import type { DescribableManifest } from './manifestText';

/** Where a record's signature date stands. `none`: signed, no checkpoint covers it yet. */
export type SignatureDateState = 'unsigned' | 'none' | 'pending' | 'confirmed';

export interface SignatureDate {
  state: SignatureDateState;
  /** The Bitcoin block time Almstins recorded, when confirmed. A claim: only the reader's own
   *  `ots verify` on the bundle decides it. */
  bitcoinTime: string | null;
}

/** The state from whether the record is signed and the checkpoint that covers it, if any. */
export function signatureDateOf(signed: boolean, checkpoint: { bitcoin_time: string | null } | null | undefined): SignatureDate {
  if (!signed) return { state: 'unsigned', bitcoinTime: null };
  if (!checkpoint) return { state: 'none', bitcoinTime: null };
  return checkpoint.bitcoin_time
    ? { state: 'confirmed', bitcoinTime: checkpoint.bitcoin_time }
    : { state: 'pending', bitcoinTime: null };
}

/** A stored UTC instant to the minute: "2026-12-08 17:54 UTC". Anything else is shown as it is. */
export function utcMinute(iso: unknown): string {
  const s = typeof iso === 'string' ? iso : '';
  const ms = Date.parse(s);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(s) || !Number.isFinite(ms)) return s;
  return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** One record's signature date as the Year Summary page words it. */
export function signatureDateLabel(d: SignatureDate): string {
  if (d.state === 'unsigned') return 'Unsigned';
  if (d.state === 'none') return 'No signature date yet';
  if (d.state === 'pending') return 'Signature timestamped, waiting for Bitcoin';
  return `Signature dated in Bitcoin, ${utcMinute(d.bitcoinTime)}`;
}

/** How many records of a year the page lists before the "show all" link, and the most it lists. */
export const YEAR_RECORDS_SHOWN = 10;
export const YEAR_RECORDS_MAX = 200;

export const YEAR_RECORDS_COPY = {
  title: (year: number) => `Records made for ${year}`,
  intro:
    'Each Year Summary PDF you download is its own signed record. Its Record ID is printed in the PDF\'s Verification section. ' +
    'To check a PDF, take the bundle with the same Record ID. The Verification bundle button above gives the newest record.',
  hourNote:
    'Almstins timestamps each signature to Bitcoin about once an hour, and Bitcoin takes an hour or two more to confirm it. ' +
    'A bundle downloaded before then has no signature date. Download it again later to get one.',
  empty: (year: number) => `No record has been made for ${year} yet. Downloading the PDF or the bundle makes the first one.`,
  made: 'Made',
  recordId: 'Record ID',
  bundle: 'Bundle',
  bundleTitle: 'The verification bundle for this record',
  showAll: (total: number) => `Show all ${total} records`,
  capped: (max: number) => `Only the ${max} newest records are listed.`,
} as const;

/** The line the PDF's Verification section prints. The PDF is made at the moment of signing, so it
 *  can never carry its own signature date; it says where the date will be. */
export const PDF_SIGNATURE_DATE_LINE =
  'The Bitcoin timestamp of this record\'s signature is added to the proof bundle within about an hour. ' +
  'Download the bundle for this Record ID after that.';

/**
 * The "Signature timestamp" row /verify-record shows for a bundle, or null for no row. A Year
 * Summary that is signed always gets the row, so a bundle with no date says so. Any other kind of
 * bundle gets it only when the file carries a checkpoint. `mismatch` is the checker's verdict that
 * the checkpoint in the file is not for this signature.
 */
export function bundleSignatureDateLine(
  m: DescribableManifest,
  signed: boolean,
  checkpoint: { bitcoin_time: string | null } | null | undefined,
  mismatch = false,
): string | null {
  if (checkpoint) {
    if (mismatch) return 'In the file, but it is not for this record\'s signature.';
    return checkpoint.bitcoin_time
      ? `Present. The file says Bitcoin confirmed the signature at ${checkpoint.bitcoin_time}; check that yourself with ots verify.`
      : 'Present, not yet confirmed in Bitcoin when this file was made';
  }
  if (m.record_type !== 'year_summary' || !signed) return null;
  return 'None in this file, so nothing in it dates the signature. A bundle downloaded about an hour after the record was made carries one.';
}

export const BUNDLE_SIGNATURE_NOT_CHECKED =
  'Not checked here: the Bitcoin proof of the signature timestamp, and whether the signing key was ever revoked. Both are in the offline steps.';
