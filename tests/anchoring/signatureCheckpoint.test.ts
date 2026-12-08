import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import {
  SIGNATURE_CHECKPOINT_FORMAT,
  buildCheckpointTree,
  checkSignatureCheckpoint,
  signatureLeaf,
  type SignatureCheckpointProof,
} from '@/lib/anchoring/signatureCheckpoint';
import { buildInclusionProof, buildMerkleRoot, fromHex, toHex } from '@/lib/recordProof/merkle';

/**
 * The signature checkpoint's rules: the leaf for one signature, the tree over a set of them, and
 * the check a reader runs on a proof file. Every key id and signature here is invented.
 */

const KID = 'almstins-0123456789abcdef';
const sig = (n: number) => createHash('sha512').update(`test-signature-${n}`).digest('hex');
const leafOf = (n: number) => signatureLeaf(KID, sig(n))!;

function proofFor(n: number, among: number[]): SignatureCheckpointProof {
  const tree = buildCheckpointTree(among.map(leafOf))!;
  return {
    format: SIGNATURE_CHECKPOINT_FORMAT,
    leaf: leafOf(n),
    siblings: tree.pathOf(leafOf(n))!,
    root: tree.root,
    ots_base64: 'dGVzdA==',
    bitcoin_time: null,
  };
}

describe('signatureLeaf', () => {
  it('is the tagged, domain-separated hash of the key id and the signature', () => {
    const text = `almstins-signature-checkpoint/v1\n${KID}\n${sig(1)}`;
    const expected = createHash('sha256').update(Buffer.concat([Buffer.from([0x00]), Buffer.from(text, 'utf8')])).digest('hex');
    expect(signatureLeaf(KID, sig(1))).toBe(expected);
  });

  it('reads the signature without regard to letter case, and the key id exactly', () => {
    expect(signatureLeaf(KID, sig(1).toUpperCase())).toBe(signatureLeaf(KID, sig(1)));
    expect(signatureLeaf('almstins-0123456789abcdee', sig(1))).not.toBe(signatureLeaf(KID, sig(1)));
  });

  it('gives nothing for a value that is not a stored signature', () => {
    for (const bad of [null, undefined, 7, '', 'zz', sig(1).slice(2), `${sig(1)}00`]) {
      expect(signatureLeaf(KID, bad)).toBeNull();
    }
    for (const bad of [null, undefined, '', 'has space', 'new\nline', 'x'.repeat(129)]) {
      expect(signatureLeaf(bad, sig(1))).toBeNull();
    }
  });
});

describe('buildCheckpointTree', () => {
  it('never builds a tree over nothing, or over a value that is not a hash', () => {
    expect(buildCheckpointTree([])).toBeNull();
    expect(buildCheckpointTree([leafOf(1), 'not-a-hash'])).toBeNull();
  });

  it('a single signature is its own root, with an empty path', () => {
    const tree = buildCheckpointTree([leafOf(1)])!;
    expect(tree.root).toBe(leafOf(1));
    expect(tree.pathOf(leafOf(1))).toEqual([]);
  });

  it('the same set gives the same root in any order, and a repeated signature counts once', () => {
    const a = buildCheckpointTree([1, 2, 3, 4, 5].map(leafOf))!;
    const b = buildCheckpointTree([5, 3, 1, 4, 2, 3, 1].map(leafOf))!;
    expect(b.root).toBe(a.root);
    expect(b.leaves).toEqual(a.leaves);
    expect(a.leaves).toEqual([...a.leaves].sort());
    expect(a.leaves).toHaveLength(5);
  });

  it('a different set gives a different root', () => {
    expect(buildCheckpointTree([1, 2, 3].map(leafOf))!.root).not.toBe(buildCheckpointTree([1, 2, 4].map(leafOf))!.root);
  });

  it.each([1, 2, 3, 4, 5, 7, 8, 9, 16, 33, 100])('%i signatures: the tree and every path agree with the record proof tree rules', (count) => {
    const ns = Array.from({ length: count }, (_, i) => i);
    const tree = buildCheckpointTree(ns.map(leafOf))!;
    const hashes = tree.leaves.map(fromHex);
    expect(tree.root).toBe(toHex(buildMerkleRoot(hashes)));
    tree.leaves.forEach((leaf, i) => {
      expect(tree.pathOf(leaf)).toEqual(buildInclusionProof(hashes, i).siblings);
    });
    for (const n of ns) expect(checkSignatureCheckpoint(proofFor(n, ns), KID, sig(n))).toBe('ok');
  });

  it('gives no path for a hash that is not one of its leaves', () => {
    expect(buildCheckpointTree([1, 2].map(leafOf))!.pathOf(leafOf(3))).toBeNull();
  });
});

describe('checkSignatureCheckpoint', () => {
  const among = [1, 2, 3, 4, 5, 6, 7];

  it('accepts the checkpoint for this signature', () => {
    expect(checkSignatureCheckpoint(proofFor(3, among), KID, sig(3))).toBe('ok');
    expect(checkSignatureCheckpoint(proofFor(3, among), KID, sig(3).toUpperCase())).toBe('ok');
  });

  it('a checkpoint for another signature, or another key id, is a leaf mismatch', () => {
    expect(checkSignatureCheckpoint(proofFor(3, among), KID, sig(4))).toBe('leaf_mismatch');
    expect(checkSignatureCheckpoint(proofFor(3, among), 'almstins-ffffffffffffffff', sig(3))).toBe('leaf_mismatch');
  });

  it('a changed root, a changed step or a dropped step is a path mismatch', () => {
    const changedRoot = { ...proofFor(3, among), root: 'a'.repeat(64) };
    expect(checkSignatureCheckpoint(changedRoot, KID, sig(3))).toBe('path_mismatch');

    const flipped = proofFor(3, among);
    flipped.siblings[0] = { ...flipped.siblings[0], side: flipped.siblings[0].side === 'L' ? 'R' : 'L' };
    expect(checkSignatureCheckpoint(flipped, KID, sig(3))).toBe('path_mismatch');

    const other = proofFor(3, among);
    other.siblings[1] = { ...other.siblings[1], hash: 'b'.repeat(64) };
    expect(checkSignatureCheckpoint(other, KID, sig(3))).toBe('path_mismatch');

    const short = proofFor(3, among);
    short.siblings.pop();
    expect(checkSignatureCheckpoint(short, KID, sig(3))).toBe('path_mismatch');
  });

  it('a leaf moved to the root with no path is a mismatch too: the root must be reached', () => {
    const p = proofFor(3, among);
    expect(checkSignatureCheckpoint({ ...p, siblings: [] }, KID, sig(3))).toBe('path_mismatch');
  });

  it('anything not in the format is malformed, never a throw', () => {
    const good = proofFor(3, among);
    const bad: unknown[] = [
      null, 'x', 7, {}, { ...good, format: 'something-else/v1' }, { ...good, leaf: 'zz' }, { ...good, root: 12 },
      { ...good, siblings: 'none' }, { ...good, siblings: [{ hash: 'zz', side: 'L' }] },
      { ...good, siblings: [{ hash: 'a'.repeat(64), side: 'X' }] }, { ...good, siblings: [null] },
      { ...good, siblings: Array.from({ length: 65 }, () => ({ hash: 'a'.repeat(64), side: 'L' })) },
    ];
    for (const b of bad) expect(checkSignatureCheckpoint(b, KID, sig(3))).toBe('malformed');
  });
});
