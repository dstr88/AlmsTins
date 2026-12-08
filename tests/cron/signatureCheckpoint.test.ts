import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';

/**
 * GET /api/cron/signature-checkpoint: the hourly run that gives new signatures a Bitcoin
 * timestamp of their own. The receivables registry runs over its real SQL
 * (tests/helpers/receivablesDbFake.ts); the calendars are a stand-in, so nothing leaves the test.
 * The other products' tables are not built here: their sources are stand-ins too. The key is a
 * fixed test seed; all names and amounts are invented.
 */

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({
  db: { execute: (s: any) => holder.db.execute(s), batch: (s: any, m?: any) => holder.db.batch(s, m) },
}));
vi.mock('@/lib/receivables/server/fingerprintBackfill', () => ({
  kickFingerprintBackfill: () => {},
  backfillWithin: async () => ({ fingerprints: 'off' }),
}));
const cal = vi.hoisted(() => ({
  stamps: [] as string[],
  upgrades: 0,
  stampFails: false,
  confirmAt: null as string | null,
  upgradeFails: false,
}));
vi.mock('@/lib/rwaProof/anchorOpenTimestamps', () => ({
  OpenTimestampsAnchor: class {
    readonly type = 'opentimestamps';
    async stamp(digest: string) {
      if (cal.stampFails) throw new Error('calendars down');
      cal.stamps.push(digest);
      return { type: 'opentimestamps', digest, receipt: 'b3Rz', anchoredAt: null };
    }
    async upgrade(receipt: any) {
      cal.upgrades++;
      if (cal.upgradeFails) throw new Error('calendars down');
      return cal.confirmAt ? { ...receipt, anchoredAt: cal.confirmAt } : receipt;
    }
  },
}));
const other = vi.hoisted(() => ({ cairnThrows: false }));
vi.mock('@/lib/cairnRegistry', () => ({
  CAIRN_SIGNATURES: { source: 'cairn', tables: [], ensure: async () => { if (other.cairnThrows) throw new Error('tables not ready'); } },
}));
vi.mock('@/lib/recordProof/store', () => ({
  RECORD_PROOF_SIGNATURES: { source: 'record_proofs', tables: [], ensure: async () => {} },
}));

const SEED = '4f3edf983ac636a65a842ce7c78d9aa706d3b113b37e1e0e6a9a1b2c3d4e5f60';
const SECRET = 'test-cron-secret';
const OWNER = 'tenant-owner';
const invoice = (n: number) => ({ supplier: 'Example Supplier Co', buyer: 'Example Buyer Co', invoiceNo: `TEST-${n}`, face: 1000 + n, currency: 'USD', isTest: true });

let fake: ReceivablesDbFake;
let reg: typeof import('../../src/lib/receivablesRegistry');

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv('CRON_SECRET', SECRET);
  vi.stubEnv('ALMSTINS_SIGNING_KEY', SEED);
  vi.stubEnv('ALMSTINS_SIGNING_PUBKEY', '');
  vi.stubEnv('ALMSTINS_SIGNING_RETIRED_PUBKEYS', '');
  vi.stubEnv('RECEIVABLES_FINGERPRINT_KEY', '');
  Object.assign(cal, { stamps: [], upgrades: 0, stampFails: false, confirmAt: null, upgradeFails: false });
  other.cairnThrows = false;
  fake = createReceivablesDbFake();
  holder.db = fake;
  reg = await import('../../src/lib/receivablesRegistry');
  await reg.ensureReceivablesTables();
});
afterEach(() => { vi.unstubAllEnvs(); });

async function run(headers: Record<string, string> = { 'x-cron-secret': SECRET }) {
  const mod: any = await import('../../src/pages/api/cron/signature-checkpoint.ts');
  const res: Response = await mod.GET({ request: new Request('https://almstins.com/api/cron/signature-checkpoint', { headers }) });
  return { status: res.status, body: await res.json() };
}
async function created(n: number) {
  const r = await reg.createReceivable(OWNER, invoice(n) as any);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
}

describe('GET /api/cron/signature-checkpoint', () => {
  it('refuses a call without the cron secret, and touches nothing', async () => {
    await created(1);
    expect((await run({})).status).toBe(401);
    expect((await run({ 'x-cron-secret': 'wrong' })).status).toBe(401);
    vi.stubEnv('CRON_SECRET', '');
    expect((await run({ 'x-cron-secret': '' })).status).toBe(401);
    expect(cal.stamps).toHaveLength(0);
  });

  it('seals every stored signature into one checkpoint with one request to the calendars', async () => {
    for (let n = 1; n <= 5; n++) await created(n);
    const { status, body } = await run();
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, signatures: 5, waiting: 0, sealed: 1, stampFailed: 0, unreadable: 0, sourcesSkipped: 0, more: false });
    expect(cal.stamps).toHaveLength(1);
    expect(fake.rows('signature_checkpoints')).toHaveLength(1);
    expect(fake.rows('signature_checkpoints')[0].root).toBe(cal.stamps[0]);
    expect(fake.rows('signature_checkpoint_leaves')).toHaveLength(5);
  });

  it('a run with nothing new stamps nothing', async () => {
    await created(1);
    await run();
    const again = await run();
    expect(again.body).toMatchObject({ ok: true, signatures: 0, waiting: 0, sealed: 0 });
    expect(cal.stamps).toHaveLength(1);
    expect(fake.rows('signature_checkpoints')).toHaveLength(1);
  });

  it('a record signed after a checkpoint goes into the next one', async () => {
    await created(1);
    await run();
    await created(2);
    const next = await run();
    expect(next.body).toMatchObject({ signatures: 1, sealed: 1 });
    expect(fake.rows('signature_checkpoints')).toHaveLength(2);
    expect(fake.rows('signature_checkpoint_leaves')).toHaveLength(2);
  });

  it('when the calendars fail, nothing is written and the signatures wait for the next run', async () => {
    await created(1);
    cal.stampFails = true;
    const failed = await run();
    expect(failed.status).toBe(200);
    expect(failed.body).toMatchObject({ ok: true, signatures: 0, waiting: 1, sealed: 0, stampFailed: 1 });
    expect(fake.rows('signature_checkpoints')).toHaveLength(0);

    cal.stampFails = false;
    expect((await run()).body).toMatchObject({ signatures: 1, waiting: 0, sealed: 1 });
  });

  it('asks about an unconfirmed checkpoint each run and stores the receipt once Bitcoin confirms', async () => {
    await created(1);
    await run();
    const pending = await run();
    expect(pending.body).toMatchObject({ checked: 1, confirmed: 0, failed: 0 });
    expect(JSON.parse(String(fake.rows('signature_checkpoints')[0].anchor_json)).anchoredAt).toBeNull();

    cal.confirmAt = '2026-12-08T12:00:00.000Z';
    const confirmed = await run();
    expect(confirmed.body).toMatchObject({ checked: 1, confirmed: 1 });
    expect(JSON.parse(String(fake.rows('signature_checkpoints')[0].anchor_json)).anchoredAt).toBe('2026-12-08T12:00:00.000Z');

    const after = await run();
    expect(after.body).toMatchObject({ checked: 0, confirmed: 0 });
  });

  it('a calendar fault while confirming is counted and asked again, never stored', async () => {
    await created(1);
    await run();
    cal.upgradeFails = true;
    expect((await run()).body).toMatchObject({ checked: 1, confirmed: 0, failed: 1 });
    cal.upgradeFails = false;
    cal.confirmAt = '2026-12-08T12:00:00.000Z';
    expect((await run()).body).toMatchObject({ checked: 1, confirmed: 1, failed: 0 });
  });

  it('a product whose tables cannot be read is skipped this run; the others are still sealed', async () => {
    await created(1);
    other.cairnThrows = true;
    const { body } = await run();
    expect(body).toMatchObject({ ok: true, signatures: 1, sealed: 1, sourcesSkipped: 1 });
  });

  it('answers with counts and true or false only: no id, hash, key or name', async () => {
    const r = await created(1);
    const { body } = await run();
    for (const [key, value] of Object.entries(body)) {
      expect(['number', 'boolean'], key).toContain(typeof value);
    }
    const text = JSON.stringify(body);
    expect(text).not.toContain(r.id);
    expect(text).not.toContain(cal.stamps[0]);
    expect(text).not.toContain(OWNER);
  });
});
