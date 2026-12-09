import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as ed from '@noble/ed25519';
import { sha512 } from '@noble/hashes/sha2.js';
ed.hashes.sha512 = sha512;

import { buildRecordProof, type ProofBundle } from '@/lib/recordProof/buildProof';
import { getPublicKeyHex, getSigningKeyId } from '@/lib/recordProof/signing';
import { verifyBundle, type PublishedKey } from '@/lib/recordProof/verify';
import { SIGNATURE_CHECKPOINT_FORMAT, buildCheckpointTree, signatureLeaf, type SignatureCheckpointProof } from '@/lib/anchoring/signatureCheckpoint';
import { sampleBreakdown } from './_fixture';

/**
 * A Year Summary bundle that carries a signature checkpoint (the Bitcoin timestamp of its
 * signature), read by the two checkers a stranger has: the /verify-record page's verifyBundle and
 * the offline script scripts/verify-record.mjs. They must give the same verdict on every case.
 * The key is made for this suite and every figure is invented.
 */

const GEN = '2025-02-01T10:00:00.000Z';
let keys: PublishedKey[];
let pub: string;
let dir: string;

beforeAll(() => {
  process.env.ALMSTINS_SIGNING_KEY = Buffer.from(ed.utils.randomSecretKey()).toString('base64');
  pub = getPublicKeyHex()!;
  keys = [{ key_id: getSigningKeyId()!, public_key_hex: pub }];
  dir = mkdtempSync(join(tmpdir(), 'almstins-bundle-cp-'));
});
afterAll(() => { delete process.env.ALMSTINS_SIGNING_KEY; });

/** The checkpoint the hourly run would make for this bundle's signature, among a few others. */
function checkpointFor(bundle: ProofBundle, bitcoinTime: string | null = '2025-02-01T12:10:00.000Z'): SignatureCheckpointProof {
  const leaf = signatureLeaf(bundle.signature!.key_id, bundle.signature!.signature_hex)!;
  const tree = buildCheckpointTree([leaf, ...['1', '2', '3', '4'].map((c) => signatureLeaf(bundle.signature!.key_id, c.repeat(128))!)])!;
  return {
    format: SIGNATURE_CHECKPOINT_FORMAT, leaf, siblings: tree.pathOf(leaf)!, root: tree.root,
    ots_base64: Buffer.from('test-signature-ots-bytes').toString('base64'), bitcoin_time: bitcoinTime,
  };
}
const mk = (): ProofBundle => buildRecordProof('tenant-x', 2024, sampleBreakdown(), null, GEN);
const dated = (bitcoinTime: string | null = '2025-02-01T12:10:00.000Z'): ProofBundle => {
  const b = mk();
  return { ...b, signature_checkpoint: checkpointFor(b, bitcoinTime) };
};

type Out = { code: number; out: string };
function script(bundle: unknown, extra: string[] = ['--pubkey', '']): Out {
  const f = join(dir, `b-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(f, JSON.stringify(bundle));
  const args = extra[0] === '--pubkey' && extra[1] === '' ? ['--pubkey', pub, ...extra.slice(2)] : extra;
  try {
    return { code: 0, out: execFileSync('node', ['scripts/verify-record.mjs', f, ...args], { encoding: 'utf8', stdio: 'pipe' }) };
  } catch (e: any) {
    return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
  }
}
/** The script's verdict in the page checker's words. */
const scriptVerdict = (o: Out) => (o.code === 0 ? 'verified' : /TAMPERED/.test(o.out) ? 'tampered' : 'unverifiable');

describe('verifyBundle reads a signature checkpoint', () => {
  it('a bundle with the checkpoint for its own signature is verified, and says the checkpoint is there', () => {
    const o = verifyBundle(dated(), keys);
    expect(o.verdict).toBe('verified');
    expect(o.code).toBe('ok');
    expect(o.checks).toMatchObject({ root_recomputed: true, leaf_count_match: true, signature_valid: true, key_published: true, signature_checkpoint_present: true });
  });

  it('a bundle with none is verified as before, and says there is none', () => {
    const o = verifyBundle(mk(), keys);
    expect(o.verdict).toBe('verified');
    expect(o.checks.signature_checkpoint_present).toBe(false);
    expect(verifyBundle({ ...mk(), signature_checkpoint: null }, keys).verdict).toBe('verified');
  });

  it('a checkpoint lifted from another record does not date this one: tampered', () => {
    const other = dated();
    const o = verifyBundle({ ...mk(), signature_checkpoint: other.signature_checkpoint }, keys);
    expect(o.verdict).toBe('tampered');
    expect(o.code).toBe('checkpoint_mismatch');
    expect(o.checks.signature_checkpoint_present).toBe(false);
  });

  it('a path that does not lead to the root, or a checkpoint in another shape, is tampered', () => {
    const b = dated();
    const cp = b.signature_checkpoint!;
    expect(verifyBundle({ ...b, signature_checkpoint: { ...cp, root: 'f'.repeat(64) } }, keys).code).toBe('checkpoint_mismatch');
    expect(verifyBundle({ ...b, signature_checkpoint: { ...cp, siblings: cp.siblings.slice(1) } }, keys).code).toBe('checkpoint_mismatch');
    expect(verifyBundle({ ...b, signature_checkpoint: { ...cp, format: 'something-else' } as never }, keys).code).toBe('checkpoint_mismatch');
  });

  it('the date in the file is not part of the check: changing it changes no verdict', () => {
    const b = dated();
    const moved = { ...b, signature_checkpoint: { ...b.signature_checkpoint!, bitcoin_time: '2019-01-01T00:00:00.000Z' } };
    expect(verifyBundle(moved, keys)).toEqual(verifyBundle(b, keys));
  });

  it('an altered entry is caught first, and an unknown key is still unknown', () => {
    const b = dated();
    b.leaves[0] = { ...b.leaves[0], gain_usd: '0.01' };
    expect(verifyBundle(b, keys).code).toBe('root_mismatch');
    const unknown = verifyBundle(dated(), []);
    expect(unknown.code).toBe('unknown_key');
    expect(unknown.checks.signature_checkpoint_present).toBe(true);
  });
});

describe('the offline script gives the same verdict as the page checker', () => {
  const cases: Array<[string, () => unknown]> = [
    ['a dated bundle', () => dated()],
    ['a bundle whose checkpoint Bitcoin has not confirmed', () => dated(null)],
    ['a bundle with no checkpoint', () => mk()],
    ['a checkpoint lifted from another record', () => ({ ...mk(), signature_checkpoint: dated().signature_checkpoint })],
    ['a checkpoint with a wrong root', () => { const b = dated(); return { ...b, signature_checkpoint: { ...b.signature_checkpoint!, root: 'f'.repeat(64) } }; }],
    ['a checkpoint in another shape', () => ({ ...dated(), signature_checkpoint: { format: 'something-else' } })],
    ['an altered entry under a good checkpoint', () => { const b = dated(); b.leaves[0] = { ...b.leaves[0], gain_usd: '0.01' }; return b; }],
    ['a changed manifest under a good checkpoint', () => { const b = dated(); return { ...b, manifest: { ...b.manifest, period: '2099' } }; }],
    ['an unsigned bundle that carries a checkpoint', () => ({ ...dated(), signature: null })],
  ];
  for (const [name, make] of cases) {
    it(name, () => {
      const bundle = make();
      const page = verifyBundle(bundle as ProofBundle, keys);
      const off = script(bundle);
      expect(scriptVerdict(off), off.out).toBe(page.verdict);
      if (page.code === 'checkpoint_mismatch') expect(off.out).toContain('the signature checkpoint is not for this record\'s signature');
    });
  }

  it('says whether the bundle carries a checkpoint, and that only the reader\'s own ots verify counts', () => {
    const withOne = script(dated());
    expect(withOne.out).toMatch(/Signature checkpoint: present, root [0-9a-f]{64} \(the file says 2025-02-01T12:10:00.000Z; only your own ots verify counts\)/);
    expect(script(dated(null)).out).toContain('(the file says pending; only your own ots verify counts)');
    expect(script(mk()).out).toContain('Signature checkpoint: none in this file');
  });

  it('--write-signature-ots saves the exact .ots bytes and names the root to check them against', () => {
    const b = dated();
    const ots = join(dir, 'bundle-sig.ots');
    const r = script(b, ['--pubkey', '', '--write-signature-ots', ots]);
    expect(r.code).toBe(0);
    expect(readFileSync(ots).toString()).toBe('test-signature-ots-bytes');
    expect(r.out).toContain(`ots verify -d ${b.signature_checkpoint!.root} ${ots}`);
  });

  it('--signature-anchored-at is refused for a bundle with no checkpoint, and for a time that is not UTC', () => {
    const none = script(mk(), ['--pubkey', '', '--signature-anchored-at', '2025-02-01T12:10:00Z']);
    expect(none.code).toBe(1);
    expect(none.out).toMatch(/no signature checkpoint/);
    const bad = script(dated(), ['--pubkey', '', '--signature-anchored-at', 'last Tuesday']);
    expect(bad.code).toBe(1);
    expect(bad.out).toMatch(/must be ISO 8601 UTC/);
  });
});
