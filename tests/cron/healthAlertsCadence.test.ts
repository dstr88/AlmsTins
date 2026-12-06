import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * GET /api/cron/health-alerts runs every minute on the Render clock, and each alert waits by how
 * close its wallet is to the line (src/lib/aave/healthCheckCadence.ts). The wait lives in the
 * cache table; an alert still waiting is not fetched from Aave. No database or network: '@/lib/db'
 * and '@/lib/tursoCache' are stubs, and every id and address is invented.
 */

const state = vi.hoisted(() => ({
  calls: [] as string[],
  prefRows: [] as Array<Record<string, unknown>>,
  countRow: {} as Record<string, unknown>,
  cache: new Map<string, { value: unknown; ttl: number }>(),
  health: vi.fn(async (_address: string): Promise<unknown> => ({ ok: true, chains: {} })),
}));

vi.mock('@/lib/db', () => ({
  db: {
    execute: async (stmt: string | { sql: string }) => {
      const sql = typeof stmt === 'string' ? stmt : stmt.sql;
      state.calls.push(sql);
      if (/FROM alert_preferences ap/.test(sql)) return { rows: state.prefRows, rowsAffected: 0 };
      if (/FROM alert_preferences p\b/.test(sql)) return { rows: [state.countRow], rowsAffected: 0 };
      return { rows: [], rowsAffected: 1 };
    },
  },
}));
vi.mock('@/lib/tursoCache', () => ({
  getCache: async (key: string) => state.cache.get(key)?.value ?? null,
  setCache: async (key: string, value: unknown, ttl: number) => { state.cache.set(key, { value, ttl }); },
}));
vi.mock('@/lib/aave/accountHealth', () => ({ computeAccountHealth: (a: string) => state.health(a) }));
vi.mock('@/lib/email', () => ({ sendMail: vi.fn(async () => ({ messageId: '<m@mail.example.test>' })) }));
vi.mock('@/lib/i18n/userLang', () => ({ ensureUserLangColumn: async () => {} }));

import { GET } from '../../src/pages/api/cron/health-alerts';

const run = async () => {
  const res = await GET({ request: new Request('https://app.test/api/cron/health-alerts', { headers: { 'x-cron-secret': 'test-secret' } }) } as never);
  return res.json();
};
const hfResponse = (hf: number) => ({ ok: true, chains: { polygon: { healthFactor: String(hf), label: 'Polygon' } } });

beforeEach(() => {
  state.calls = [];
  state.health.mockReset();
  state.health.mockImplementation(async () => ({ ok: true, chains: {} }));
  state.cache = new Map();
  state.countRow = { total: 3, enabled: 2, no_wallet: 0, wallet_gone: 1, not_member: 0 };
  state.prefRows = [{
    pref_id: 'pref-1', user_id: 'user-1', tenant_id: 'tenant-a', wallet_id: 'w1', wallet_address: '0x' + 'b'.repeat(40), wallet_label: 'Main',
    alert_email: 'owner@example.test', threshold: 1.5, direction: 'below', last_alerted_at: null, lang: 'en',
  }];
  vi.stubEnv('CRON_SECRET', 'test-secret');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the health check follows the wallet\'s distance from its line', () => {
  it('near the line: checked, then waits one minute', async () => {
    state.health.mockImplementation(async () => hfResponse(1.6));
    const body = await run();
    expect(body.checked).toBe(1);
    expect(state.cache.get('aave:health:wait:pref-1')).toEqual({ value: { minutes: 1 }, ttl: 30 });
  });

  it('far above the line: waits 30 minutes', async () => {
    state.health.mockImplementation(async () => hfResponse(2.6));
    await run();
    expect(state.cache.get('aave:health:wait:pref-1')?.value).toEqual({ minutes: 30 });
  });

  it('an alert still waiting is not fetched from Aave and counts as not due', async () => {
    state.health.mockClear();
    state.cache.set('aave:health:wait:pref-1', { value: { minutes: 15 }, ttl: 870 });
    const body = await run();
    expect(state.health).not.toHaveBeenCalled();
    expect(body.not_due).toBe(1);
    expect(body.checked).toBe(0);
  });

  it('an unreadable answer from Aave tries again in five minutes', async () => {
    state.health.mockImplementation(async () => { throw new Error('Aave GraphQL 503'); });
    const body = await run();
    expect(body.errored).toBe(1);
    expect(state.cache.get('aave:health:wait:pref-1')?.value).toEqual({ minutes: 5 });
  });

  it('every market failing to answer is an error, not "no position"', async () => {
    state.health.mockImplementation(async () => ({ ok: true, chains: { polygon: { healthFactor: null, error: 'User market state failed' } } }));
    const body = await run();
    expect(body.errored).toBe(1);
    expect(state.cache.get('aave:health:wait:pref-1')?.value).toEqual({ minutes: 5 });
  });

  it('asks Aave directly with the wallet address, never the site\'s own signed-in address', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    state.health.mockImplementation(async () => hfResponse(2.6));
    await run();
    expect(state.health).toHaveBeenCalledWith('0x' + 'b'.repeat(40));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reports why saved alerts are not checked, as counts with nothing else', async () => {
    state.health.mockImplementation(async () => hfResponse(2.6));
    const body = await run();
    expect(body).toMatchObject({ saved_total: 3, saved_enabled: 2, saved_no_wallet: 0, saved_wallet_gone: 1, saved_not_member: 0 });
  });
});
