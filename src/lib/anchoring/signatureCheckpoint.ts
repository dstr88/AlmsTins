/**
 * Signature checkpoints: a Bitcoin timestamp that covers a record's SIGNATURE.
 *
 * Why: a record's own timestamp covers its content, and anyone can stamp any content. So a
 * person who planned ahead could stamp a false record early and sign it later, once a signing
 * key was stolen or the signature algorithm was broken; the stamp would look old and the
 * signature would check out. A timestamp over the signature itself closes that: it shows the
 * signature existed by a Bitcoin block time, and a forger cannot place a new one in the past.
 *
 * How: once an hour every new signature is hashed to a leaf, the leaves go into one Merkle tree
 * (the same tree rules as recordProof/merkle.ts), and the root is stamped once with
 * OpenTimestamps. Each signature keeps its path to that root.
 *
 *   leaf = hashLeaf(utf8("almstins-signature-checkpoint/v1\n" + key_id + "\n" + signature_hex))
 *
 * A leaf reveals nothing about the record: it is a hash of a signature, which is itself 64
 * unpredictable bytes. A path holds only other leaves' hashes.
 *
 * Pure and isomorphic: the server builds with it, and the /verify-record page and (as a copy)
 * scripts/verify-record.mjs check with it. This module names no product.
 */
import { hashLeaf, hashNode, toHex, fromHex, verifyInclusionProof, type Hex } from '@/lib/recordProof/merkle';

export const SIGNATURE_CHECKPOINT_FORMAT = 'almstins-signature-checkpoint/v1' as const;

export interface PathStep { hash: Hex; side: 'L' | 'R' }

/** What a proof file carries so a stranger can date a record's signature. */
export interface SignatureCheckpointProof {
  format: typeof SIGNATURE_CHECKPOINT_FORMAT;
  /** The hash of this record's signature (see the leaf rule above). */
  leaf: Hex;
  /** The other hashes on the way from the leaf to the root. */
  siblings: PathStep[];
  /** The root that was stamped. `ots verify -d <root>` checks ots_base64 against Bitcoin. */
  root: Hex;
  ots_base64: string;
  /** The Bitcoin block time Almstins recorded, or null while unconfirmed. A claim: only the
   *  reader's own `ots verify` decides it. */
  bitcoin_time: string | null;
}

const HEX64 = /^[0-9a-f]{64}$/;
const SIGNATURE_HEX = /^[0-9a-f]{128}$/;
const KEY_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/** The leaf for one signature, or null when the key id or signature is not in the stored shape. */
export function signatureLeaf(keyId: unknown, signatureHex: unknown): Hex | null {
  if (typeof keyId !== 'string' || !KEY_ID.test(keyId)) return null;
  const sig = typeof signatureHex === 'string' ? signatureHex.toLowerCase() : '';
  if (!SIGNATURE_HEX.test(sig)) return null;
  return toHex(hashLeaf(new TextEncoder().encode(`${SIGNATURE_CHECKPOINT_FORMAT}\n${keyId}\n${sig}`)));
}

export interface CheckpointTree {
  /** The stamped value. */
  root: Hex;
  /** The leaves in tree order: sorted, each once. */
  leaves: Hex[];
  /** The path for a leaf of this tree; null for a hash that is not one of its leaves. */
  pathOf(leaf: Hex): PathStep[] | null;
}

/**
 * One tree over a set of leaves. The order is the sorted order of the leaf hashes, so the same
 * set always gives the same root whatever order the records were read in. Null for an empty set
 * or a value that is not a 64-character hash: a checkpoint over nothing is never stamped.
 */
export function buildCheckpointTree(leafHexes: readonly string[]): CheckpointTree | null {
  const leaves = [...new Set(leafHexes.map((h) => String(h).toLowerCase()))].sort();
  if (leaves.length === 0 || leaves.some((h) => !HEX64.test(h))) return null;

  // Every level once (a lone trailing node is carried up unchanged, as in merkle.ts), so all the
  // paths come from one pass instead of one tree build per leaf.
  const levels: Uint8Array[][] = [leaves.map(fromHex)];
  while (levels[levels.length - 1].length > 1) {
    const level = levels[levels.length - 1];
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 < level.length ? hashNode(level[i], level[i + 1]) : level[i]);
    }
    levels.push(next);
  }
  const index = new Map(leaves.map((h, i) => [h, i]));

  return {
    root: toHex(levels[levels.length - 1][0]),
    leaves,
    pathOf(leaf) {
      let idx = index.get(String(leaf).toLowerCase());
      if (idx === undefined) return null;
      const path: PathStep[] = [];
      for (let l = 0; l < levels.length - 1; l++) {
        const isRight = idx % 2 === 1;
        const sib = isRight ? idx - 1 : idx + 1;
        if (sib < levels[l].length) path.push({ hash: toHex(levels[l][sib]), side: isRight ? 'L' : 'R' });
        idx = Math.floor(idx / 2);
      }
      return path;
    },
  };
}

export type CheckpointCheck = 'ok' | 'malformed' | 'leaf_mismatch' | 'path_mismatch';

/**
 * Whether a checkpoint is the one for this signature: its leaf is the hash of this key id and
 * signature, and its path leads to its root. It does NOT check the Bitcoin proof; that takes
 * `ots verify -d <root>` on the reader's own machine.
 */
export function checkSignatureCheckpoint(cp: unknown, keyId: unknown, signatureHex: unknown): CheckpointCheck {
  const c = cp as Partial<SignatureCheckpointProof> | null;
  if (!c || typeof c !== 'object' || c.format !== SIGNATURE_CHECKPOINT_FORMAT) return 'malformed';
  const leaf = typeof c.leaf === 'string' ? c.leaf.toLowerCase() : '';
  const root = typeof c.root === 'string' ? c.root.toLowerCase() : '';
  if (!HEX64.test(leaf) || !HEX64.test(root) || !Array.isArray(c.siblings) || c.siblings.length > 64) return 'malformed';
  for (const s of c.siblings) {
    if (!s || typeof s.hash !== 'string' || !HEX64.test(s.hash.toLowerCase()) || (s.side !== 'L' && s.side !== 'R')) return 'malformed';
  }
  if (signatureLeaf(keyId, signatureHex) !== leaf) return 'leaf_mismatch';
  const siblings = c.siblings.map((s) => ({ hash: s.hash.toLowerCase(), side: s.side }));
  return verifyInclusionProof(fromHex(leaf), { index: 0, siblings }, root) ? 'ok' : 'path_mismatch';
}
