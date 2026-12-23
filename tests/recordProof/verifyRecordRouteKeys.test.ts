import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as ed from '@noble/ed25519';
import { bytesToHex } from '@noble/hashes/utils.js';
import { buildRecordProof, type ProofBundle } from '@/lib/recordProof/buildProof';
import { deriveKeyId } from '@/lib/recordProof/signing';
import { verifyBundle } from '@/lib/recordProof/verify';
import { POST } from '@/pages/api/verify-record';
import { sampleBreakdown } from './_fixture';

/**
 * POST /api/verify-record checks a proof bundle against every key Almstins publishes, retired keys
 * included, as /verify-record does in the browser and as the same route already did for a signed
 * record file (Verify check, Dec 14, 2026).
 *
 * Found: a Year Summary bundle signed with a retired key that /.well-known/almstins-signing-key.json
 * still lists read "Genuine, unaltered" on the page and `unverifiable` / `unknown_key` from the API,
 * because the route gave bundles the current key only. After a key rotation every older bundle
 * would have failed through the API.
 *
 * Both keys are generated for this test and sign nothing outside it.
 */

const seedOld = ed.utils.randomSecretKey();
const seedNew = ed.utils.randomSecretKey();
const pubOld = bytesToHex(ed.getPublicKey(seedOld));
const b64 = (seed: Uint8Array) => Buffer.from(seed).toString('base64');
const saved: Record<string, string | undefined> = {};
const ENV = ['ALMSTINS_SIGNING_KEY', 'ALMSTINS_SIGNING_PUBKEY', 'ALMSTINS_SIGNING_RETIRED_PUBKEYS'] as const;

let oldBundle: ProofBundle;
let newBundle: ProofBundle;

beforeAll(() => {
  for (const k of ENV) saved[k] = process.env[k];
  delete process.env.ALMSTINS_SIGNING_PUBKEY;
  process.env.ALMSTINS_SIGNING_KEY = b64(seedOld);
  oldBundle = buildRecordProof('tenant-keys-1', 2024, sampleBreakdown(), null, '2026-11-01T00:00:00.000Z');
  process.env.ALMSTINS_SIGNING_KEY = b64(seedNew);
  process.env.ALMSTINS_SIGNING_RETIRED_PUBKEYS = `${deriveKeyId(pubOld)}:${pubOld}`;
  newBundle = buildRecordProof('tenant-keys-1', 2024, sampleBreakdown(), null, '2026-12-14T00:00:00.000Z');
});
afterAll(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

async function postBundle(bundle: unknown) {
  const request = new Request('http://localhost/api/verify-record', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bundle),
  });
  const res = await POST({ request } as Parameters<typeof POST>[0]);
  return (await res.json()) as { ok: boolean; outcome: { verdict: string; code: string; checks: Record<string, unknown> } };
}

describe('POST /api/verify-record and published keys', () => {
  it('a bundle signed with the current key is verified', async () => {
    const r = await postBundle(newBundle);
    expect(r.outcome.verdict).toBe('verified');
  });

  it('a bundle signed with a retired key that is still published is verified, as on the page', async () => {
    const r = await postBundle(oldBundle);
    expect(r.outcome).toMatchObject({ verdict: 'verified', code: 'ok' });
    expect(r.outcome.checks.key_published).toBe(true);
  });

  it('the route and the page give the same verdict for the same keys', async () => {
    const wellKnown = (await import('@/pages/.well-known/almstins-signing-key.json')).GET;
    const keys = (await (await wellKnown({} as never)).json()).keys as { key_id: string; public_key_hex: string }[];
    expect(keys.map((k) => k.key_id)).toContain(deriveKeyId(pubOld));
    for (const b of [oldBundle, newBundle]) {
      expect((await postBundle(b)).outcome.verdict).toBe(verifyBundle(b, keys).verdict);
    }
  });

  it('a key Almstins never published is still unknown', async () => {
    const stranger = ed.utils.randomSecretKey();
    const saveKey = process.env.ALMSTINS_SIGNING_KEY;
    process.env.ALMSTINS_SIGNING_KEY = b64(stranger);
    const foreign = buildRecordProof('tenant-keys-1', 2024, sampleBreakdown(), null, '2026-12-14T00:00:00.000Z');
    process.env.ALMSTINS_SIGNING_KEY = saveKey;
    expect((await postBundle(foreign)).outcome).toMatchObject({ verdict: 'unverifiable', code: 'unknown_key' });
  });

  it('a changed line is still tampered', async () => {
    const changed = JSON.parse(JSON.stringify(oldBundle)) as ProofBundle;
    (changed.leaves[0] as unknown as Record<string, unknown>).amount = '999';
    expect((await postBundle(changed)).outcome.verdict).toBe('tampered');
  });
});
