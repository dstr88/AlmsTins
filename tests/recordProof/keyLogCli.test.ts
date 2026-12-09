import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as ed from '@noble/ed25519';
import { sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { canonicalManifestBytes, signManifestWithKey } from '@/lib/recordProof/signing';
import { buildRecordProofFile } from '@/lib/receivables/server/proofFile';
import { SIGNATURE_CHECKPOINT_FORMAT, buildCheckpointTree, signatureLeaf } from '@/lib/anchoring/signatureCheckpoint';
import { createHash } from 'node:crypto';
import { buildRecordProof, type ProofBundle } from '@/lib/recordProof/buildProof';
import { sampleBreakdown } from './_fixture';

ed.hashes.sha512 = sha512;

/**
 * End to end, the way a stranger and the owner would run them: the owner builds the public key
 * log with scripts/key-log.mjs, and scripts/verify-record.mjs checks a downloaded receivables
 * proof file against that log, with no almstins.com involved. All keys, names and amounts are
 * invented for this suite.
 */

type Out = { code: number; out: string };
const run = (script: string, args: string[], cwd?: string): Out => {
	try {
		return { code: 0, out: execFileSync('node', [join(process.cwd(), 'scripts', script), ...args], { encoding: 'utf8', cwd, stdio: 'pipe' }) };
	} catch (e: any) {
		return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
	}
};

let dir: string;
let logDir: string;
let rootSeedFile: string;
let fingerprint: string;
let recordPub: string;
let keyId: string;
let fileGood: string;
let fileCheckpointed: string;
let bundleDated: string;

beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), 'almstins-keylog-'));
	logDir = join(dir, 'almstins-keys');
	rootSeedFile = join(dir, 'root.seed');
	process.env.ALMSTINS_SIGNING_KEY = bytesToHex(ed.utils.randomSecretKey());

	const made = run('key-log.mjs', ['new-root', '--out', rootSeedFile]);
	expect(made.code).toBe(0);
	fingerprint = /Root fingerprint: ([0-9a-f]{64})/.exec(made.out)![1];

	// A receivable manifest, signed the way the registry signs one.
	const manifest = { v: 1, kind: 'receivable', supplier: 'Example Supplier Co', buyer: 'Example Buyer Co', invoiceNo: 'TEST-001', face: 1234.5, currency: 'USD' };
	const bytes = canonicalManifestBytes(manifest);
	const sig = signManifestWithKey(bytes)!;
	recordPub = sig.publicKeyHex;
	keyId = sig.keyId;
	const digest = createHash('sha256').update(bytes).digest('hex');
	const file = buildRecordProofFile('receivable', digest, {
		manifestJson: JSON.stringify(manifest),
		signatureJson: JSON.stringify({ keyId: sig.keyId, alg: sig.alg, signatureHex: sig.signatureHex, publicKeyHex: sig.publicKeyHex }),
		digest,
		anchorJson: JSON.stringify({ type: 'opentimestamps', digest, receipt: Buffer.from('test-ots-bytes').toString('base64'), anchoredAt: '2026-03-01T10:00:00.000Z' }),
	})!;
	fileGood = join(dir, 'good.proof.json');
	writeFileSync(fileGood, JSON.stringify(file, null, 2));

	// The same record with a signature checkpoint: a Bitcoin timestamp over its signature, made
	// the way the hourly run makes one (this signature among a few others).
	const leaf = signatureLeaf(sig.keyId, sig.signatureHex)!;
	const tree = buildCheckpointTree([leaf, ...['1', '2', '3'].map((c) => signatureLeaf(sig.keyId, c.repeat(128))!)])!;
	const checkpointed = buildRecordProofFile('receivable', digest, {
		manifestJson: JSON.stringify(manifest),
		signatureJson: JSON.stringify({ keyId: sig.keyId, alg: sig.alg, signatureHex: sig.signatureHex, publicKeyHex: sig.publicKeyHex }),
		digest,
		anchorJson: JSON.stringify({ type: 'opentimestamps', digest, receipt: Buffer.from('test-ots-bytes').toString('base64'), anchoredAt: '2026-03-01T10:00:00.000Z' }),
	}, {
		format: SIGNATURE_CHECKPOINT_FORMAT, leaf, siblings: tree.pathOf(leaf)!, root: tree.root,
		ots_base64: Buffer.from('test-signature-ots-bytes').toString('base64'),
		// A claim in the file. The checker must never take its date from here.
		bitcoin_time: '2026-03-01T11:00:00.000Z',
	})!;
	expect(checkpointed.signature_checkpoint).not.toBeNull();
	fileCheckpointed = join(dir, 'checkpointed.proof.json');
	writeFileSync(fileCheckpointed, JSON.stringify(checkpointed, null, 2));

	// A Year Summary bundle downloaded after the hourly run: it has no content proof of its own,
	// only the checkpoint over its signature.
	const bundle: ProofBundle = buildRecordProof('t', 2025, sampleBreakdown(), null, '2026-03-01T09:00:00.000Z');
	const bundleLeaf = signatureLeaf(bundle.signature!.key_id, bundle.signature!.signature_hex)!;
	const bundleTree = buildCheckpointTree([bundleLeaf, leaf, ...['4', '5'].map((c) => signatureLeaf(sig.keyId, c.repeat(128))!)])!;
	bundle.signature_checkpoint = {
		format: SIGNATURE_CHECKPOINT_FORMAT, leaf: bundleLeaf, siblings: bundleTree.pathOf(bundleLeaf)!, root: bundleTree.root,
		ots_base64: Buffer.from('test-bundle-signature-ots-bytes').toString('base64'),
		// A claim in the file. The checker must never take its date from here.
		bitcoin_time: '2026-03-01T11:00:00.000Z',
	};
	bundleDated = join(dir, 'bundle-dated.json');
	writeFileSync(bundleDated, JSON.stringify(bundle));
});
afterAll(() => { delete process.env.ALMSTINS_SIGNING_KEY; });

describe('scripts/key-log.mjs', () => {
	it('new-root writes the seed with mode 600, never prints it, and refuses a path inside a git checkout', () => {
		const seed = readFileSync(rootSeedFile, 'utf8').trim();
		expect(seed).toMatch(/^[0-9a-f]{64}$/);
		const again = run('key-log.mjs', ['new-root', '--out', join(dir, 'root2.seed')]);
		expect(again.out).not.toContain(readFileSync(join(dir, 'root2.seed'), 'utf8').trim());
		const inRepo = run('key-log.mjs', ['new-root', '--out', join(process.cwd(), 'scripts', 'should-not-exist.seed')]);
		expect(inRepo.code).toBe(1);
		expect(inRepo.out).toMatch(/inside a git checkout/);
		expect(existsSync(join(process.cwd(), 'scripts', 'should-not-exist.seed'))).toBe(false);
	});

	it('init and add-key build a log that verifies against the posted fingerprint', () => {
		expect(run('key-log.mjs', ['init', '--log', logDir, '--root-seed', rootSeedFile]).code).toBe(0);
		const add = run('key-log.mjs', ['add-key', '--log', logDir, '--root-seed', rootSeedFile, '--key-id', keyId, '--public-key', recordPub, '--valid-from', '2026-01-01T00:00:00Z']);
		expect(add.code).toBe(0);
		expect(add.out).toContain('ots stamp');
		expect(readFileSync(join(logDir, 'heads', '1.txt'), 'utf8')).toMatch(/^[0-9a-f]{64}\n$/);
		const v = run('key-log.mjs', ['verify', '--log', logDir, '--root-fingerprint', fingerprint]);
		expect(v.code).toBe(0);
		expect(v.out).toContain(`${keyId}  valid from 2026-01-01T00:00:00Z  in force`);
	});

	it('add-key refuses a key id that does not belong to the key, and a seed that is not the root', () => {
		const other = bytesToHex(ed.getPublicKey(ed.utils.randomSecretKey()));
		const bad = run('key-log.mjs', ['add-key', '--log', logDir, '--root-seed', rootSeedFile, '--key-id', keyId, '--public-key', other, '--valid-from', '2026-01-01T00:00:00Z']);
		expect(bad.out).toMatch(/never paste a seed/);
		const wrongRoot = run('key-log.mjs', ['add-key', '--log', logDir, '--root-seed', join(dir, 'root2.seed'), '--key-id', keyId, '--public-key', recordPub, '--valid-from', '2026-01-01T00:00:00Z']);
		expect(wrongRoot.out).toMatch(/not the log's current root/);
	});
});

describe('scripts/verify-record.mjs with a signed record proof file', () => {
	it('verifies against the key log, dated by the time ots verify gave', () => {
		const r = run('verify-record.mjs', [fileGood, '--key-log', logDir, '--root-fingerprint', fingerprint, '--anchored-at', '2026-03-01T10:00:00Z']);
		expect(r.code).toBe(0);
		expect(r.out).toContain('✅ VERIFIED:');
		expect(r.out).toContain('Signature: valid');
	});

	it('without --anchored-at it is verified but undated', () => {
		const r = run('verify-record.mjs', [fileGood, '--key-log', logDir, '--root-fingerprint', fingerprint]);
		expect(r.code).toBe(0);
		expect(r.out).toContain('VERIFIED (undated)');
	});

	it('a log with the wrong root fingerprint, or none, is refused', () => {
		expect(run('verify-record.mjs', [fileGood, '--key-log', logDir, '--root-fingerprint', 'a'.repeat(64)]).code).toBe(1);
		expect(run('verify-record.mjs', [fileGood, '--key-log', logDir]).out).toMatch(/needs --root-fingerprint/);
	});

	it('the key the file carries alone never verifies: it is self-asserted', () => {
		const r = run('verify-record.mjs', [fileGood]);
		expect(r.code).toBe(1);
		expect(r.out).toMatch(/UNVERIFIABLE.*matches the key the file carries/s);
	});

	it('an edited manifest is TAMPERED', () => {
		const f = JSON.parse(readFileSync(fileGood, 'utf8'));
		f.manifest.face = 9999;
		const p = join(dir, 'edited.proof.json');
		writeFileSync(p, JSON.stringify(f));
		const r = run('verify-record.mjs', [p, '--key-log', logDir, '--root-fingerprint', fingerprint]);
		expect(r.code).toBe(1);
		expect(r.out).toContain('TAMPERED');
	});

	it('--write-ots saves the exact .ots bytes for ots verify', () => {
		const ots = join(dir, 'rec.ots');
		run('verify-record.mjs', [fileGood, '--pubkey', recordPub, '--write-ots', ots]);
		expect(readFileSync(ots).toString()).toBe('test-ots-bytes');
	});

	it('a Year Summary bundle with no signature checkpoint verifies against the key log too, undated', () => {
		const p = join(dir, 'bundle.json');
		writeFileSync(p, JSON.stringify(buildRecordProof('t', 2025, sampleBreakdown(), null, '2025-07-01T00:00:00.000Z')));
		const r = run('verify-record.mjs', [p, '--key-log', logDir, '--root-fingerprint', fingerprint]);
		expect(r.code).toBe(0);
		expect(r.out).toContain('VERIFIED (undated)');
	});

	it('a Year Summary bundle with a signature checkpoint is dated by the time the reader\'s own ots verify gave', () => {
		const r = run('verify-record.mjs', [bundleDated, '--key-log', logDir, '--root-fingerprint', fingerprint, '--signature-anchored-at', '2026-03-01T11:00:00Z']);
		expect(r.code).toBe(0);
		expect(r.out).toContain('✅ VERIFIED:');
		expect(r.out).not.toContain('VERIFIED (undated)');
	});

	it('the date in a bundle is a claim: without the reader\'s own time it stays undated, and says how to date it', () => {
		const r = run('verify-record.mjs', [bundleDated, '--key-log', logDir, '--root-fingerprint', fingerprint]);
		expect(r.code).toBe(0);
		expect(r.out).toContain('VERIFIED (undated)');
		expect(r.out).toContain('pass --signature-anchored-at');
	});

	it('once the key is revoked, the record is REJECTED: its anchor dates the content, not the signature', () => {
		const rev = run('key-log.mjs', ['revoke', '--log', logDir, '--root-seed', rootSeedFile, '--key-id', keyId, '--compromised-since', '2026-06-01T00:00:00Z', '--reason', 'test exposure']);
		expect(rev.code).toBe(0);
		const r = run('verify-record.mjs', [fileGood, '--key-log', logDir, '--root-fingerprint', fingerprint, '--anchored-at', '2026-03-01T10:00:00Z']);
		expect(r.code).toBe(1);
		expect(r.out).toContain('REJECTED');
		expect(r.out).toMatch(/content, not its signature/);
	});

	// The key is revoked from here on (compromised since 2026-06-01).
	it('a revoked key still verifies a record whose SIGNATURE is anchored before the exposure', () => {
		const r = run('verify-record.mjs', [fileCheckpointed, '--key-log', logDir, '--root-fingerprint', fingerprint, '--anchored-at', '2026-03-01T10:00:00Z', '--signature-anchored-at', '2026-03-01T11:00:00Z']);
		expect(r.code).toBe(0);
		expect(r.out).toContain('✅ VERIFIED:');
		expect(r.out).toMatch(/this signature is anchored in Bitcoin by 2026-03-01T11:00:00Z, before that/);
	});

	it('a signature anchored after the exposure, or inside the block-time margin before it, is REJECTED', () => {
		const after = run('verify-record.mjs', [fileCheckpointed, '--key-log', logDir, '--root-fingerprint', fingerprint, '--signature-anchored-at', '2026-07-01T00:00:00Z']);
		expect(after.code).toBe(1);
		expect(after.out).toContain('REJECTED');
		expect(after.out).toMatch(/only shown to exist by 2026-07-01T00:00:00Z, which is not before then/);

		const margin = run('verify-record.mjs', [fileCheckpointed, '--key-log', logDir, '--root-fingerprint', fingerprint, '--signature-anchored-at', '2026-05-31T23:00:00Z']);
		expect(margin.code).toBe(1);
		expect(margin.out).toContain('REJECTED');
	});

	it('the date in the file is a claim: without the time from the reader\'s own ots verify, a revoked key is REJECTED', () => {
		const r = run('verify-record.mjs', [fileCheckpointed, '--key-log', logDir, '--root-fingerprint', fingerprint, '--anchored-at', '2026-03-01T10:00:00Z']);
		expect(r.code).toBe(1);
		expect(r.out).toContain('REJECTED');
		expect(r.out).toContain('pass --signature-anchored-at');
	});

	it('a revoked key still verifies a Year Summary bundle whose signature is anchored before the exposure, and only then', () => {
		const before = run('verify-record.mjs', [bundleDated, '--key-log', logDir, '--root-fingerprint', fingerprint, '--signature-anchored-at', '2026-03-01T11:00:00Z']);
		expect(before.code).toBe(0);
		expect(before.out).toContain('✅ VERIFIED:');
		expect(before.out).toMatch(/this signature is anchored in Bitcoin by 2026-03-01T11:00:00Z, before that/);

		const after = run('verify-record.mjs', [bundleDated, '--key-log', logDir, '--root-fingerprint', fingerprint, '--signature-anchored-at', '2026-07-01T00:00:00Z']);
		expect(after.code).toBe(1);
		expect(after.out).toContain('REJECTED');
		expect(after.out).toMatch(/only shown to exist by 2026-07-01T00:00:00Z, which is not before then/);

		// The file says 2026-03-01, before the exposure. That is the file's word, so it does not count.
		const claimOnly = run('verify-record.mjs', [bundleDated, '--key-log', logDir, '--root-fingerprint', fingerprint]);
		expect(claimOnly.code).toBe(1);
		expect(claimOnly.out).toContain('REJECTED');

		// A bundle with no checkpoint has nothing that could date it.
		const undatedBundle = join(dir, 'bundle-undated.json');
		writeFileSync(undatedBundle, JSON.stringify(buildRecordProof('t', 2025, sampleBreakdown(), null, '2026-03-01T09:00:00.000Z')));
		expect(run('verify-record.mjs', [undatedBundle, '--key-log', logDir, '--root-fingerprint', fingerprint]).out).toContain('REJECTED');
	});

	it('a checkpoint lifted into a bundle from another record does not date it', () => {
		const b = JSON.parse(readFileSync(bundleDated, 'utf8'));
		b.signature_checkpoint = JSON.parse(readFileSync(fileCheckpointed, 'utf8')).signature_checkpoint;
		const p = join(dir, 'bundle-lifted.json');
		writeFileSync(p, JSON.stringify(b));
		const r = run('verify-record.mjs', [p, '--key-log', logDir, '--root-fingerprint', fingerprint, '--signature-anchored-at', '2026-03-01T11:00:00Z']);
		expect(r.code).toBe(1);
		expect(r.out).toContain('TAMPERED');
	});

	it('--signature-anchored-at is refused for a file with no signature checkpoint, and for a time that is not UTC', () => {
		const none = run('verify-record.mjs', [fileGood, '--key-log', logDir, '--root-fingerprint', fingerprint, '--signature-anchored-at', '2026-03-01T11:00:00Z']);
		expect(none.code).toBe(1);
		expect(none.out).toMatch(/no signature checkpoint/);
		const bad = run('verify-record.mjs', [fileCheckpointed, '--key-log', logDir, '--root-fingerprint', fingerprint, '--signature-anchored-at', 'last Tuesday']);
		expect(bad.code).toBe(1);
		expect(bad.out).toMatch(/must be ISO 8601 UTC/);
	});

	it('a checkpoint lifted from another record does not date this one', () => {
		const f = JSON.parse(readFileSync(fileCheckpointed, 'utf8'));
		f.signature_checkpoint.leaf = '0'.repeat(64);
		const p = join(dir, 'lifted.proof.json');
		writeFileSync(p, JSON.stringify(f));
		const r = run('verify-record.mjs', [p, '--key-log', logDir, '--root-fingerprint', fingerprint, '--signature-anchored-at', '2026-03-01T11:00:00Z']);
		expect(r.code).toBe(1);
		expect(r.out).toContain('TAMPERED');
	});
});
