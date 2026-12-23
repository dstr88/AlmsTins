import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';

/**
 * An account's report delivery settings, as the owner reads and sets them. Over the real SQL run by
 * the in-memory stand-in for the database. Everything is off until it is turned on; each account's
 * settings are its own; a field that is not given is left alone; anything that is not a known
 * cadence or a real true/false is refused.
 */
const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({ db: { execute: (s: any) => holder.db.execute(s), batch: (s: any, m?: any) => holder.db.batch(s, m) } }));
const recipient = vi.hoisted(() => ({ byTenant: {} as Record<string, string | null> }));
vi.mock('@/lib/verifyAlertRecipient', () => ({ resolveAlertRecipient: async (t: string) => ({ email: recipient.byTenant[t] ?? null, lang: 'en' }) }));

const A = 'tenant-a';
const B = 'tenant-b';
// The look-alike switch and its record are the shared ones, run on a real Postgres in
// tests/pgLookalikeAlerts.test.ts; here they only remember what they were told.
const lookalike = vi.hoisted(() => ({ broken: false, on: {} as Record<string, boolean>, saved: [] as unknown[], emailed: [] as unknown[] }));
vi.mock('@/lib/lookalikeAlerts/server/store', () => ({
  areaOf: () => 'agent_lookalikes',
  readSwitch: async (t: string) => { if (lookalike.broken) throw new Error('permission denied'); return lookalike.on[t] ?? true; },
  saveSwitch: async (t: string, scope: string, on: boolean, actor: unknown) => { lookalike.on[t] = on; lookalike.saved.push([t, scope, on, actor]); return 'batch-1'; },
}));
vi.mock('@/lib/settingChanges/server/store', () => ({ readChanges: async () => [] }));
vi.mock('@/lib/settingChanges/server/mail', () => ({ emailChange: async (t: string, batch: string | null) => { lookalike.emailed.push([t, batch]); } }));
const ACTOR = { userId: 'u1', email: 'manager@shop.example' };
const save = (t: string, input: { cadence?: unknown; establishedAlerts?: unknown; lookalikeAlerts?: unknown }) => delivery.saveReportSettings(t, input, ACTOR);
let fake: ReceivablesDbFake;
let delivery: typeof import('../../src/lib/agentVault/delivery');

beforeEach(async () => {
  vi.resetModules();
  fake = createReceivablesDbFake();
  holder.db = fake;
  lookalike.broken = false; lookalike.on = {}; lookalike.saved = []; lookalike.emailed = [];
  recipient.byTenant = { [A]: 'operator-a@example.test', [B]: null };
  delivery = await import('../../src/lib/agentVault/delivery');
});

describe('reading', () => {
  it('everything is off but the look-alike email for an account that set nothing, and a row is not made by looking', async () => {
    expect(await delivery.getReportSettings(A)).toEqual({ settings: { cadence: 'off', establishedAlerts: false, lookalikeAlerts: true }, recipientAvailable: true, lookalikeChanges: [] });
    expect(fake.rows('agent_report_settings')).toEqual([]);
  });

  it('says whether there is an address to send to, and never what it is', async () => {
    expect((await delivery.getReportSettings(A)).recipientAvailable).toBe(true);
    expect((await delivery.getReportSettings(B)).recipientAvailable).toBe(false);
    expect(JSON.stringify(await delivery.getReportSettings(A))).not.toContain('@');
  });
});

describe('when the look-alike switch can’t be read', () => {
  it('the rest of the settings still are', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    lookalike.broken = true;
    expect(await delivery.getReportSettings(A)).toMatchObject({ settings: { cadence: 'off', lookalikeAlerts: null }, recipientAvailable: true, lookalikeChanges: [] });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('saving', () => {
  it('saves what is given and leaves the rest', async () => {
    expect(await save(A, { cadence: 'daily' })).toMatchObject({ ok: true, settings: { cadence: 'daily', establishedAlerts: false } });
    expect(await save(A, { establishedAlerts: true })).toMatchObject({ ok: true, settings: { cadence: 'daily', establishedAlerts: true } });
    expect(await save(A, { cadence: 'issues', establishedAlerts: false })).toMatchObject({ ok: true, settings: { cadence: 'issues', establishedAlerts: false } });
    expect((await delivery.getReportSettings(A)).settings).toEqual({ cadence: 'issues', establishedAlerts: false, lookalikeAlerts: true });
    expect(fake.rows('agent_report_settings')).toHaveLength(1);
  });

  it('each cadence is accepted, and each is stored as the word', async () => {
    for (const cadence of ['off', 'daily', 'weekly', 'issues'] as const) {
      expect(await save(A, { cadence })).toMatchObject({ ok: true, settings: { cadence } });
      expect(fake.rows('agent_report_settings')[0].cadence).toBe(cadence);
    }
  });

  it('stores the Established switch as 1 or 0, and reads it back as true or false', async () => {
    await save(A, { establishedAlerts: true });
    expect(fake.rows('agent_report_settings')[0].established_alerts).toBe(1);
    await save(A, { establishedAlerts: false });
    expect(fake.rows('agent_report_settings')[0].established_alerts).toBe(0);
  });

  it('refuses anything that is not a known cadence or a real true/false, and a request that sets nothing, and stores nothing', async () => {
    for (const input of [
      {}, { cadence: undefined }, { cadence: 'hourly' }, { cadence: 'DAILY' }, { cadence: ' daily' }, { cadence: 1 }, { cadence: null }, { cadence: ['daily'] },
      { establishedAlerts: 'true' }, { establishedAlerts: 1 }, { establishedAlerts: 0 }, { establishedAlerts: null }, { establishedAlerts: {} }, { lookalikeAlerts: 'false' }, { lookalikeAlerts: 0 }, { lookalikeAlerts: null },
      { cadence: 'daily', establishedAlerts: 'yes' }, // one good field does not excuse a bad one
      { cadence: 'constructor' }, { cadence: '__proto__' },
      { alerts: true }, // the old switch: flagged-check emails now always go, so it sets nothing
    ] as Array<{ cadence?: unknown; establishedAlerts?: unknown }>) {
      expect(await save(A, input), JSON.stringify(input)).toEqual({ ok: false, error: 'invalid_settings' });
    }
    expect(fake.rows('agent_report_settings') ?? []).toEqual([]);
  });

  it('keeps each account\'s settings its own', async () => {
    await save(A, { cadence: 'daily', establishedAlerts: true });
    expect((await delivery.getReportSettings(B)).settings).toEqual({ cadence: 'off', establishedAlerts: false, lookalikeAlerts: true });
    await save(B, { cadence: 'weekly' });
    expect((await delivery.getReportSettings(A)).settings).toEqual({ cadence: 'daily', establishedAlerts: true, lookalikeAlerts: true });
    expect(fake.rows('agent_report_settings').map((r) => r.tenant_id).sort()).toEqual([A, B]);
  });

  it('a change of the look-alike switch is saved with who made it and emailed; the others are not', async () => {
    expect(await save(A, { lookalikeAlerts: false })).toMatchObject({ ok: true, settings: { cadence: 'off', establishedAlerts: false, lookalikeAlerts: false } });
    expect(lookalike.saved).toEqual([[A, 'agents', false, ACTOR]]);
    expect(lookalike.emailed).toEqual([[A, 'batch-1']]);
    expect(fake.rows('agent_report_settings') ?? []).toEqual([]);
    await save(A, { cadence: 'daily', establishedAlerts: true });
    expect(lookalike.saved).toHaveLength(1);
  });

  it('answers whether there is an address to send to, so a form can warn', async () => {
    expect(await save(B, { cadence: 'daily' })).toMatchObject({ ok: true, recipientAvailable: false });
  });
});
