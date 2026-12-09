import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';
import { sampleBreakdown } from './_fixture';

/**
 * The Bitcoin date of a Year Summary record's signature, as its owner gets it: in the bundle
 * (GET /api/year-summary/proof-bundle) and in the list of a year's records on the Year Summary
 * page. The record tables and the checkpoint tables are the real ones, run over the in-memory
 * stand-in for the database (tests/helpers/receivablesDbFake.ts); the session and the plan are
 * stubbed and no calendar is called. The key is a fixed test seed that signs nothing outside this
 * suite; every figure is invented.
 */

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({
  db: { execute: (s: any) => holder.db.execute(s), batch: (s: any, m?: any) => holder.db.batch(s, m) },
}));
const mem = vi.hoisted(() => ({ session: null as { tenantId: string; isDemo: boolean } | null, plan: 'unlimited' }));
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => mem.session }));
vi.mock('@/lib/subscriptions', () => ({ getActivePlan: async () => ({ id: mem.plan }) }));
vi.mock('@/lib/costBasisMethodSetting', () => ({ getCostBasisMethod: async () => 'fifo' }));
vi.mock('@/lib/annualBreakdown', async () => {
  const { sampleBreakdown: sample } = await import('./_fixture');
  return { buildAnnualBreakdown: async () => sample() };
});
vi.mock('@/lib/recordProof/identificationsStored', () => ({ loadBundleIdentifications: async () => null }));

const SEED = '4f3edf983ac636a65a842ce7c78d9aa706d3b113b37e1e0e6a9a1b2c3d4e5f60';
const OWNER = 'tenant-owner';
const OTHER = 'tenant-other';
const YEAR = 2024;

let fake: ReceivablesDbFake;
let build: typeof import('../../src/lib/recordProof/buildProof');
let records: typeof import('../../src/lib/recordProof/store');
let checkpoints: typeof import('../../src/lib/anchoring/server/signatureCheckpoints');
let dates: typeof import('../../src/lib/recordProof/server/signatureDate');
let verify: typeof import('../../src/lib/recordProof/verify');
let signing: typeof import('../../src/lib/recordProof/signing');

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv('ALMSTINS_SIGNING_KEY', SEED);
  vi.stubEnv('ALMSTINS_SIGNING_PUBKEY', '');
  vi.stubEnv('ALMSTINS_SIGNING_RETIRED_PUBKEYS', '');
  fake = createReceivablesDbFake();
  holder.db = fake;
  mem.session = { tenantId: OWNER, isDemo: false };
  mem.plan = 'unlimited';
  build = await import('../../src/lib/recordProof/buildProof');
  records = await import('../../src/lib/recordProof/store');
  checkpoints = await import('../../src/lib/anchoring/server/signatureCheckpoints');
  dates = await import('../../src/lib/recordProof/server/signatureDate');
  verify = await import('../../src/lib/recordProof/verify');
  signing = await import('../../src/lib/recordProof/signing');
});
afterEach(() => { vi.unstubAllEnvs(); });

/** A stored Year Summary record, made the way the PDF download makes one. */
async function stored(tenantId: string, generatedAt: string, year = YEAR) {
  const bundle = build.buildRecordProof(tenantId, year, { ...sampleBreakdown(), year }, null, generatedAt);
  await records.persistRecordProof(tenantId, bundle);
  return bundle;
}
const stamp = (anchoredAt: string | null = null) => async (root: string) => ({
  type: 'opentimestamps' as const, digest: root, receipt: Buffer.from(`ots-for-${root.slice(0, 8)}`).toString('base64'), anchoredAt,
});
/** One hourly run: every signature no checkpoint covers yet goes into one stamped tree. */
async function hourlyRun(anchoredAt: string | null = null) {
  const waiting = await checkpoints.listUncheckpointed(records.RECORD_PROOF_SIGNATURES, 100);
  const sealed = await checkpoints.sealCheckpoint(waiting.signatures, stamp(anchoredAt));
  if (!sealed.sealed) throw new Error(JSON.stringify(sealed));
  return sealed;
}
async function confirm(checkpointId: string, anchoredAt: string) {
  const row = fake.rows('signature_checkpoints').find((c) => c.id === checkpointId)!;
  await checkpoints.setCheckpointAnchor(checkpointId, JSON.stringify({ ...JSON.parse(row.anchor_json), anchoredAt }));
}
async function get(query: string) {
  const mod: any = await import('../../src/pages/api/year-summary/proof-bundle.ts');
  const res: Response = await mod.GET({ request: new Request(`https://almstins.com/api/year-summary/proof-bundle?${query}`) });
  return { res, status: res.status, body: await res.json() };
}
const keys = () => [{ key_id: signing.getSigningKeyId()!, public_key_hex: signing.getPublicKeyHex()! }];
const touchedCheckpoints = (from: number) => fake.log.slice(from).filter((s) => /signature_checkpoint/.test(s.sql) && !/^CREATE /i.test(s.sql));

describe('GET /api/year-summary/proof-bundle: the signature date in the bundle', () => {
  it('a record no checkpoint covers yet has no signature date, and still verifies', async () => {
    const rec = await stored(OWNER, '2025-02-01T10:00:00.000Z');
    const { status, body } = await get(`id=${rec.manifest.record_id}`);
    expect(status).toBe(200);
    expect('signature_checkpoint' in body).toBe(false);
    const o = verify.verifyBundle(body, keys());
    expect(o.verdict).toBe('verified');
    expect(o.checks.signature_checkpoint_present).toBe(false);
  });

  it('after the hourly run the bundle carries the checkpoint for its own signature, pending until Bitcoin confirms', async () => {
    const rec = await stored(OWNER, '2025-02-01T10:00:00.000Z');
    await stored(OWNER, '2025-02-01T10:05:00.000Z');
    await stored(OTHER, '2025-02-01T10:06:00.000Z');
    const run = await hourlyRun();

    const { status, body } = await get(`id=${rec.manifest.record_id}`);
    expect(status).toBe(200);
    const cp = body.signature_checkpoint;
    expect(cp.format).toBe('almstins-signature-checkpoint/v1');
    expect(cp.root).toBe(run.root);
    expect(cp.bitcoin_time).toBeNull();
    expect(Buffer.from(cp.ots_base64, 'base64').toString()).toBe(`ots-for-${run.root.slice(0, 8)}`);
    // The same manifest, signature and entries as before: the date is added beside them, not signed over.
    expect(body.manifest).toEqual(rec.manifest);
    expect(body.signature).toEqual(rec.signature);
    const o = verify.verifyBundle(body, keys());
    expect(o.verdict).toBe('verified');
    expect(o.checks.signature_checkpoint_present).toBe(true);

    await confirm(run.checkpointId, '2025-02-01T12:10:00.000Z');
    expect((await get(`id=${rec.manifest.record_id}`)).body.signature_checkpoint.bitcoin_time).toBe('2025-02-01T12:10:00.000Z');
  });

  it('?year= gives the newest record of the year, with its own checkpoint', async () => {
    await stored(OWNER, '2025-02-01T10:00:00.000Z');
    const newest = await stored(OWNER, '2025-03-01T10:00:00.000Z');
    await hourlyRun('2025-03-01T12:00:00.000Z');
    const { body } = await get(`year=${YEAR}`);
    expect(body.manifest.record_id).toBe(newest.manifest.record_id);
    expect(verify.verifyBundle(body, keys()).checks.signature_checkpoint_present).toBe(true);
  });

  it('another account cannot fetch the record, and the checkpoint tables are never read for it', async () => {
    const rec = await stored(OWNER, '2025-02-01T10:00:00.000Z');
    await hourlyRun('2025-02-01T12:00:00.000Z');
    mem.session = { tenantId: OTHER, isDemo: false };
    const from = fake.log.length;
    const { status, body } = await get(`id=${rec.manifest.record_id}`);
    expect(status).toBe(404);
    expect(JSON.stringify(body)).not.toContain('signature_checkpoint');
    expect(touchedCheckpoints(from)).toEqual([]);
  });

  it('a plan without the bundle is refused before anything is read', async () => {
    const rec = await stored(OWNER, '2025-02-01T10:00:00.000Z');
    await hourlyRun();
    mem.plan = 'pro';
    const from = fake.log.length;
    expect((await get(`id=${rec.manifest.record_id}`)).status).toBe(403);
    expect(fake.log.slice(from)).toEqual([]);
  });

  it('a fault reading the checkpoint never fails the download: the bundle comes without a date', async () => {
    const rec = await stored(OWNER, '2025-02-01T10:00:00.000Z');
    await hourlyRun('2025-02-01T12:00:00.000Z');
    fake.options.failDml = (sql) => /signature_checkpoint/.test(sql);
    const { status, body } = await get(`id=${rec.manifest.record_id}`);
    expect(status).toBe(200);
    expect('signature_checkpoint' in body).toBe(false);
    expect(verify.verifyBundle(body, keys()).verdict).toBe('verified');
  });

  it('a stored checkpoint that is not for this signature is left out, so no bundle fails its own check', async () => {
    const rec = await stored(OWNER, '2025-02-01T10:00:00.000Z');
    const other = await stored(OWNER, '2025-02-01T10:05:00.000Z');
    await hourlyRun('2025-02-01T12:00:00.000Z');
    const leaves = fake.rows('signature_checkpoint_leaves');
    const mine = leaves.find((l) => l.record_id === rec.manifest.record_id)!;
    const theirs = leaves.find((l) => l.record_id === other.manifest.record_id)!;

    // The other record's leaf under this record's name.
    const kept = { leaf: mine.leaf, path_json: mine.path_json };
    mine.leaf = theirs.leaf; mine.path_json = theirs.path_json;
    expect('signature_checkpoint' in (await get(`id=${rec.manifest.record_id}`)).body).toBe(false);

    // The right leaf with a path that does not lead to the stamped root.
    mine.leaf = kept.leaf; mine.path_json = JSON.stringify([{ hash: '0'.repeat(64), side: 'R' }]);
    expect('signature_checkpoint' in (await get(`id=${rec.manifest.record_id}`)).body).toBe(false);

    mine.path_json = kept.path_json;
    expect((await get(`id=${rec.manifest.record_id}`)).body.signature_checkpoint.leaf).toBe(kept.leaf);
  });

  it('a record made on demand by the request has no date yet, and the checkpoint tables are not read', async () => {
    const from = fake.log.length;
    const { status, body } = await get(`year=${YEAR}`);
    expect(status).toBe(200);
    expect(body.manifest.period).toBe(String(YEAR));
    expect('signature_checkpoint' in body).toBe(false);
    expect(touchedCheckpoints(from)).toEqual([]);
  });

  it('an unsigned record has no signature to date', async () => {
    vi.stubEnv('ALMSTINS_SIGNING_KEY', '');
    vi.resetModules();
    build = await import('../../src/lib/recordProof/buildProof');
    records = await import('../../src/lib/recordProof/store');
    const rec = await stored(OWNER, '2025-02-01T10:00:00.000Z');
    expect(rec.signature).toBeNull();
    const from = fake.log.length;
    const { status, body } = await get(`id=${rec.manifest.record_id}`);
    expect(status).toBe(200);
    expect(body.signature).toBeNull();
    expect('signature_checkpoint' in body).toBe(false);
    expect(touchedCheckpoints(from)).toEqual([]);
  });
});

describe('listYearRecords: the list on the Year Summary page', () => {
  it('lists the account\'s own records of the year, newest first, each with where its signature date stands', async () => {
    const first = await stored(OWNER, '2025-02-01T10:00:00.000Z');
    const second = await stored(OWNER, '2025-02-02T10:00:00.000Z');
    const run1 = await hourlyRun();
    await confirm(run1.checkpointId, '2025-02-02T12:10:00.000Z');
    const third = await stored(OWNER, '2025-02-03T10:00:00.000Z');
    await hourlyRun(); // stamped, Bitcoin has not confirmed it
    const fourth = await stored(OWNER, '2025-02-04T10:00:00.000Z'); // made since the last run
    await stored(OWNER, '2025-02-05T10:00:00.000Z', YEAR + 1);
    await stored(OTHER, '2025-02-06T10:00:00.000Z');

    const list = await dates.listYearRecords(OWNER, YEAR, 10);
    expect(list.total).toBe(4);
    expect(list.capped).toBe(false);
    expect(list.records).toEqual([
      { recordId: fourth.manifest.record_id, generatedAt: '2025-02-04T10:00:00.000Z', signatureDate: { state: 'none', bitcoinTime: null } },
      { recordId: third.manifest.record_id, generatedAt: '2025-02-03T10:00:00.000Z', signatureDate: { state: 'pending', bitcoinTime: null } },
      { recordId: second.manifest.record_id, generatedAt: '2025-02-02T10:00:00.000Z', signatureDate: { state: 'confirmed', bitcoinTime: '2025-02-02T12:10:00.000Z' } },
      { recordId: first.manifest.record_id, generatedAt: '2025-02-01T10:00:00.000Z', signatureDate: { state: 'confirmed', bitcoinTime: '2025-02-02T12:10:00.000Z' } },
    ]);

    // What the list says is what that record's bundle carries.
    for (const r of list.records) {
      const { body } = await get(`id=${r.recordId}`);
      const inBundle = body.signature_checkpoint ? (body.signature_checkpoint.bitcoin_time ? 'confirmed' : 'pending') : 'none';
      expect(inBundle, r.recordId).toBe(r.signatureDate.state);
    }
  });

  it('every record query names the account, and the checkpoint read names only records that query returned', async () => {
    const mine = await stored(OWNER, '2025-02-01T10:00:00.000Z');
    const theirs = await stored(OTHER, '2025-02-02T10:00:00.000Z');
    await hourlyRun('2025-02-02T12:00:00.000Z');
    const from = fake.log.length;
    await dates.listYearRecords(OWNER, YEAR, 10);
    const ran = fake.log.slice(from).filter((s) => /^SELECT/i.test(s.sql));
    const recordReads = ran.filter((s) => /FROM record_proofs/.test(s.sql));
    expect(recordReads.length).toBe(1);
    expect(recordReads[0].sql).toMatch(/WHERE tenant_id = \? AND year = \?/);
    expect(recordReads[0].args).toEqual([OWNER, YEAR]);
    const cpReads = ran.filter((s) => /signature_checkpoint_leaves/.test(s.sql));
    expect(cpReads.length).toBe(1);
    expect(cpReads[0].args).toContain(mine.manifest.record_id);
    expect(cpReads[0].args).not.toContain(theirs.manifest.record_id);
  });

  it('shows the newest few and says how many the year has', async () => {
    for (let d = 1; d <= 5; d++) await stored(OWNER, `2025-02-0${d}T10:00:00.000Z`);
    const few = await dates.listYearRecords(OWNER, YEAR, 2);
    expect(few.records.map((r) => r.generatedAt)).toEqual(['2025-02-05T10:00:00.000Z', '2025-02-04T10:00:00.000Z']);
    expect(few.total).toBe(5);
    expect((await dates.listYearRecords(OWNER, YEAR, 200)).records).toHaveLength(5);
    expect((await dates.listYearRecords(OWNER, YEAR + 3, 10))).toEqual({ records: [], total: 0, capped: false });
  });

  it('a fault reading the checkpoints lists the records with no date, and never fails the page', async () => {
    await stored(OWNER, '2025-02-01T10:00:00.000Z');
    await hourlyRun('2025-02-01T12:00:00.000Z');
    fake.options.failDml = (sql) => /signature_checkpoint/.test(sql);
    const list = await dates.listYearRecords(OWNER, YEAR, 10);
    expect(list.records.map((r) => r.signatureDate.state)).toEqual(['none']);
  });

  it('an unsigned record is listed as unsigned', async () => {
    vi.stubEnv('ALMSTINS_SIGNING_KEY', '');
    vi.resetModules();
    build = await import('../../src/lib/recordProof/buildProof');
    records = await import('../../src/lib/recordProof/store');
    dates = await import('../../src/lib/recordProof/server/signatureDate');
    await stored(OWNER, '2025-02-01T10:00:00.000Z');
    expect((await dates.listYearRecords(OWNER, YEAR, 10)).records[0].signatureDate).toEqual({ state: 'unsigned', bitcoinTime: null });
  });
});

describe('the wording, and where the page and the PDF use it', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

  it('says where each signature date stands, in plain words', async () => {
    const t = await import('../../src/lib/recordProof/signatureDateText');
    expect(t.signatureDateOf(false, null)).toEqual({ state: 'unsigned', bitcoinTime: null });
    expect(t.signatureDateOf(true, null)).toEqual({ state: 'none', bitcoinTime: null });
    expect(t.signatureDateOf(true, { bitcoin_time: null })).toEqual({ state: 'pending', bitcoinTime: null });
    expect(t.signatureDateOf(true, { bitcoin_time: '2025-02-02T12:10:00.000Z' })).toEqual({ state: 'confirmed', bitcoinTime: '2025-02-02T12:10:00.000Z' });
    expect(t.signatureDateLabel({ state: 'none', bitcoinTime: null })).toBe('No signature date yet');
    expect(t.signatureDateLabel({ state: 'pending', bitcoinTime: null })).toBe('Signature timestamped, waiting for Bitcoin');
    expect(t.signatureDateLabel({ state: 'confirmed', bitcoinTime: '2025-02-02T12:10:00.000Z' })).toBe('Signature dated in Bitcoin, 2025-02-02 12:10 UTC');
    expect(t.utcMinute('2026-12-08T17:54:09.123Z')).toBe('2026-12-08 17:54 UTC');
    expect(t.utcMinute('not a time')).toBe('not a time');
  });

  it('never calls a record safe, verified or guaranteed, and uses no dash as punctuation', async () => {
    const t = await import('../../src/lib/recordProof/signatureDateText');
    const all = [
      t.YEAR_RECORDS_COPY.title(2025), t.YEAR_RECORDS_COPY.intro, t.YEAR_RECORDS_COPY.hourNote, t.YEAR_RECORDS_COPY.empty(2025),
      t.YEAR_RECORDS_COPY.showAll(12), t.YEAR_RECORDS_COPY.capped(200), t.PDF_SIGNATURE_DATE_LINE, t.BUNDLE_SIGNATURE_NOT_CHECKED,
      t.bundleSignatureDateLine({ record_type: 'year_summary' }, true, null)!,
      ...(['unsigned', 'none', 'pending', 'confirmed'] as const).map((state) => t.signatureDateLabel({ state, bitcoinTime: state === 'confirmed' ? '2025-02-02T12:10:00.000Z' : null })),
    ].join(' ');
    expect(all).not.toMatch(/[—–]/);
    expect(all).not.toMatch(/\b(safe|guaranteed|verified|tamper-proof)\b/i);
  });

  it('the page lists the records only where the bundle button is shown, and the list links each record\'s own bundle', () => {
    const page = read('src/pages/year-summary.astro');
    expect(page).toMatch(/const yearRecords = canDownloadPdf && !isDemo && Number\.isInteger\(selectedYear\)\s*\? await listYearRecords\(tenantId, selectedYear,/);
    expect(page).toContain('{yearRecords && <YearRecords year={selectedYear} list={yearRecords} showingAll={showAllRecords} />}');
    const list = read('src/components/yearEnd/YearRecords.astro');
    expect(list).toContain('/api/year-summary/proof-bundle?id=${encodeURIComponent(r.recordId)}');
    expect(list).toContain("import './YearRecords.css';");
    expect(list).not.toMatch(/style=|<style/);
    // Design tokens only: no colour written into the stylesheet.
    expect(read('src/components/yearEnd/YearRecords.css')).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });

  it('the PDF prints the line for a signed record, from the wording module', () => {
    const report = read('src/pages/api/year-summary/report.ts');
    expect(report).toMatch(/if \(proof\.signature\) \{[\s\S]{0,300}\.text\(PDF_SIGNATURE_DATE_LINE,/);
  });
});
