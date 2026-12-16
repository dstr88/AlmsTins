import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';
import { OWNER_TENANT_ID } from '../../src/lib/owner';
import {
  addDaysUtc, daysBetweenUtc, dueNoticeEmail, fitsLimits, formatSentDays, keptIds, parseSentDays,
  VERIFY_NOTICE_DAYS, VERIFY_NOTICE_EMAIL_DAYS,
} from '../../src/lib/verifyPlanEndRules';

/**
 * When a Verify plan ends or shrinks (src/lib/verifyPlanEnd.ts, the rules in verifyPlanEndRules.ts):
 * the 14-day notice, the merchant's pick, the pause on day 14 and the restore. Pinned here: that
 * nothing new registers past the smaller plan's limits, that day 14 pauses the right rows (the picks,
 * else the earliest registered), that a paused row answers like one nobody registered and never as a
 * mismatch, that nobody else can claim a paused value, that a new plan restores every pause, that each
 * notice email goes out once, and that an account that never had a plan is never touched.
 *
 * The database is the in-memory stand-in, which runs the code's own SQL; the mail hand-off and the
 * recipient are replaced, and the activity log is a spy. Every address, tenant and date is invented.
 */

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({ db: { execute: (s: any) => holder.db.execute(s), batch: (s: any, m?: any) => holder.db.batch(s, m) } }));
const mail = vi.hoisted(() => ({ sent: [] as Array<Record<string, any>> }));
vi.mock('@/lib/accountMessages', async (orig) => ({
  ...(await orig<typeof import('../../src/lib/accountMessages')>()),
  deliverAccountMessage: async (m: Record<string, any>) => { mail.sent.push(m); return { id: 'm', status: 'sent' }; },
  messagesForRefs: async (tenantId: string, kind: string, refs: string[]) => mail.sent
    .filter((m) => m.tenantId === tenantId && m.kind === kind && refs.includes(m.ref))
    .map((m) => ({ id: 'm', userId: m.userId, refs: [m.ref], status: 'sent', attemptedAt: '', attempts: 1, sentTo: m.to })),
}));
vi.mock('@/lib/verifyAlertRecipient', () => ({
  resolveAlertRecipient: async () => ({ email: 'shop@example.test', lang: 'en', userId: 'u1' }),
}));
const activity = vi.hoisted(() => ({ log: vi.fn() }));
vi.mock('@/lib/activityLog', () => ({ logActivity: (...a: unknown[]) => activity.log(...a) }));

const ROOT = path.resolve(__dirname, '../..');
const A = 'tenant-a';
const B = 'tenant-b';
const DAY0 = '2026-12-01';
const addr = (n: number) => `0x${'ab'.repeat(18)}${n.toString(16).padStart(4, '0')}`;

let fake: ReceivablesDbFake;
let reg: typeof import('../../src/lib/verifyRegistry');
let ent: typeof import('../../src/lib/verifyEntitlements');
let end: typeof import('../../src/lib/verifyPlanEnd');
let entities: typeof import('../../src/lib/verifyEntities');

const at = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00Z`));

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date'] });
  at(DAY0);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mail.sent = [];
  activity.log.mockReset();
  fake = createReceivablesDbFake();
  // The platform-list reads (verified_address_mirror) are beyond the stand-in's SQL and answer nothing
  // here: these tests have no platform lists. Every read of verify_destinations runs for real.
  holder.db = {
    execute: (stmt: any) => {
      const sql = typeof stmt === 'string' ? stmt : stmt.sql;
      if (/^\s*SELECT/i.test(sql) && /verified_address_mirror/.test(sql)) return Promise.resolve({ rows: [], rowsAffected: 0 });
      return fake.execute(stmt);
    },
    batch: (s: any, m?: any) => fake.batch(s, m),
  };
  reg = await import('../../src/lib/verifyRegistry');
  ent = await import('../../src/lib/verifyEntitlements');
  end = await import('../../src/lib/verifyPlanEnd');
  entities = await import('../../src/lib/verifyEntities');
  await reg.ensureVerifyTables();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const setRow = (tenant: string, row: { plan: string; status?: string; paid_through?: string | null }) => {
  const table = fake.tables.get('verify_subscriptions')!;
  const i = table.findIndex((r) => r.tenant_id === tenant);
  if (i >= 0) Object.assign(table[i], { status: 'active', paid_through: null, ...row });
  else fake.seed('verify_subscriptions', { tenant_id: tenant, status: 'active', paid_through: null, ...row });
};
const subRow = (tenant: string) => fake.rows('verify_subscriptions').find((r) => r.tenant_id === tenant)!;
const dests = (tenant: string) => fake.rows('verify_destinations').filter((r) => r.tenant_id === tenant);
const paused = (tenant: string) => dests(tenant).filter((r) => r.paused_at).map((r) => r.value).sort();
const live = (tenant: string) => dests(tenant).filter((r) => !r.paused_at).map((r) => r.value).sort();

/** A proven destination, registered on the given day (so "the earliest" is known). */
const seedProven = (tenant: string, n: number, registered: string, kind: 'address' | 'qr' = 'address') =>
  fake.seed('verify_destinations', {
    id: `d-${tenant}-${kind}-${n}`, tenant_id: tenant, kind, rail: kind === 'qr' ? 'url' : 'ethereum',
    value: kind === 'qr' ? `https://pay.example/${tenant}/${n}` : addr(n), label: null,
    proof_method: kind === 'qr' ? 'account_claim' : 'self_send', proof_status: 'proven', proof_domain: null,
    registered_at: `${registered} 00:00:00`, proven_at: `${registered} 01:00:00`, created_at: `${registered} 00:00:00`,
    updated_at: `${registered} 00:00:00`, paused_at: null, keep_at: null,
  });

/** Business account A holding 5 addresses (registered Nov 1..5) and 2 links. */
const businessWithSeven = () => {
  setRow(A, { plan: 'business' });
  for (let n = 1; n <= 5; n++) seedProven(A, n, `2026-11-0${n}`);
  seedProven(A, 1, '2026-11-06', 'qr');
  seedProven(A, 2, '2026-11-07', 'qr');
};

describe('the rules', () => {
  const free = { address: 2, qr: 1, total: null };
  const business = { address: null, qr: null, total: 10 };
  const item = (id: string, kind: 'address' | 'qr', registeredAt: string, keepAt: string | null = null) => ({ id, kind, registeredAt, keepAt });

  it('14 days, with emails on day 0, 7 and 13', () => {
    expect(VERIFY_NOTICE_DAYS).toBe(14);
    expect(VERIFY_NOTICE_EMAIL_DAYS).toEqual([0, 7, 13]);
    expect(addDaysUtc('2026-12-25', 14)).toBe('2027-01-08');
    expect(daysBetweenUtc('2026-12-25', '2027-01-08')).toBe(14);
  });

  it('fits per kind on Free and in total on a paid plan', () => {
    expect(fitsLimits([item('a', 'address', '1'), item('b', 'address', '2'), item('q', 'qr', '3')], free)).toBe(true);
    expect(fitsLimits([item('a', 'address', '1'), item('b', 'address', '2'), item('c', 'address', '3')], free)).toBe(false);
    expect(fitsLimits([item('q', 'qr', '1'), item('r', 'qr', '2')], free)).toBe(false);
    expect(fitsLimits(Array.from({ length: 10 }, (_, i) => item(`q${i}`, 'qr', String(i))), business)).toBe(true);
    expect(fitsLimits(Array.from({ length: 11 }, (_, i) => item(`a${i}`, 'address', String(i))), business)).toBe(false);
  });

  it('keeps the picks first, then the earliest registered, per kind and in total', () => {
    const items = [
      item('a3', 'address', '2026-11-03'), item('a1', 'address', '2026-11-01'), item('a2', 'address', '2026-11-02'),
      item('q2', 'qr', '2026-11-05'), item('q1', 'qr', '2026-11-04'),
    ];
    expect([...keptIds(items, free)].sort()).toEqual(['a1', 'a2', 'q1']);
    const picked = items.map((d) => (d.id === 'a3' ? { ...d, keepAt: '2026-12-02 00:00:00' } : d.id === 'q2' ? { ...d, keepAt: '2026-12-02 00:00:01' } : d));
    expect([...keptIds(picked, free)].sort()).toEqual(['a1', 'a3', 'q2']);
    expect([...keptIds(picked, { address: null, qr: null, total: 2 })].sort()).toEqual(['a3', 'q2']);
  });

  it('sends the latest email due, once, and none from the pause day on', () => {
    const pauseOn = addDaysUtc(DAY0, 14);
    expect(dueNoticeEmail(DAY0, pauseOn, DAY0, [])).toEqual({ day: 0, skipped: [] });
    expect(dueNoticeEmail(DAY0, pauseOn, DAY0, [0])).toBeNull();
    expect(dueNoticeEmail(DAY0, pauseOn, addDaysUtc(DAY0, 6), [0])).toBeNull();
    expect(dueNoticeEmail(DAY0, pauseOn, addDaysUtc(DAY0, 7), [0])).toEqual({ day: 7, skipped: [] });
    expect(dueNoticeEmail(DAY0, pauseOn, addDaysUtc(DAY0, 13), [])).toEqual({ day: 13, skipped: [0, 7] });
    expect(dueNoticeEmail(DAY0, pauseOn, pauseOn, [])).toBeNull();
    expect(parseSentDays(formatSentDays([7, 0, 7]))).toEqual([0, 7]);
    expect(parseSentDays(null)).toEqual([]);
  });
});

describe('when a plan ends', () => {
  it('an account that never had a plan is never touched, whatever it holds', async () => {
    for (let n = 1; n <= 5; n++) seedProven(B, n, `2026-10-0${n}`);
    expect(await end.reconcileVerifyPlan(B)).toBe('no_plan');
    at(addDaysUtc(DAY0, 30));
    expect((await end.runVerifyPlanEndStep()).accounts).toBe(0);
    expect(paused(B)).toEqual([]);
    expect(mail.sent).toEqual([]);
  });

  it('the owner\'s account is never touched', async () => {
    setRow(OWNER_TENANT_ID, { plan: 'business', status: 'canceled' });
    for (let n = 1; n <= 5; n++) seedProven(OWNER_TENANT_ID, n, `2026-10-0${n}`);
    expect(await end.reconcileVerifyPlan(OWNER_TENANT_ID)).toBe('no_plan');
    expect(await end.getVerifyPlanNotice(OWNER_TENANT_ID)).toBeNull();
  });

  it('a live plan that holds everything does nothing', async () => {
    businessWithSeven();
    expect(await end.reconcileVerifyPlan(A)).toBe('fits');
    expect(subRow(A).pause_on ?? null).toBeNull();
  });

  it('the day a plan ends, nothing new registers past Free, and the notice starts', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    expect(await end.reconcileVerifyPlan(A)).toBe('notice_started');
    expect(subRow(A)).toMatchObject({ ended_at: DAY0, pause_on: '2026-12-15', notice_sent: '' });
    expect(await end.getVerifyPlanNotice(A)).toEqual({ startedOn: DAY0, pauseOn: '2026-12-15', inForce: false });
    const refused = await reg.createDestination(A, { kind: 'address', rail: 'ethereum', value: addr(99) });
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.error).toBe('limit_reached');
    // Nothing is paused yet: every destination still answers.
    expect(paused(A)).toEqual([]);
    expect(await entities.lookupVerifiedAddress(addr(5))).not.toBeNull();
  });

  it('a passed paid-through date starts the notice from the cron', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', paid_through: '2026-11-30' });
    const counts = await end.runVerifyPlanEndStep();
    expect(counts).toMatchObject({ accounts: 1, noticesStarted: 1, emailsSent: 1, errors: 0 });
    expect(subRow(A).pause_on).toBe('2026-12-15');
  });

  it('each notice email goes out once: day 0, day 7 and day 13, whatever the number of runs', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    for (let d = 0; d <= 16; d++) {
      at(addDaysUtc(DAY0, d));
      await end.runVerifyPlanEndStep();
      await end.runVerifyPlanEndStep();
    }
    expect(mail.sent.map((m) => m.ref)).toEqual([`${DAY0}:day0`, `${DAY0}:day7`, `${DAY0}:day13`]);
    expect(mail.sent.every((m) => m.kind === 'verify_plan_notice' && m.to === 'shop@example.test')).toBe(true);
    expect(mail.sent[0].subject).toBe('Your Almstins Verify plan has changed');
    expect(mail.sent[0].text).toContain('December 15, 2026');
    expect(mail.sent[0].text).toContain('2 wallet addresses and 1 payment QR');
    expect(mail.sent[0].text).not.toContain(addr(1));
  });

  it('a plan moved down, up and down again on the same day sends the day-0 email once', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    expect(await end.reconcileVerifyPlan(A)).toBe('notice_started');
    expect(await end.sendDueVerifyPlanNotice(A)).toBe(true);
    setRow(A, { plan: 'business', status: 'active' });
    expect(await end.reconcileVerifyPlan(A)).toBe('restored');
    setRow(A, { plan: 'business', status: 'canceled' });
    expect(await end.reconcileVerifyPlan(A)).toBe('notice_started');
    expect(await end.sendDueVerifyPlanNotice(A)).toBe(false);
    expect(mail.sent.map((m) => m.ref)).toEqual([`${DAY0}:day0`]);
    // On a later day it is a new notice, with a new date, and its email goes out.
    setRow(A, { plan: 'business', status: 'active' });
    await end.reconcileVerifyPlan(A);
    at('2026-12-03');
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    expect(await end.sendDueVerifyPlanNotice(A)).toBe(true);
    expect(mail.sent.map((m) => m.ref)).toEqual([`${DAY0}:day0`, '2026-12-03:day0']);
  });

  it('two senders reaching the same day at once send one email', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    const results = await Promise.all([end.sendDueVerifyPlanNotice(A), end.sendDueVerifyPlanNotice(A)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
  });

  it('day 14 pauses everything past Free: the earliest registered stay when nothing was picked', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    at('2026-12-14');
    expect(await end.reconcileVerifyPlan(A)).toBe('notice');
    expect(paused(A)).toEqual([]);
    at('2026-12-15');
    expect(await end.reconcileVerifyPlan(A)).toBe('paused');
    expect(live(A)).toEqual([addr(1), addr(2), `https://pay.example/${A}/1`].sort());
    expect(paused(A)).toEqual([addr(3), addr(4), addr(5), `https://pay.example/${A}/2`].sort());
    expect(await end.reconcileVerifyPlan(A)).toBe('held');
    expect(activity.log.mock.calls.filter((c) => c[1] === 'verify_destination_paused')).toHaveLength(4);
    // The activity lines carry the destination's id and kind, never its value.
    expect(JSON.stringify(activity.log.mock.calls)).not.toContain(addr(3));
  });

  it('the merchant\'s picks stay instead, and a pick made after the pause applies at once', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    const id = (v: string) => dests(A).find((r) => r.value === v)!.id;
    expect(await end.setVerifyKeepChoice(A, [id(addr(5)), id(addr(4)), id(`https://pay.example/${A}/2`)])).toEqual({ ok: true, outcome: 'notice' });
    at('2026-12-15');
    await end.reconcileVerifyPlan(A);
    expect(live(A)).toEqual([addr(4), addr(5), `https://pay.example/${A}/2`].sort());
    expect(await end.setVerifyKeepChoice(A, [id(addr(1))])).toEqual({ ok: true, outcome: 'paused' });
    // addr(1) is picked; the second slot goes to the earliest registered of the rest.
    expect(live(A)).toEqual([addr(1), addr(2), `https://pay.example/${A}/1`].sort());
  });

  it('a pick past the limits, of another account\'s row, or with no notice is refused', async () => {
    businessWithSeven();
    seedProven(B, 1, '2026-11-01');
    expect(await end.setVerifyKeepChoice(A, [])).toEqual({ ok: false, error: 'no_notice' });
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    const ids = dests(A).filter((r) => r.kind === 'address').map((r) => r.id);
    expect(await end.setVerifyKeepChoice(A, ids.slice(0, 3))).toEqual({ ok: false, error: 'over_limits' });
    expect(await end.setVerifyKeepChoice(A, [`d-${B}-address-1`])).toEqual({ ok: false, error: 'not_found' });
    expect(dests(A).some((r) => r.keep_at)).toBe(false);
  });

  it('a paused destination answers like one nobody registered: no badge, unknown, never a mismatch', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    at('2026-12-15');
    await end.reconcileVerifyPlan(A);
    expect(await entities.lookupVerifiedAddress(addr(5))).toBeNull();
    expect(await entities.lookupVerifiedUrl(`https://pay.example/${A}/2`)).toBeNull();
    // A destination that stays still answers.
    expect(await entities.lookupVerifiedAddress(addr(1))).toMatchObject({ source: 'merchant', level: 'claimed' });
  });

  it('nobody else can claim a paused value: the claim and the proof stay', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    at('2026-12-15');
    await end.reconcileVerifyPlan(A);
    const row = dests(A).find((r) => r.value === addr(5))!;
    expect(row).toMatchObject({ proof_status: 'proven', proof_method: 'self_send' });
    expect(await reg.claimStateElsewhere(B, 'address', addr(5))).toMatchObject({ claimedElsewhere: true });
    // An answer a payer or an agent reads (the Agentics trust check) does not count it: no warning.
    expect(await reg.isClaimedElsewhere(B, 'address', addr(5), { shownOnly: true })).toBe(false);
    expect(await reg.isClaimedElsewhere(B, 'address', addr(1), { shownOnly: true })).toBe(true);
  });

  it('the page monitor leaves a paused destination alone', async () => {
    businessWithSeven();
    for (const r of dests(A)) r.monitor_url = 'https://shop.example/pay';
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    at('2026-12-15');
    await end.reconcileVerifyPlan(A);
    expect((await reg.listMonitoredDestinations()).map((t) => t.value).sort()).toEqual(live(A));
  });

  it('a new plan restores every paused destination at once, with no re-proving, and clears the notice', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    at('2026-12-20');
    await end.reconcileVerifyPlan(A);
    expect(paused(A)).toHaveLength(4);
    setRow(A, { plan: 'business', status: 'active' });
    expect(await end.reconcileVerifyPlan(A)).toBe('restored');
    expect(paused(A)).toEqual([]);
    expect(dests(A).every((r) => r.proof_status === 'proven' && !r.keep_at)).toBe(true);
    expect(subRow(A)).toMatchObject({ ended_at: null, pause_on: null, notice_sent: null });
    expect(await end.getVerifyPlanNotice(A)).toBeNull();
    expect(await entities.lookupVerifiedAddress(addr(5))).not.toBeNull();
  });

  it('removing enough destinations during the notice ends it', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    for (const v of [addr(3), addr(4), addr(5), `https://pay.example/${A}/2`]) {
      await reg.deleteDestination(A, dests(A).find((r) => r.value === v)!.id);
    }
    expect(await end.reconcileVerifyPlan(A)).toBe('restored');
    expect(await end.getVerifyPlanNotice(A)).toBeNull();
  });

  it('Pro to Business works the same way, keeping 10', async () => {
    setRow(A, { plan: 'pro' });
    for (let n = 1; n <= 12; n++) seedProven(A, n, addDaysUtc('2026-10-01', n));
    setRow(A, { plan: 'business' });
    expect(await end.reconcileVerifyPlan(A)).toBe('notice_started');
    at('2026-12-15');
    await end.reconcileVerifyPlan(A);
    expect(live(A)).toHaveLength(10);
    expect(paused(A)).toEqual([addr(11), addr(12)].sort());
  });

  it('a further move down gets its own 14 days: Business ending after a Pro to Business pause', async () => {
    setRow(A, { plan: 'pro' });
    for (let n = 1; n <= 12; n++) seedProven(A, n, addDaysUtc('2026-10-01', n));
    setRow(A, { plan: 'business' });
    await end.reconcileVerifyPlan(A);
    at('2026-12-15');
    await end.reconcileVerifyPlan(A);
    expect(live(A)).toHaveLength(10);

    at('2027-01-10');
    setRow(A, { plan: 'business', status: 'canceled' });
    expect(await end.reconcileVerifyPlan(A)).toBe('notice_started');
    expect(subRow(A)).toMatchObject({ ended_at: '2027-01-10', pause_on: '2027-01-24', notice_plan: 'free' });
    expect(live(A)).toHaveLength(10);
    expect(await end.sendDueVerifyPlanNotice(A)).toBe(true);

    at('2027-01-23');
    expect(await end.reconcileVerifyPlan(A)).toBe('notice');
    expect(live(A)).toHaveLength(10);
    at('2027-01-24');
    await end.reconcileVerifyPlan(A);
    expect(live(A)).toEqual([addr(1), addr(2)].sort());
  });

  it('a move up during a pause records the larger plan, so a later move down still gets notice', async () => {
    businessWithSeven();
    setRow(A, { plan: 'business', status: 'canceled' });
    await end.reconcileVerifyPlan(A);
    at('2026-12-15');
    await end.reconcileVerifyPlan(A);
    for (let n = 6; n <= 12; n++) seedProven(A, n, '2026-12-15');
    setRow(A, { plan: 'business', status: 'active' });
    // 14 held, Business holds 10: the pause stays in force, now at Business's limits.
    expect(await end.reconcileVerifyPlan(A)).toBe('paused');
    expect(subRow(A)).toMatchObject({ notice_plan: 'business' });
    expect(live(A)).toHaveLength(10);
    at('2027-02-01');
    setRow(A, { plan: 'business', status: 'canceled' });
    expect(await end.reconcileVerifyPlan(A)).toBe('notice_started');
    expect(live(A)).toHaveLength(10);
  });
});

describe('the durable mirror', () => {
  const squash = (sql: string) => sql.replace(/\s+/g, ' ').trim();
  const statementsOf = (file: string) => readFileSync(path.join(ROOT, file), 'utf8').replace(/--[^\n]*/g, '').split(';').map(squash).filter(Boolean);
  it('migrations-pg/0089_verify_plan_end.sql holds exactly what ensureVerifyTables adds', () => {
    expect(statementsOf('migrations-pg/0089_verify_plan_end.sql')).toEqual(reg.PLAN_END_DDL.map(squash));
  });

  it('both public lookups carry the not-paused condition', () => {
    const src = readFileSync(path.join(ROOT, 'src/lib/verifyEntities.ts'), 'utf8');
    const body = (name: string) => src.slice(src.indexOf(`async function ${name}(`), src.indexOf('\n}\n', src.indexOf(`async function ${name}(`)));
    // The address lookup reads the registry through provenAddressRows and nowhere else.
    expect(body('lookupVerifiedAddress')).not.toContain('FROM verify_destinations');
    expect(body('lookupVerifiedAddress')).toContain('provenAddressRows(key)');
    for (const name of ['provenAddressRows', 'lookupVerifiedUrl']) {
      expect(body(name).match(/FROM verify_destinations[\s\S]*?`/g)?.every((q) => q.includes('${NOT_PAUSED}')), name).toBe(true);
    }
  });
});
