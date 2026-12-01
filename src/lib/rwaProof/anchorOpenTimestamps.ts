// Production anchor: OpenTimestamps → Bitcoin. Free. The .ots receipt is "pending"
// until Bitcoin confirms (~1 hr), after which `anchoredAt` resolves to the block
// time — a value Almstins cannot forge or backdate. That independence is the whole
// reason this exists; LocalAnchor cannot provide it.
//
// Built on Almstins' own OpenTimestamps code (otsStamp, otsTree, otsUpgrade, otsBitcoin),
// the same code the lot-identification stamp uses, with no third-party package. The
// receipt is a standard .ots file, so receipts made by the old `opentimestamps` package
// still verify and upgrade here, and any OpenTimestamps client can check new ones.
//
// Like the official clients, a stamp appends a random 16-byte nonce and hashes before it
// goes to the calendars, so a calendar never sees the record's digest itself.

import { createHash, randomBytes } from 'node:crypto';
import type { Hex } from '@/lib/recordProof/merkle';
import { bitcoinAttestations, lookupBlockTime } from '@/lib/otsBitcoin';
import {
  CALENDARS,
  CalendarUnavailableError,
  OTS_HEADER_MAGIC,
  OTS_MAJOR_VERSION,
  SHA256_DIGEST_LENGTH,
  SHA256_OP_TAG,
  submitDigest,
} from '@/lib/otsStamp';
import { mergeInto, parseTimestamp, serializeTimestamp, type TreeNode } from '@/lib/otsTree';
import { upgradeOts } from '@/lib/otsUpgrade';
import type { Anchor } from './anchor';
import type { AnchorReceipt } from './types';

const OP_APPEND = 0xf0;
const NONCE_LENGTH = 16;
const HEAD_LENGTH = OTS_HEADER_MAGIC.length + 2 + SHA256_DIGEST_LENGTH;

export interface OpenTimestampsDeps {
  fetchImpl?: typeof fetch;
  calendars?: readonly string[];
  /** The nonce source; tests pass a fixed one. */
  nonce?: () => Buffer;
}

function sha256(b: Buffer): Buffer {
  return createHash('sha256').update(b).digest();
}

function header(digest: Buffer): Buffer {
  return Buffer.concat([OTS_HEADER_MAGIC, Buffer.from([OTS_MAJOR_VERSION, SHA256_OP_TAG]), digest]);
}

/** The .ots bytes of a receipt, or null when they are not an OpenTimestamps proof for this digest. */
function proofFor(digestHex: Hex, receiptB64: string): Buffer | null {
  if (!/^[0-9a-f]{64}$/i.test(digestHex)) return null;
  const digest = Buffer.from(digestHex, 'hex');
  const ots = Buffer.from(receiptB64, 'base64');
  if (ots.length <= HEAD_LENGTH) return null;
  if (!ots.subarray(0, HEAD_LENGTH).equals(header(digest))) return null;
  try {
    parseTimestamp(ots.subarray(HEAD_LENGTH), digest);
  } catch {
    return null;
  }
  return ots;
}

/** The time of the earliest Bitcoin block the proof commits to that the explorer confirms, else null. */
async function blockTimeOf(ots: Buffer, fetchImpl?: typeof fetch): Promise<string | null> {
  for (const att of bitcoinAttestations(ots)) {
    const time = await lookupBlockTime(att, fetchImpl);
    if (time) return time;
  }
  return null;
}

export class OpenTimestampsAnchor implements Anchor {
  readonly type = 'opentimestamps';

  constructor(private readonly deps: OpenTimestampsDeps = {}) {}

  async stamp(digestHex: Hex): Promise<AnchorReceipt> {
    if (!/^[0-9a-f]{64}$/i.test(digestHex)) throw new Error('The digest must be 64 hex characters (SHA-256).');
    const digest = Buffer.from(digestHex, 'hex');
    const nonce = this.deps.nonce ? this.deps.nonce() : randomBytes(NONCE_LENGTH);
    const salted = Buffer.concat([digest, nonce]);
    const tip = sha256(salted);

    // Every calendar is asked; each one that answers adds its own path, so the proof
    // still completes if one of them later fails.
    const answers = await Promise.allSettled(
      (this.deps.calendars ?? CALENDARS).map((c) => submitDigest(tip, c, this.deps.fetchImpl)),
    );
    const tipNode: TreeNode = { msg: tip, attestations: [], ops: [] };
    let accepted = 0;
    for (const a of answers) {
      if (a.status !== 'fulfilled' || a.value.length === 0) continue;
      try {
        mergeInto(tipNode, parseTimestamp(a.value, tip));
        accepted += 1;
      } catch {
        // A calendar answer that is not a valid timestamp is ignored.
      }
    }
    if (accepted === 0) throw new CalendarUnavailableError();

    const root: TreeNode = {
      msg: digest,
      attestations: [],
      ops: [{ tag: OP_APPEND, arg: nonce, child: { msg: salted, attestations: [], ops: [{ tag: SHA256_OP_TAG, arg: null, child: tipNode }] } }],
    };
    const ots = Buffer.concat([header(digest), serializeTimestamp(root)]);
    // Read it back before it leaves here.
    parseTimestamp(ots.subarray(HEAD_LENGTH), digest);
    return { type: this.type, digest: digestHex.toLowerCase(), receipt: ots.toString('base64'), anchoredAt: null };
  }

  async verify(digestHex: Hex, receipt: AnchorReceipt): Promise<{ ok: boolean; anchoredAt: string | null }> {
    if (receipt.type !== this.type) return { ok: false, anchoredAt: null };
    if (receipt.digest.toLowerCase() !== digestHex.toLowerCase()) return { ok: false, anchoredAt: null };
    const ots = proofFor(digestHex, receipt.receipt);
    if (!ots) return { ok: false, anchoredAt: null };
    // ok=true means the receipt is a well-formed OTS proof for this digest; a null
    // anchoredAt just means Bitcoin has not confirmed it yet (still pending).
    return { ok: true, anchoredAt: await blockTimeOf(ots, this.deps.fetchImpl) };
  }

  /**
   * Fetch Bitcoin confirmation for a pending receipt. Call periodically after stamping;
   * once the calendars carry the Bitcoin attestation (~1-2h), the returned receipt's
   * anchoredAt resolves to the block time. Idempotent and non-fatal (returns the receipt
   * unchanged if the calendars are unreachable or it is not yet confirmable). A receipt
   * that is not a proof for its digest throws, as it did before.
   */
  async upgrade(receipt: AnchorReceipt): Promise<AnchorReceipt> {
    if (receipt.type !== this.type) return receipt;
    const ots = proofFor(receipt.digest, receipt.receipt);
    if (!ots) throw new Error('The receipt is not an OpenTimestamps proof for its digest.');
    const { ots: upgraded } = await upgradeOts(ots, { fetchImpl: this.deps.fetchImpl });
    const anchoredAt = receipt.anchoredAt ?? (await blockTimeOf(upgraded, this.deps.fetchImpl));
    return { ...receipt, receipt: upgraded.toString('base64'), anchoredAt };
  }
}
