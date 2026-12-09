import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';

/**
 * The signature checkpoint's storage, run over the receivables registry's real SQL
 * (tests/helpers/receivablesDbFake.ts): which signatures wait, what one checkpoint stores, and
 * what a proof file gets back. No calendar is called: the stamp is a stand-in. The key is a fixed
 * test seed that signs nothing outside this suite; all names and amounts are invented.
 */

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({
  db: { execute: (s: any) => holder.db.execute(s), batch: (s: any, m?: any) => holder.db.batch(s, m) },
}));
vi.mock('@/lib/receivables/server/fingerprintBackfill', () => ({
  kickFingerprintBackfill: () => {},
  backfillWithin: async () => ({ fingerprints: 'off' }),
}));
vi.mock('@/lib/rwaProof/anchorOpenTimestamps', () => ({
  OpenTimestampsAnchor: class {
    readonly type = 'opentimestamps';
    async stamp(): Promise<never> { throw new Error('no stamping here'); }
    async upgrade(): Promise<never> { throw new Error('no upgrading here'); }
  },
}));

const SEED = '4f3edf983ac636a65a842ce7c78d9aa706d3b113b37e1e0e6a9a1b2c3d4e5f60';
const OWNER = 'tenant-owner';
const invoice = (n: number) => ({ supplier: 'Example Supplier Co', buyer: 'Example Buyer Co', invoiceNo: `TEST-${n}`, face: 1000 + n, currency: 'USD', isTest: true });

let fake: ReceivablesDbFake;
let reg: typeof import('../../src/lib/receivablesRegistry');
let store: typeof import('../../src/lib/anchoring/server/signatureCheckpoints');
let rules: typeof import('../../src/lib/anchoring/signatureCheckpoint');

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv('ALMSTINS_SIGNING_KEY', SEED);
  vi.stubEnv('ALMSTINS_SIGNING_PUBKEY', '');
  vi.stubEnv('ALMSTINS_SIGNING_RETIRED_PUBKEYS', '');
  vi.stubEnv('RECEIVABLES_FINGERPRINT_KEY', '');
  fake = createReceivablesDbFake();
  holder.db = fake;
  reg = await import('../../src/lib/receivablesRegistry');
  store = await import('../../src/lib/anchoring/server/signatureCheckpoints');
  rules = await import('../../src/lib/anchoring/signatureCheckpoint');
  await reg.ensureReceivablesTables();
});
afterEach(() => { vi.unstubAllEnvs(); });

async function created(n: number) {
  const r = await reg.createReceivable(OWNER, invoice(n) as any);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
}
const stamp = (anchoredAt?: string) => async (root: string) => ({
  type: 'opentimestamps' as const, digest: root, receipt: Buffer.from(`ots-for-${root.slice(0, 8)}`).toString('base64'),
  anchoredAt: anchoredAt ?? null, // null until Bitcoin confirms, as the real stamp gives it
});
const signatureOf = (id: string) => {
  const s = JSON.parse(String(fake.rows('receivables').find((x) => x.id === id)!.signature_json));
  return { keyId: s.keyId as string, signatureHex: s.signatureHex as string };
};
const squash = (sql: string) => sql.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();

describe('the tables', () => {
  it('migrations-pg/0087 is the same statements the code runs on first use', () => {
    const file = readFileSync(join(process.cwd(), 'migrations-pg', '0087_signature_checkpoints.sql'), 'utf8');
    const fromFile = file.replace(/--[^\n]*/g, '').split(';').map(squash).filter(Boolean);
    expect(fromFile).toEqual(store.SIGNATURE_CHECKPOINT_DDL.map(squash));
  });

  it('neither table has a tenant column: a row names a record and holds hashes, nothing else', () => {
    for (const ddl of store.SIGNATURE_CHECKPOINT_DDL) expect(ddl).not.toMatch(/tenant|user_id|email|address/i);
  });
});

describe('listUncheckpointed', () => {
  it('finds every signed record once, with the leaf of its own signature', async () => {
    const a = await created(1);
    const b = await created(2);
    const found = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    expect(found.unreadable).toBe(0);
    const mine = found.signatures.filter((s) => s.kind === 'receivable');
    expect(mine.map((s) => s.recordId).sort()).toEqual([a.id, b.id].sort());
    for (const s of mine) {
      const sig = signatureOf(s.recordId);
      expect(s.source).toBe('receivables');
      expect(s.keyId).toBe(sig.keyId);
      expect(s.leaf).toBe(rules.signatureLeaf(sig.keyId, sig.signatureHex));
      expect(s.ref).toBe(String(fake.rows('receivables').find((x) => x.id === s.recordId)!.digest));
    }
  });

  it('stops at the limit, and a later call takes the rest once the first are sealed', async () => {
    for (let n = 1; n <= 5; n++) await created(n);
    const first = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 2);
    expect(first.signatures).toHaveLength(2);
    await store.sealCheckpoint(first.signatures, stamp());
    const rest = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    expect(rest.signatures).toHaveLength(3);
    const seen = new Set(first.signatures.map((s) => s.recordId));
    expect(rest.signatures.some((s) => seen.has(s.recordId))).toBe(false);
  });

  it('counts a stored signature it cannot read and leaves it out, never guessing', async () => {
    const a = await created(1);
    const b = await created(2);
    fake.rows('receivables').find((x) => x.id === a.id)!.signature_json = '{not json';
    const found = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    expect(found.unreadable).toBe(1);
    expect(found.signatures.map((s) => s.recordId)).toEqual([b.id]);
  });

  it('an unsigned record is not waiting for anything', async () => {
    const a = await created(1);
    fake.rows('receivables').find((x) => x.id === a.id)!.signature_json = null;
    const found = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    expect(found.signatures).toHaveLength(0);
    expect(found.unreadable).toBe(0);
  });
});

describe('sealCheckpoint', () => {
  it('stores one checkpoint and one path per signature, in one transaction, and leaves nothing waiting', async () => {
    for (let n = 1; n <= 4; n++) await created(n);
    const { signatures } = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    const before = fake.dataBatches().length;
    const res = await store.sealCheckpoint(signatures, stamp());
    expect(res.sealed).toBe(true);
    if (!res.sealed) return;
    expect(res.leaves).toBe(4);
    expect(fake.dataBatches().length).toBe(before + 1);

    const checkpoints = fake.rows('signature_checkpoints');
    expect(checkpoints).toHaveLength(1);
    expect(checkpoints[0].root).toBe(res.root);
    expect(checkpoints[0].leaf_count).toBe(4);
    expect(JSON.parse(String(checkpoints[0].anchor_json)).digest).toBe(res.root);
    expect(fake.rows('signature_checkpoint_leaves')).toHaveLength(4);
    for (const leaf of fake.rows('signature_checkpoint_leaves')) expect(leaf.checkpoint_id).toBe(res.checkpointId);

    expect((await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100)).signatures).toHaveLength(0);
  });

  it('a stamp that fails writes nothing, and the same signatures are still waiting', async () => {
    await created(1);
    const { signatures } = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    const res = await store.sealCheckpoint(signatures, async () => { throw new Error('calendars down'); });
    expect(res).toEqual({ sealed: false, reason: 'stamp_failed', error: 'calendars down' });
    expect(fake.rows('signature_checkpoints')).toHaveLength(0);
    expect(fake.rows('signature_checkpoint_leaves')).toHaveLength(0);
    expect((await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100)).signatures).toHaveLength(1);
  });

  it('never stamps a tree over nothing', async () => {
    let asked = 0;
    const res = await store.sealCheckpoint([], async (root) => { asked++; return stamp()(root); });
    expect(res).toEqual({ sealed: false, reason: 'nothing' });
    expect(asked).toBe(0);
  });

  it('a signature sealed twice keeps its first checkpoint: the earlier date is the better one', async () => {
    const a = await created(1);
    const { signatures } = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    const first = await store.sealCheckpoint(signatures, stamp());
    await created(2);
    const again = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    await store.sealCheckpoint([...signatures, ...again.signatures], stamp());
    const row = fake.rows('signature_checkpoint_leaves').find((x) => x.record_id === a.id)!;
    expect(first.sealed && row.checkpoint_id === first.checkpointId).toBe(true);
    expect(fake.rows('signature_checkpoint_leaves')).toHaveLength(2);
  });
});

describe('confirming a checkpoint', () => {
  it('a checkpoint is pending until its receipt carries a Bitcoin time', async () => {
    await created(1);
    const { signatures } = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    const res = await store.sealCheckpoint(signatures, stamp());
    if (!res.sealed) throw new Error('not sealed');
    const pending = await store.listPendingCheckpoints();
    expect(pending.map((p) => p.id)).toEqual([res.checkpointId]);

    const receipt = JSON.parse(pending[0].anchorJson);
    await store.setCheckpointAnchor(res.checkpointId, JSON.stringify({ ...receipt, anchoredAt: '2026-12-08T12:00:00.000Z' }));
    expect(await store.listPendingCheckpoints()).toEqual([]);
  });
});

describe('getSignatureCheckpoint', () => {
  it('gives a record the path from its own signature to the stamped root', async () => {
    const made = [] as Array<{ id: string; digest: string }>;
    for (let n = 1; n <= 6; n++) made.push(await created(n));
    const { signatures } = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    const res = await store.sealCheckpoint(signatures, stamp('2026-12-08T12:00:00.000Z'));
    if (!res.sealed) throw new Error('not sealed');

    for (const r of made) {
      const sig = signatureOf(r.id);
      const cp = await store.getSignatureCheckpoint({ source: 'receivables', kind: 'receivable', recordId: r.id, ref: r.digest }, sig);
      expect(cp).not.toBeNull();
      expect(cp!.root).toBe(res.root);
      expect(cp!.bitcoin_time).toBe('2026-12-08T12:00:00.000Z');
      expect(cp!.ots_base64).toBe(Buffer.from(`ots-for-${res.root.slice(0, 8)}`).toString('base64'));
      expect(rules.checkSignatureCheckpoint(cp, sig.keyId, sig.signatureHex)).toBe('ok');
    }
  });

  it('a pending checkpoint is handed out with no Bitcoin time', async () => {
    const r = await created(1);
    const { signatures } = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    await store.sealCheckpoint(signatures, stamp());
    const cp = await store.getSignatureCheckpoint({ source: 'receivables', kind: 'receivable', recordId: r.id, ref: r.digest }, signatureOf(r.id));
    expect(cp!.bitcoin_time).toBeNull();
  });

  it('gives nothing before a checkpoint exists, for another record, or for a signature that is not the stored one', async () => {
    const a = await created(1);
    const where = { source: 'receivables', kind: 'receivable', recordId: a.id, ref: a.digest };
    expect(await store.getSignatureCheckpoint(where, signatureOf(a.id))).toBeNull();

    const { signatures } = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    await store.sealCheckpoint(signatures, stamp());
    expect(await store.getSignatureCheckpoint({ ...where, recordId: 'no-such-record' }, signatureOf(a.id))).toBeNull();
    expect(await store.getSignatureCheckpoint({ ...where, kind: 'claim' }, signatureOf(a.id))).toBeNull();
    expect(await store.getSignatureCheckpoint({ ...where, source: 'another-product' }, signatureOf(a.id))).toBeNull();
    expect(await store.getSignatureCheckpoint(where, { keyId: signatureOf(a.id).keyId, signatureHex: 'c'.repeat(128) })).toBeNull();
  });

  it('a stored receipt that is not for the stored root is never handed out', async () => {
    const a = await created(1);
    const { signatures } = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    await store.sealCheckpoint(signatures, stamp());
    fake.rows('signature_checkpoints')[0].anchor_json = JSON.stringify({ type: 'opentimestamps', digest: 'd'.repeat(64), receipt: 'eA==' });
    const cp = await store.getSignatureCheckpoint({ source: 'receivables', kind: 'receivable', recordId: a.id, ref: a.digest }, signatureOf(a.id));
    expect(cp).toBeNull();
  });
});

describe('listSignatureCheckpoints', () => {
  it('gives several records their checkpoints in the order asked, exactly as the single read does, and null where there is none', async () => {
    const a = await created(1);
    const b = await created(2);
    const { signatures } = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    await store.sealCheckpoint(signatures, stamp('2026-12-08T12:00:00.000Z'));
    const c = await created(3); // made after the run: no checkpoint yet

    const ask = [c, a, b].map((r) => ({ recordId: r.id, ref: r.digest, ...signatureOf(r.id) }));
    const from = fake.log.length;
    const got = await store.listSignatureCheckpoints('receivables', 'receivable', [
      ...ask,
      { recordId: a.id, ref: a.digest, keyId: signatureOf(a.id).keyId, signatureHex: 'c'.repeat(128) }, // not the stored signature
      { recordId: a.id, ref: 'e'.repeat(64), ...signatureOf(a.id) },                                    // not the stored digest
      { recordId: 'no-such-record', ref: a.digest, ...signatureOf(a.id) },
    ]);
    expect(got).toHaveLength(6);
    expect(got[0]).toBeNull();
    for (const [i, r] of [[1, a], [2, b]] as const) {
      expect(got[i]).toEqual(await store.getSignatureCheckpoint({ source: 'receivables', kind: 'receivable', recordId: r.id, ref: r.digest }, signatureOf(r.id)));
      expect(rules.checkSignatureCheckpoint(got[i], signatureOf(r.id).keyId, signatureOf(r.id).signatureHex)).toBe('ok');
    }
    expect(got.slice(3)).toEqual([null, null, null]);
    // One read for the whole list, not one per record.
    expect(fake.log.slice(from).filter((x) => /FROM signature_checkpoint_leaves/.test(x.sql) && /IN \(/.test(x.sql))).toHaveLength(1);
  });

  it('another product\'s tag or another kind finds nothing, and an empty list reads nothing', async () => {
    const a = await created(1);
    const { signatures } = await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100);
    await store.sealCheckpoint(signatures, stamp());
    const one = [{ recordId: a.id, ref: a.digest, ...signatureOf(a.id) }];
    expect(await store.listSignatureCheckpoints('another-product', 'receivable', one)).toEqual([null]);
    expect(await store.listSignatureCheckpoints('receivables', 'claim', one)).toEqual([null]);
    const from = fake.log.length;
    expect(await store.listSignatureCheckpoints('receivables', 'receivable', [])).toEqual([]);
    expect(fake.log.slice(from)).toEqual([]);
  });
});

describe('a product source tag', () => {
  it('each product has its own, and the shared module names none of them', async () => {
    const { RECEIVABLES_SIGNATURE_SOURCE } = await import('../../src/lib/receivables/signatureSpec');
    const { RECORD_PROOF_SIGNATURE_SOURCE } = await import('../../src/lib/recordProof/signatureSpec');
    const cairn = await import('../../src/lib/cairn/signatureSpec');
    const tags = [RECEIVABLES_SIGNATURE_SOURCE, RECORD_PROOF_SIGNATURE_SOURCE, cairn.CAIRN_SIGNATURE_SOURCE];
    expect(new Set(tags).size).toBe(3);
    for (const f of ['signatureCheckpoint.ts', 'signatureSource.ts', 'server/signatureCheckpoints.ts']) {
      const text = readFileSync(join(process.cwd(), 'src', 'lib', 'anchoring', f), 'utf8');
      expect(text).not.toMatch(/receivable|cairn|milestone|record_proofs/i);
    }
  });
});

describe('the other products\' signatures', () => {
  const HEX = (c: string) => c.repeat(128);
  const KID = 'almstins-0123456789abcdef';

  it('a Year Summary record is found by its key id and signature columns, an unsigned one is not', async () => {
    const { RECORD_PROOF_SIGNATURES } = await import('../../src/lib/recordProof/store');
    await RECORD_PROOF_SIGNATURES.ensure();
    const insert = `INSERT INTO record_proofs (record_id, tenant_id, year, data_source, merkle_root, leaf_count, signing_key_id, signature_hex) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
    await holder.db.execute({ sql: insert, args: ['rec-signed', OWNER, 2025, 'lifecycle', 'a'.repeat(64), 3, KID, HEX('1')] });
    await holder.db.execute({ sql: insert, args: ['rec-unsigned', OWNER, 2025, 'lifecycle', 'b'.repeat(64), 3, null, null] });

    const found = await store.listUncheckpointed(RECORD_PROOF_SIGNATURES, 100);
    expect(found.signatures).toEqual([{
      source: 'record_proofs', kind: 'record', recordId: 'rec-signed', ref: 'a'.repeat(64), keyId: KID,
      leaf: rules.signatureLeaf(KID, HEX('1')),
    }]);
    await store.sealCheckpoint(found.signatures, stamp());
    expect((await store.listUncheckpointed(RECORD_PROOF_SIGNATURES, 100)).signatures).toEqual([]);
  });

  it('a schedule still in draft is left out; the sealed one is taken', async () => {
    const { CAIRN_SIGNATURES } = await import('../../src/lib/cairnRegistry');
    await CAIRN_SIGNATURES.ensure();
    const sigJson = (c: string) => JSON.stringify({ keyId: KID, alg: 'Ed25519', signatureHex: HEX(c), publicKeyHex: 'e'.repeat(64) });
    const insert = `INSERT INTO cairn_projects (id, tenant_id, signature_json, digest, signed_at) VALUES (?, ?, ?, ?, ?)`;
    await holder.db.execute({ sql: insert, args: ['draft-1', OWNER, sigJson('2'), 'c'.repeat(64), null] });
    await holder.db.execute({ sql: insert, args: ['sealed-1', OWNER, sigJson('3'), 'd'.repeat(64), '2026-12-01 10:00:00'] });

    const found = await store.listUncheckpointed(CAIRN_SIGNATURES, 100);
    expect(found.signatures.map((s) => [s.kind, s.recordId])).toEqual([['cairn_seal', 'sealed-1']]);
    expect(found.signatures[0].leaf).toBe(rules.signatureLeaf(KID, HEX('3')));
  });

  it('records of different products go into one tree and each keeps its own tag', async () => {
    const { RECORD_PROOF_SIGNATURES } = await import('../../src/lib/recordProof/store');
    await RECORD_PROOF_SIGNATURES.ensure();
    await holder.db.execute({
      sql: `INSERT INTO record_proofs (record_id, tenant_id, year, data_source, merkle_root, leaf_count, signing_key_id, signature_hex) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: ['rec-1', OWNER, 2025, 'lifecycle', 'a'.repeat(64), 3, KID, HEX('4')],
    });
    const r = await created(1);
    const all = [
      ...(await store.listUncheckpointed(reg.RECEIVABLES_SIGNATURES, 100)).signatures,
      ...(await store.listUncheckpointed(RECORD_PROOF_SIGNATURES, 100)).signatures,
    ];
    const res = await store.sealCheckpoint(all, stamp());
    expect(res.sealed && res.leaves).toBe(2);
    expect(fake.rows('signature_checkpoints')).toHaveLength(1);
    expect(fake.rows('signature_checkpoint_leaves').map((x) => x.source).sort()).toEqual(['receivables', 'record_proofs']);
    // The same id under another product's tag finds nothing.
    expect(await store.getSignatureCheckpoint({ source: 'record_proofs', kind: 'receivable', recordId: r.id, ref: r.digest }, signatureOf(r.id))).toBeNull();
  });
});
