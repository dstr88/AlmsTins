import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * The Verify watchman (GET /api/cron/verify-monitor) records each alert it emails a merchant in
 * account_messages (kind verify_alert, ref "<alert kind>:<domain>"), under the member whose address
 * it went to, in that member's language. A refused send writes the row as failed and the alert is
 * not counted; nothing retries it (the next run alerts again if the condition still holds). The
 * registry, the proof fetch and the mailer are stand-ins, as in tests/verify/monitorPassB.test.ts;
 * '@/lib/db' answers the recipient lookup and records the row. Every address is invented.
 */

const sendMail = vi.hoisted(() => vi.fn(async (_m: { to: string }): Promise<unknown> => ({ messageId: '<v1@mail.example.test>', accepted: [_m.to], rejected: [] })));
const state = vi.hoisted(() => ({ calls: [] as Array<{ sql: string; args: unknown[] }> }));

vi.mock('@/lib/verifyRegistry', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../src/lib/verifyRegistry')>();
  return {
    ...orig,
    ensureVerifyTables: async () => {},
    listProvenDomainsForMonitor: async () => [{ tenantId: 'merchant', domain: 'merchant.example', challenge: 'c' }],
    getProvenAddressDestinations: async () => [{ id: 'dropped', value: 'bc1qdropped', proofMethod: 'well_known' }],
    recheckDomainListing: async () => ({ missing: [{ id: 'dropped', value: 'bc1qdropped', proofMethod: 'well_known' }], legacyHeld: [], confirmed: [] }),
    markDestinationsConfirmed: async () => {},
    releaseDomainAnchor: async () => {},
    markDomainProofRechecked: async () => {},
    markDomainProofFailed: async () => {},
    listMonitoredDestinations: async () => [],
    provenHoldersOf: async () => [],
    clearStalePlatformListed: async () => 0,
  };
});
vi.mock('@/lib/verifyProof', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../src/lib/verifyProof')>();
  return { ...orig, verifyDomainProof: async () => ({ ok: true as const, addresses: ['BC1QLISTED'] }) };
});
vi.mock('@/lib/verifyEntities', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../src/lib/verifyEntities')>();
  return { ...orig, listEntitiesForMonitor: async () => [] };
});
vi.mock('@/lib/email', () => ({ sendMail }));
vi.mock('@/lib/i18n/userLang', () => ({ ensureUserLangColumn: async () => {} }));
vi.mock('@/lib/cronHeartbeat', () => ({ recordCronSuccess: async () => {} }));
vi.mock('@/lib/db', () => ({
  db: {
    execute: async (stmt: { sql: string; args?: unknown[] }) => {
      const sql = stmt.sql.replace(/\s+/g, ' ').trim();
      state.calls.push({ sql, args: stmt.args ?? [] });
      if (sql.startsWith('SELECT COALESCE(au.alert_email, au.email) AS email, au.lang, au.id AS user_id')) {
        return { rows: [{ email: 'owner@shop.test', lang: 'fr', user_id: 'user-m' }] };
      }
      if (/^(CREATE|ALTER|INSERT)\b/.test(sql)) return { rows: [], rowsAffected: 1 };
      throw new Error(`unexpected SQL in test: ${sql}`);
    },
  },
}));

import { GET as MONITOR } from '../../src/pages/api/cron/verify-monitor';

async function run() {
  vi.stubEnv('CRON_SECRET', 'test-secret');
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const res = await MONITOR({
      request: new Request('https://almstins.com/api/cron/verify-monitor', { headers: { 'x-cron-secret': 'test-secret' } }),
    } as never);
    expect(res.status).toBe(200);
    return await res.json();
  } finally {
    log.mockRestore();
    err.mockRestore();
  }
}

const inserts = () => state.calls.filter((c) => c.sql.startsWith('INSERT INTO account_messages'));

beforeEach(() => {
  vi.clearAllMocks();
  state.calls = [];
});

describe('the watchman records each alert', () => {
  it('writes one row with the alert as sent, under the member it went to, in their language', async () => {
    const body = await run();
    expect(body.merchant).toMatchObject({ addressDroppedAlerts: 1, errors: 0 });
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(inserts()).toHaveLength(1);
    const [, tenantId, userId, kind, ref, , subject, text, lang, templateVersion, sentTo, status, , , messageId, error] = inserts()[0].args;
    expect([tenantId, userId, kind, ref, lang, templateVersion, sentTo, status, messageId, error]).toEqual([
      'merchant', 'user-m', 'verify_alert', 'revoked:merchant.example', 'fr', 'verify-alert/1', 'owner@shop.test', 'sent', '<v1@mail.example.test>', null,
    ]);
    expect(`${subject}\n${text}`).toContain('bc1qdropped');
  }, 10_000);

  it('a refused send writes the row as failed with a short class, and the alert is not counted', async () => {
    sendMail.mockRejectedValueOnce(Object.assign(new Error('connect ETIMEDOUT 10.0.0.1:587'), { code: 'ETIMEDOUT' }));
    const body = await run();
    expect(body.merchant).toMatchObject({ addressDroppedAlerts: 0, errors: 0 });
    expect(inserts()).toHaveLength(1);
    const args = inserts()[0].args;
    expect([args[11], args[14], args[15]]).toEqual(['failed', null, 'timeout']);
    expect(JSON.stringify(args)).not.toContain('10.0.0.1');
  }, 10_000);
});
