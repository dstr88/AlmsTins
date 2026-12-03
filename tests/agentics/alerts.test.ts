import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';
import { addr, expectOk, fakeDeps, type FakeDeps } from '../helpers/agentVault';

/**
 * The real-time alert: when a keyed check is answered anything but proven, the operator is told at
 * once, at most once an hour per address, and never in a way that can change the answer the agent
 * gets. Mismatch, flagged, not on the list, pending, unanchored and unknown always email; established
 * emails only when the account turned that on; proven never does. Over the real SQL run by the in-memory
 * stand-in for the database. Nothing real is called: the mail and the recipient lookup are replaced.
 * Every address, key, tenant and email is invented.
 */
const holder = vi.hoisted(() => ({
  db: null as any,
  intercept: null as null | ((sql: string, args: unknown[]) => void),
}));
vi.mock('@/lib/db', () => ({
  db: {
    execute: async (s: any) => {
      const sql = typeof s === 'string' ? s : s.sql;
      holder.intercept?.(sql.replace(/\s+/g, ' ').trim(), typeof s === 'string' ? [] : s.args ?? []);
      return holder.db.execute(s);
    },
    batch: (s: any, m?: any) => holder.db.batch(s, m),
  },
}));
const keys = vi.hoisted(() => ({ byTenant: {} as Record<string, Array<{ id: string; status: string }>> }));
vi.mock('@/lib/agentKeys', () => ({ listAgentKeys: async (tenantId: string) => keys.byTenant[tenantId] ?? [] }));

// The keyed check screens each address with the public checker's checkWallet (src/lib/agentVault/checkScreening.ts).
// Here it answers from memory, a clean and complete screening unless a test sets one: no network.
const screenAnswers = vi.hoisted(() => ({ byAddress: {} as Record<string, unknown> }));
vi.mock('@/lib/walletChecker', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/lib/walletChecker')>()),
  checkWallet: async (address: string) => {
    const set = screenAnswers.byAddress[address];
    if (set instanceof Error) throw set;
    return set ?? (await import('../helpers/agentVault')).walletResult();
  },
}));
const outbox = vi.hoisted(() => ({
  sent: [] as Array<{ to: string; subject: string; text: string }>,
  inboxes: {} as Record<string, string | null>,
  fail: false,
}));
vi.mock('@/lib/email', () => ({
  sendMail: async (mail: { to: string; subject: string; text: string }) => {
    if (outbox.fail) throw Object.assign(new Error(`smtp refused ${mail.to}`), { name: 'SmtpError', code: 'ECONNRESET' });
    outbox.sent.push(mail);
  },
}));
vi.mock('@/lib/verifyAlertRecipient', () => ({
  resolveAlertRecipient: async (tenantId: string) => ({ email: outbox.inboxes[tenantId] ?? null, lang: 'en' }),
}));

const A = 'tenant-a';
const B = 'tenant-b';
const KEY_1 = 'a1'.repeat(12);
const KEY_2 = 'b2'.repeat(12);
const NOW = new Date('2026-10-18T12:00:00.123Z');
const APP = 'https://almstins.test';

let fake: ReceivablesDbFake;
let store: typeof import('../../src/lib/agentVault/store');
let vault: typeof import('../../src/lib/agentVault/vault');
let delivery: typeof import('../../src/lib/agentVault/deliveryStore');
let alerts: typeof import('../../src/lib/agentVault/alerts');
let checkLog: typeof import('../../src/lib/agentVault/checkLog');
let deps: FakeDeps;

beforeEach(async () => {
  screenAnswers.byAddress = {};
  vi.stubGlobal('fetch', () => { throw new Error('the network is off in this test'); });
  vi.stubEnv('EMAIL_SERVER', 'smtp://mail.example.test:587'); // the Vault's own sender refuses to send with none
  vi.resetModules();
  fake = createReceivablesDbFake();
  holder.db = fake;
  holder.intercept = null;
  outbox.sent = [];
  outbox.fail = false;
  outbox.inboxes = { [A]: 'operator-a@example.test', [B]: 'operator-b@example.test' };
  keys.byTenant = { [A]: [{ id: KEY_1, status: 'active' }, { id: KEY_2, status: 'active' }], [B]: [] };
  deps = fakeDeps();
  await fake.execute({
    sql: `CREATE TABLE IF NOT EXISTS verify_agent_keys (id TEXT NOT NULL PRIMARY KEY, tenant_id TEXT NOT NULL, domain TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending')`,
    args: [],
  });
  fake.seed('verify_agent_keys', { id: KEY_1, tenant_id: A, domain: 'agent-a.example', status: 'active' });
  fake.seed('verify_agent_keys', { id: KEY_2, tenant_id: A, domain: 'agent-a2.example', status: 'active' });
  store = await import('../../src/lib/agentVault/store');
  vault = await import('../../src/lib/agentVault/vault');
  delivery = await import('../../src/lib/agentVault/deliveryStore');
  alerts = await import('../../src/lib/agentVault/alerts');
  checkLog = await import('../../src/lib/agentVault/checkLog');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const alertDeps = (now: Date = NOW) => ({
  now: () => now,
  recipient: async (tenantId: string) => outbox.inboxes[tenantId] ?? null,
  send: async (mail: { to: string; subject: string; text: string }) => {
    if (outbox.fail) throw Object.assign(new Error(`smtp refused ${mail.to}`), { name: 'SmtpError', code: 'ECONNRESET' });
    outbox.sent.push(mail);
  },
  appBase: APP,
});
const info = (over: Partial<import('../../src/lib/agentVault/alerts').CheckAlertInfo> = {}) => ({ tenantId: A, tinId: 'tin-1', address: addr(1), kind: 'mismatch' as const, ...over });
const turnOn = (tenant = A, establishedOn = true) => delivery.writeSettings(tenant, { cadence: 'off', establishedAlerts: establishedOn }, '2026-10-01 00:00:00');

describe('alertCheck', () => {
  it('an established answer says nothing until the account turned the Established email on, and claims nothing', async () => {
    expect(await alerts.alertCheck(info({ kind: 'established' }), alertDeps())).toBe('not_turned_on');
    await turnOn(A, false);
    expect(await alerts.alertCheck(info({ kind: 'established' }), alertDeps())).toBe('not_turned_on');
    expect(outbox.sent).toEqual([]);
    expect(fake.rows('agent_alert_claims') ?? []).toEqual([]);
    await turnOn(A, true);
    expect(await alerts.alertCheck(info({ kind: 'established' }), alertDeps())).toBe('sent');
    expect(outbox.sent[0].subject).toBe('A check came back Established');
    expect(outbox.sent[0].text).toContain('No action is needed.');
    expect(outbox.sent[0].text).toContain('because you turned on Established emails');
  });

  it('every other answer emails with no switch at all, each named in the subject, and none carries the address', async () => {
    const subjects: Record<string, string> = {
      mismatch: 'Action needed: a check came back Mismatch',
      flagged: 'Action needed: a check came back Flagged',
      not_on_list: 'Action needed: a check came back Not on the list',
      pending: 'Action needed: a check came back Pending',
      unanchored: 'Action needed: a check came back Unanchored',
      unknown: 'Action needed: a check came back Unknown',
    };
    let n = 0;
    for (const [kind, subject] of Object.entries(subjects)) {
      // A different address each time, so the hourly limit does not hide one.
      expect(await alerts.alertCheck(info({ kind: kind as never, address: addr(100 + ++n) }), alertDeps()), kind).toBe('sent');
      const mail = outbox.sent[outbox.sent.length - 1];
      expect(mail.subject, kind).toBe(subject);
      expect(mail.text, kind).toContain('every check that does not come back proven or established');
      expect(`${mail.subject}\n${mail.text}`, kind).not.toContain(addr(100 + n));
    }
    expect(outbox.sent).toHaveLength(6);
    // Never with a setting: the account above never saved one.
    expect(fake.rows('agent_report_settings') ?? []).toEqual([]);
  });

  it('the Established email has an hour of its own: it never uses up the hour a mismatch on the same address needs', async () => {
    await turnOn();
    expect(await alerts.alertCheck(info({ kind: 'established' }), alertDeps())).toBe('sent');
    expect(await alerts.alertCheck(info({ kind: 'mismatch' }), alertDeps())).toBe('sent');
    expect(await alerts.alertCheck(info({ kind: 'unknown' }), alertDeps())).toBe('rate_limited'); // the mismatch spent this address's hour
    expect(await alerts.alertCheck(info({ kind: 'established' }), alertDeps())).toBe('rate_limited');
    expect(fake.rows('agent_alert_claims').map((r) => r.address).sort()).toEqual([addr(1), `${addr(1)}|established`].sort());
    expect(alerts.claimKeyOf({ address: addr(1), kind: 'flagged' })).toBe(addr(1));
  });

  it('names the alert from the reason the check gave and the public status: proven never alerts', () => {
    const k = alerts.alertKindOf;
    expect(k('domain_proof', 'proven')).toBeNull();
    expect(k('registered_and_checked_before', 'unknown')).toBe('established');
    expect(k('registered_and_checked_before', 'unanchored')).toBe('established');
    expect(k('domain_mismatch', 'mismatch')).toBe('mismatch');
    expect(k('registry_flagged', 'proven')).toBe('flagged');
    expect(k('not_in_registry', 'proven')).toBe('not_on_list');
    expect(k('registry_pending', 'unknown')).toBe('pending');
    expect(k('registered_first_check', 'unanchored')).toBe('unanchored');
    expect(k('registered_first_check', 'unknown')).toBe('unknown');
    expect(k('something_new', 'proven')).toBe('unknown'); // when in doubt, the operator is told
  });

  it('tells the verified operator email once, with the email that leads with the action and links to the Reports page', async () => {
    await turnOn();
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('sent');
    expect(outbox.sent).toHaveLength(1);
    expect(outbox.sent[0].to).toBe('operator-a@example.test');
    expect(outbox.sent[0].subject).toBe('Action needed: a check came back Mismatch');
    expect(outbox.sent[0].text).toContain('https://almstins.test/dashboard/agentics/reports');
    expect(`${outbox.sent[0].subject}\n${outbox.sent[0].text}`).not.toContain(addr(1));
    expect(fake.rows('agent_alert_claims')).toEqual([expect.objectContaining({ tenant_id: A, tin_id: 'tin-1', address: addr(1), last_sent_at: NOW.toISOString() })]);
  });

  it('at most one an hour for the same address of the same agent: the second is rate limited', async () => {
    await turnOn();
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('sent');
    expect(await alerts.alertCheck(info(), alertDeps(new Date(NOW.getTime() + 30 * 60_000)))).toBe('rate_limited');
    expect(await alerts.alertCheck(info(), alertDeps(new Date(NOW.getTime() + 60 * 60_000)))).toBe('rate_limited'); // exactly an hour is not yet past it
    expect(outbox.sent).toHaveLength(1);
    expect(await alerts.alertCheck(info(), alertDeps(new Date(NOW.getTime() + 60 * 60_000 + 1)))).toBe('sent');
    expect(outbox.sent).toHaveLength(2);
    expect(fake.rows('agent_alert_claims')).toHaveLength(1); // one row per address, moved forward
    expect(fake.rows('agent_alert_claims')[0].last_sent_at).toBe(new Date(NOW.getTime() + 60 * 60_000 + 1).toISOString());
  });

  it('a different address, agent or account is its own alert', async () => {
    await turnOn(A);
    await turnOn(B);
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('sent');
    expect(await alerts.alertCheck(info({ address: addr(2) }), alertDeps())).toBe('sent');
    expect(await alerts.alertCheck(info({ tinId: 'tin-2' }), alertDeps())).toBe('sent');
    expect(await alerts.alertCheck(info({ tenantId: B }), alertDeps())).toBe('sent');
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('rate_limited');
    expect(outbox.sent.map((m) => m.to)).toEqual(['operator-a@example.test', 'operator-a@example.test', 'operator-a@example.test', 'operator-b@example.test']);
  });

  it('a burst of flagged checks at once sends one email, however many see them', async () => {
    await turnOn();
    const results = await Promise.all(Array.from({ length: 12 }, () => alerts.alertCheck(info(), alertDeps())));
    expect(results.filter((r) => r === 'sent')).toHaveLength(1);
    expect(results.filter((r) => r === 'rate_limited')).toHaveLength(11);
    expect(outbox.sent).toHaveLength(1);
    expect(fake.rows('agent_alert_claims')).toHaveLength(1);
  });

  it('with no email address on file it sends nothing and does not use up the hour', async () => {
    await turnOn();
    outbox.inboxes[A] = null;
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('no_recipient');
    expect(fake.rows('agent_alert_claims') ?? []).toEqual([]);
    outbox.inboxes[A] = 'operator-a@example.test';
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('sent');
  });

  it('a mail that will not send is reported, never thrown, and logs no address', async () => {
    await turnOn();
    outbox.fail = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('failed');
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain('SmtpError');
    expect(logged).toContain('ECONNRESET');
    expect(logged).not.toContain('operator-a@example.test');
    expect(logged).not.toContain(addr(1));
  });

  it('a send that fails gives the hour back: the next flagged check on that address tries again', async () => {
    await turnOn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    outbox.fail = true;
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('failed');
    expect(outbox.sent).toEqual([]);
    outbox.fail = false; // the mail system is back a minute later
    expect(await alerts.alertCheck(info(), alertDeps(new Date(NOW.getTime() + 60_000)))).toBe('sent');
    expect(outbox.sent).toHaveLength(1);
    // And now that one did go, the hour is spent as it always was.
    expect(await alerts.alertCheck(info(), alertDeps(new Date(NOW.getTime() + 120_000)))).toBe('rate_limited');
  });

  it('a failed send after an alert that did go earlier leaves the address free for the next check, not held for an hour that never produced an email', async () => {
    await turnOn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('sent');
    const later = new Date(NOW.getTime() + 2 * 60 * 60_000);
    outbox.fail = true;
    expect(await alerts.alertCheck(info(), alertDeps(later))).toBe('failed');
    expect(fake.rows('agent_alert_claims')).toEqual([expect.objectContaining({ last_sent_at: delivery.NEVER_ALERTED })]);
    outbox.fail = false;
    expect(await alerts.alertCheck(info(), alertDeps(new Date(later.getTime() + 1_000)))).toBe('sent');
    expect(outbox.sent).toHaveLength(2);
  });

  it('a failed first alert leaves the address as if it had never been alerted about', async () => {
    await turnOn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    outbox.fail = true;
    await alerts.alertCheck(info(), alertDeps());
    expect(fake.rows('agent_alert_claims')).toEqual([expect.objectContaining({ last_sent_at: delivery.NEVER_ALERTED })]);
    expect(delivery.NEVER_ALERTED < new Date(NOW.getTime() - alerts.ALERT_WINDOW_MS).toISOString()).toBe(true);
  });

  it('a burst of flagged checks while the mail is down sends nothing, and the next check after it retries', async () => {
    await turnOn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = { ...alertDeps(), send: async () => { throw Object.assign(new Error('refused'), { name: 'SmtpError', code: 'ECONNRESET' }); } };
    const results = await Promise.all(Array.from({ length: 8 }, () => alerts.alertCheck(info(), down)));
    expect(results.every((r) => r === 'failed' || r === 'rate_limited')).toBe(true);
    expect(results).toContain('failed');
    expect(outbox.sent).toEqual([]);
    expect(await alerts.alertCheck(info(), alertDeps(new Date(NOW.getTime() + 1_000)))).toBe('sent');
    expect(outbox.sent).toHaveLength(1);
  });

  it('a burst whose first send fails still sends at most one email: the claim is given back only for a send that failed', async () => {
    await turnOn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let calls = 0;
    const flaky = {
      ...alertDeps(),
      send: async (mail: { to: string; subject: string; text: string }) => {
        calls += 1;
        if (calls === 1) throw Object.assign(new Error('refused'), { name: 'SmtpError', code: 'ECONNRESET' });
        outbox.sent.push(mail);
      },
    };
    const results = await Promise.all(Array.from({ length: 12 }, () => alerts.alertCheck(info(), flaky)));
    expect(results.filter((r) => r === 'failed')).toHaveLength(1);
    expect(results.filter((r) => r === 'sent').length).toBeLessThanOrEqual(1);
    expect(outbox.sent.length).toBeLessThanOrEqual(1);
    // Whichever way the burst fell (the first failure's claim given back before some of the others
    // looked, or after all of them did), one more check leaves exactly one email sent in all.
    await alerts.alertCheck(info(), flaky);
    expect(outbox.sent).toHaveLength(1);
  });

  it('a claim that cannot be given back is logged by name and code, and the failure is still only reported', async () => {
    await turnOn();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    outbox.fail = true;
    holder.intercept = (sql) => {
      if (/^UPDATE agent_alert_claims SET last_sent_at = \? WHERE .* AND last_sent_at = \?$/.test(sql)) throw Object.assign(new Error(`lost the connection for ${addr(1)}`), { name: 'DatabaseError', code: '57P01' });
    };
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('failed');
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain('SmtpError'); // the send failure
    expect(logged).toContain('DatabaseError'); // and the release that failed
    expect(logged).toContain('57P01');
    expect(logged).not.toContain(addr(1));
    expect(logged).not.toContain('operator-a@example.test');
  });

  it('giving a claim back leaves it alone when it is no longer the one that was made', async () => {
    expect(await delivery.claimAlert(A, 'tin-1', addr(1), '2026-10-18T12:00:00.000Z', '2026-10-18T11:00:00.000Z')).toBe(true);
    fake.rows('agent_alert_claims')[0].last_sent_at = '2026-10-18T14:00:00.000Z'; // another caller's later claim
    await delivery.releaseAlert(A, 'tin-1', addr(1), '2026-10-18T12:00:00.000Z');
    expect(fake.rows('agent_alert_claims')[0].last_sent_at).toBe('2026-10-18T14:00:00.000Z');
    await delivery.releaseAlert(B, 'tin-1', addr(1), '2026-10-18T14:00:00.000Z'); // another account's call reaches nothing
    expect(fake.rows('agent_alert_claims')[0].last_sent_at).toBe('2026-10-18T14:00:00.000Z');
    await delivery.releaseAlert(A, 'tin-1', addr(1), '2026-10-18T14:00:00.000Z'); // the claim that is there: given back
    expect(fake.rows('agent_alert_claims')[0].last_sent_at).toBe(delivery.NEVER_ALERTED);
  });

  it('with no mail transport the Vault\'s sender fails, so the alert is "failed" and the hour is not spent (not "sent")', async () => {
    await turnOn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('EMAIL_SERVER', '');
    const withDefaultSender = { ...alerts.defaultAlertDeps(), now: () => NOW, recipient: async () => 'operator-a@example.test' };
    expect(await alerts.alertCheck(info(), withDefaultSender)).toBe('failed');
    expect(outbox.sent).toEqual([]);
    expect(JSON.stringify((console.error as any).mock.calls)).toContain('E_NO_MAIL_TRANSPORT');
    vi.stubEnv('EMAIL_SERVER', 'smtp://mail.example.test:587');
    expect(await alerts.alertCheck(info(), { ...withDefaultSender, now: () => new Date(NOW.getTime() + 1_000) })).toBe('sent');
    expect(outbox.sent).toHaveLength(1);
  });

  it('a lookup or a database that fails is reported, never thrown', async () => {
    await turnOn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { ...alertDeps(), recipient: async () => { throw new Error('directory down'); } };
    expect(await alerts.alertCheck(info(), broken)).toBe('failed');
    holder.intercept = (sql) => { if (/agent_alert_claims/.test(sql)) throw Object.assign(new Error('relation exploded'), { code: 'XX000' }); };
    expect(await alerts.alertCheck(info(), alertDeps())).toBe('failed');
    // The settings are read only for an established answer (the others have no switch to read).
    holder.intercept = (sql) => { if (/agent_report_settings/.test(sql) && /^SELECT/.test(sql)) throw new Error('settings down'); };
    expect(await alerts.alertCheck(info({ kind: 'established', address: addr(3) }), alertDeps())).toBe('failed');
  });

  it('an account that was never set up (no row at all) gets the alerts that have no switch, and not the Established one', async () => {
    outbox.inboxes['someone-new'] = 'someone-new@example.test';
    expect(await alerts.alertCheck(info({ tenantId: 'someone-new' }), alertDeps())).toBe('sent');
    expect(await alerts.alertCheck(info({ tenantId: 'someone-new', kind: 'established', address: addr(2) }), alertDeps())).toBe('not_turned_on');
  });
});

describe('what starts the alert: a keyed check answered anything but proven', () => {
  const KEYED = (over: Partial<import('../../src/lib/agentVault/checkLog').KeyedCheckInput> = {}) => ({
    keyId: KEY_1, value: addr(1), status: 'unknown' as const, level: null, domain: null, proofAgeDays: null, sourceIp: '203.0.113.9', now: NOW, ...over,
  });
  const tinWith = async (text: string) => {
    const tin = expectOk(await vault.createTin(A, { label: 'Treasury agent', agentKeyId: KEY_1 })).tin;
    if (text) expectOk(await vault.addDestinations(A, { tinId: tin.id, text }, deps));
    return tin;
  };
  const events = () => fake.rows('agent_events');

  it('a domain mismatch on a trusted address calls the alert once, with the account, agent and address, after the event is written', async () => {
    const tin = await tinWith(addr(1));
    const seen: Array<{ info: unknown; eventsThen: number }> = [];
    const block = await checkLog.recordKeyedCheck(KEYED({ status: 'mismatch' }), { onAlert: (i) => { seen.push({ info: i, eventsThen: events().length }); } });
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0].info).toEqual({ tenantId: A, tinId: tin.id, address: addr(1), kind: 'mismatch' });
    expect(seen[0].eventsThen).toBe(1); // the check was already on the ledger
    expect(block).toMatchObject({ answer: 'flagged', registry: 'trusted', logged: true });
  });

  it('a flag in the registry calls it too', async () => {
    const tin = await tinWith('');
    const d = (await store.insertDestination(A, { tinId: tin.id, chain: 'ethereum', address: addr(1), label: null, at: '2026-10-01 00:00:00' })).destination;
    await store.recordTrust(A, d.id, { status: 'flagged', readout: { result: 'fail', hits: ['sanctioned'], limits: [], checkedAt: '2026-10-01T00:00:00.000Z' } as never, checkedAt: '2026-10-01 00:00:00' });
    const onAlert = vi.fn();
    const block = await checkLog.recordKeyedCheck(KEYED(), { onAlert });
    await vi.waitFor(() => expect(onAlert).toHaveBeenCalledTimes(1));
    expect(onAlert.mock.calls[0][0]).toMatchObject({ kind: 'flagged' });
    expect(block).toMatchObject({ answer: 'flagged', registry: 'flagged' });
  });

  it('a mismatch on an address that is NOT in the registry alerts too, as a mismatch', async () => {
    await tinWith('');
    const onAlert = vi.fn();
    const block = await checkLog.recordKeyedCheck(KEYED({ status: 'mismatch' }), { onAlert });
    expect(block).toMatchObject({ answer: 'flagged', registry: 'none', logged: true });
    await vi.waitFor(() => expect(onAlert).toHaveBeenCalledTimes(1));
    expect(onAlert.mock.calls[0][0]).toMatchObject({ kind: 'mismatch' });
  });

  it('proven never alerts; established, a first check with no proof, and an address not on the list each alert, named as such', async () => {
    await tinWith(addr(1));
    const onAlert = vi.fn();
    await checkLog.recordKeyedCheck(KEYED({ status: 'proven' }), { onAlert }); // trusted and domain-proven
    await new Promise((r) => setTimeout(r, 20));
    expect(onAlert).not.toHaveBeenCalled();
    await checkLog.recordKeyedCheck(KEYED({ status: 'unknown' }), { onAlert }); // asked before: established
    await checkLog.recordKeyedCheck(KEYED({ value: addr(9) }), { onAlert }); // not in the registry
    await vi.waitFor(() => expect(onAlert).toHaveBeenCalledTimes(2));
    expect(onAlert.mock.calls.map((c) => c[0].kind)).toEqual(['established', 'not_on_list']);
  });

  it('a trusted address checked for the first time with no domain proof alerts as unanchored or unknown, from the public status', async () => {
    await tinWith(`${addr(1)}\n${addr(2)}`);
    const onAlert = vi.fn();
    await checkLog.recordKeyedCheck(KEYED({ status: 'unanchored' }), { onAlert });
    await checkLog.recordKeyedCheck(KEYED({ value: addr(2), status: 'unknown' }), { onAlert });
    await vi.waitFor(() => expect(onAlert).toHaveBeenCalledTimes(2));
    expect(onAlert.mock.calls.map((c) => c[0].kind)).toEqual(['unanchored', 'unknown']);
  });

  it('a check that could not be written does not alert', async () => {
    await tinWith(addr(1));
    holder.intercept = (sql) => { if (/^INSERT INTO agent_events/i.test(sql)) throw new Error('disk full'); };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onAlert = vi.fn();
    const block = await checkLog.recordKeyedCheck(KEYED({ status: 'mismatch' }), { onAlert });
    expect(block).toMatchObject({ logged: false, answer: 'flagged' });
    await new Promise((r) => setTimeout(r, 20));
    expect(onAlert).not.toHaveBeenCalled();
  });

  const strip = (b: unknown) => { const { eventId: _e, ...rest } = b as Record<string, unknown>; return rest; };

  it('however the alert fails, the answer is exactly what it would have been', async () => {
    await tinWith(addr(1));
    const baseline = await checkLog.recordKeyedCheck(KEYED({ status: 'mismatch' }), { onAlert: () => {} });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const hook of [
      () => { throw new Error('thrown at once'); },
      () => Promise.reject(Object.assign(new Error(`rejected for ${addr(1)}`), { name: 'AlertError', code: 'E_ALERT' })),
      () => new Promise(() => {}), // never settles
    ]) {
      const block = await checkLog.recordKeyedCheck(KEYED({ status: 'mismatch' }), { onAlert: hook });
      expect(strip(block)).toEqual(strip(baseline));
      expect((block as { logged: boolean }).logged).toBe(true);
    }
    await new Promise((r) => setTimeout(r, 20));
    const logged = JSON.stringify((console.error as any).mock.calls);
    expect(logged).toContain('AlertError');
    expect(logged).toContain('E_ALERT');
    expect(logged).not.toContain(addr(1)); // logged by name and code only
  });

  it('the answer is not delayed by a slow alert', async () => {
    await tinWith(addr(1));
    const started = Date.now();
    const block = await checkLog.recordKeyedCheck(KEYED({ status: 'mismatch' }), { onAlert: () => new Promise((r) => setTimeout(r, 400)) });
    expect(Date.now() - started).toBeLessThan(300);
    expect(block).toMatchObject({ logged: true });
  });

  it('with nothing replaced, a mismatch emails the operator with no setting at all, once an hour for the address', async () => {
    await tinWith(addr(1));
    await recordFlagged();
    await vi.waitFor(() => expect(outbox.sent).toHaveLength(1));
    expect(outbox.sent[0].to).toBe('operator-a@example.test');
    expect(outbox.sent[0].subject).toMatch(/^Action needed/);
    expect(outbox.sent[0].text).not.toContain(addr(1));

    await recordFlagged(); // the same address again within the hour
    await recordFlagged();
    await new Promise((r) => setTimeout(r, 40));
    expect(outbox.sent).toHaveLength(1);
  });

  const recordFlagged = () => checkLog.recordKeyedCheck(KEYED({ status: 'mismatch', now: new Date() }));

  it('with the mail down, the answer is still the same bytes as with the mail up', async () => {
    await tinWith(addr(1));
    const up = await recordFlagged();
    await new Promise((r) => setTimeout(r, 40));
    fake.tables.set('agent_alert_claims', []); // so the next check tries to send again
    outbox.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = await recordFlagged();
    await new Promise((r) => setTimeout(r, 40));
    expect(strip(down)).toEqual(strip(up));
  });
});

describe('the delivery store', () => {
  it('reads an account that set nothing as everything off', async () => {
    expect(await delivery.readSettings('never-seen')).toEqual({ cadence: 'off', establishedAlerts: false, lastDigestKey: null });
  });

  it('keeps the settings of each account apart', async () => {
    await delivery.writeSettings(A, { cadence: 'daily', establishedAlerts: true }, '2026-10-01 00:00:00');
    await delivery.writeSettings(B, { cadence: 'weekly', establishedAlerts: false }, '2026-10-01 00:00:00');
    expect(await delivery.readSettings(A)).toMatchObject({ cadence: 'daily', establishedAlerts: true });
    expect(await delivery.readSettings(B)).toMatchObject({ cadence: 'weekly', establishedAlerts: false });
    await delivery.writeSettings(A, { cadence: 'off', establishedAlerts: false }, '2026-10-02 00:00:00');
    expect(await delivery.readSettings(A)).toMatchObject({ cadence: 'off', establishedAlerts: false });
    expect(await delivery.readSettings(B)).toMatchObject({ cadence: 'weekly' });
  });

  it('lists only the accounts with a digest on, in order, and says what each last got', async () => {
    await delivery.writeSettings('tenant-c', { cadence: 'issues', establishedAlerts: false }, '2026-10-01 00:00:00');
    await delivery.writeSettings(B, { cadence: 'off', establishedAlerts: true }, '2026-10-01 00:00:00');
    await delivery.writeSettings(A, { cadence: 'daily', establishedAlerts: false }, '2026-10-01 00:00:00');
    expect(await delivery.listOptedIn(10)).toEqual([
      { tenantId: A, cadence: 'daily', lastDigestKey: null },
      { tenantId: 'tenant-c', cadence: 'issues', lastDigestKey: null },
    ]);
    expect(await delivery.listOptedIn(1)).toHaveLength(1);
  });

  it('claims a digest for one caller only, gives it back only if it is still theirs, and saving settings does not forget the last digest', async () => {
    await delivery.writeSettings(A, { cadence: 'daily', establishedAlerts: false }, '2026-10-01 00:00:00');
    expect(await delivery.claimDigest(A, 'daily:2026-10-17', 'daily')).toBe(true);
    expect(await delivery.claimDigest(A, 'daily:2026-10-17', 'daily')).toBe(false);
    expect(await delivery.claimDigest(B, 'daily:2026-10-17', 'daily')).toBe(false); // B has no settings row: nothing to claim
    await delivery.writeSettings(A, { cadence: 'daily', establishedAlerts: true }, '2026-10-02 00:00:00');
    expect((await delivery.readSettings(A)).lastDigestKey).toBe('daily:2026-10-17');
    await delivery.releaseDigest(A, 'daily:2026-10-16', null); // not the current one: left alone
    expect((await delivery.readSettings(A)).lastDigestKey).toBe('daily:2026-10-17');
    await delivery.releaseDigest(A, 'daily:2026-10-17', null);
    expect((await delivery.readSettings(A)).lastDigestKey).toBeNull();
    expect(await delivery.claimDigest(A, 'daily:2026-10-17', 'daily')).toBe(true);
    const racing = await Promise.all(Array.from({ length: 8 }, () => delivery.claimDigest(A, 'daily:2026-10-18', 'daily')));
    expect(racing.filter(Boolean)).toHaveLength(1);
  });

  it('every statement names the account', async () => {
    await delivery.writeSettings(A, { cadence: 'daily', establishedAlerts: true }, '2026-10-01 00:00:00');
    await delivery.readSettings(A);
    await delivery.claimDigest(A, 'k', 'daily');
    await delivery.releaseDigest(A, 'k', null);
    await delivery.claimAlert(A, 't', addr(1), NOW.toISOString(), NOW.toISOString());
    await delivery.claimAlert(A, 't', addr(1), '2026-10-18T14:00:00.000Z', '2026-10-18T13:00:00.000Z'); // the address is known now: moved forward
    await delivery.releaseAlert(A, 't', addr(1), '2026-10-18T14:00:00.000Z');
    const own = fake.log.map((s) => s.sql).filter((sql) => /^(INSERT|UPDATE|SELECT)\b/i.test(sql) && /agent_(report_settings|alert_claims)/.test(sql));
    expect(own.length).toBeGreaterThanOrEqual(8);
    for (const sql of own) expect(sql, sql).toMatch(/\btenant_id\b/);
  });
});

describe('the unmatched-payment email', () => {
  const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

  it('always goes, with no switch, links to the agent\'s page, and carries no address, label or amount', async () => {
    expect(await alerts.alertCheck(info({ kind: 'unmatched', tinId: 'tin-7', address: addr(5) }), alertDeps())).toBe('sent');
    const mail = outbox.sent[0];
    expect(mail.to).toBe('operator-a@example.test');
    expect(mail.subject).toBe('Action needed: an agent paid an address it never asked about');
    expect(mail.text).toContain("One of your agents' wallets sent a payment to an address that is not on its list, and the agent asked no check about that address in the hour before.");
    expect(mail.text).toContain(`${APP}/dashboard/agentics/tins/tin-7`);
    expect(mail.text).not.toContain('/dashboard/agentics/reports');
    expect(mail.text).toContain('This email does not show the address or the amount.');
    expect(`${mail.subject}\n${mail.text}`.toLowerCase()).not.toContain(addr(5).toLowerCase());
    expect(mail.text).not.toMatch(/\$\d|\bETH\b|\bUSDC\b/);
    expect(mail.text).not.toMatch(/\b(stops?|stopped|blocks?|blocked|halted|reversed?)\b/i);
    expect(mail.text).not.toMatch(/\bsafe\b/i);
  });

  it('goes at most once an hour for the same address, then again after the hour', async () => {
    const u = info({ kind: 'unmatched' });
    expect(await alerts.alertCheck(u, alertDeps())).toBe('sent');
    expect(await alerts.alertCheck(u, alertDeps(later(10)))).toBe('rate_limited');
    expect(await alerts.alertCheck(info({ kind: 'unmatched', address: addr(2) }), alertDeps(later(10)))).toBe('sent');
    expect(await alerts.alertCheck(u, alertDeps(later(61)))).toBe('sent');
    expect(outbox.sent).toHaveLength(3);
  });

  it('has an hour of its own: a payment and a check about the same address never use up each other\'s email', async () => {
    expect(await alerts.alertCheck(info({ kind: 'mismatch' }), alertDeps())).toBe('sent');
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps(later(1)))).toBe('sent');
    expect(await alerts.alertCheck(info({ kind: 'flagged' }), alertDeps(later(2)))).toBe('rate_limited');
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps(later(3)))).toBe('rate_limited');
    expect(alerts.claimKeyOf({ address: addr(1), kind: 'unmatched' })).toBe(`${addr(1)}|unmatched`);
    expect(alerts.claimKeyOf({ address: addr(1), kind: 'mismatch' })).toBe(addr(1));
  });

  it('gives its hour back when the send fails, so the next unmatched payment tries again', async () => {
    outbox.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps())).toBe('failed');
    outbox.fail = false;
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps(later(1)))).toBe('sent');
  });

  it('says nothing, and claims nothing, for an account with no operator email', async () => {
    expect(await alerts.alertCheck(info({ kind: 'unmatched', tenantId: 'tenant-none' }), alertDeps())).toBe('no_recipient');
    expect(fake.rows('agent_alert_claims') ?? []).toEqual([]);
  });

  it('emails a payment no older than 36 hours when it is read, and not one older', () => {
    const now = NOW.getTime();
    expect(alerts.unmatchedAlertDue(now - 36 * 3_600_000, now)).toBe(true);
    expect(alerts.unmatchedAlertDue(now - 36 * 3_600_000 - 1, now)).toBe(false);
    expect(alerts.unmatchedAlertDue(now - 60_000, now)).toBe(true);
    expect(alerts.unmatchedAlertDue(Number.NaN, now)).toBe(false);
  });
});

describe('the unmatched-payment email counts the payments it covers', () => {
  let events: typeof import('../../src/lib/agentVault/events');
  let seq = 0;
  beforeEach(async () => {
    events = await import('../../src/lib/agentVault/events');
  });
  const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);
  const stamp = (d: Date) => d.toISOString().slice(0, 19).replace('T', ' ');

  /** A transfer in the ledger, written at `written` (the table's own created_at), made at `made`. */
  async function payment(o: { to?: string; made: Date; written: Date; unmatched?: boolean; direction?: 'in' | 'out'; tin?: string }) {
    seq += 1;
    const e = await events.insertTransactionEvent(A, {
      tinId: o.tin ?? 'tin-1', address: o.to ?? addr(1), chain: 'ethereum', registry: 'none', leg: `native:${seq}`, answer: 'unknown', status: null,
      tx: { hash: `0x${seq.toString(16).padStart(64, '0')}`, direction: o.direction ?? 'out', wallet: addr(50), amount: '1', asset: 'ETH', assetContract: null, usd: 10, blockNumber: seq },
      detail: { counterparty: 'unregistered', unmatched: o.unmatched ?? true },
      at: o.made.toISOString(),
    });
    fake.rows('agent_events').find((r) => r.id === e.id)!.created_at = stamp(o.written);
  }
  const unmatchedMail = () => outbox.sent.filter((m) => m.subject.includes('never asked about'));

  it('the first email counts every payment the read found, and none it should not', async () => {
    for (const n of [-30, -20, -10]) await payment({ made: minutes(n), written: minutes(-1) });
    await payment({ made: minutes(-5), written: minutes(-1), unmatched: false });             // matched: not counted
    await payment({ made: minutes(-5), written: minutes(-1), direction: 'in' });              // received: not counted
    await payment({ to: addr(2), made: minutes(-5), written: minutes(-1) });                  // another address
    await payment({ tin: 'tin-2', made: minutes(-5), written: minutes(-1) });                 // another agent
    await payment({ made: new Date(NOW.getTime() - 37 * 3_600_000), written: minutes(-1) });  // too old to email: not counted
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps())).toBe('sent');
    const text = unmatchedMail()[0].text;
    expect(text).toContain('Your agent made 3 payments to this address without a check first.');
    expect(text).not.toContain('since our last email');
  });

  it('one payment is said in the singular', async () => {
    await payment({ made: minutes(-3), written: minutes(-1) });
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps())).toBe('sent');
    expect(unmatchedMail()[0].text).toContain('Your agent made 1 payment to this address without a check first.');
  });

  it('the next email counts the payments the hourly limit kept quiet, plus the one that calls it, since the last email', async () => {
    await payment({ made: minutes(-3), written: minutes(-1) });
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps())).toBe('sent');
    await payment({ made: minutes(5), written: minutes(6) });
    await payment({ made: minutes(10), written: minutes(11) });
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps(minutes(11)))).toBe('rate_limited');
    await payment({ made: minutes(70), written: minutes(71) });
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps(minutes(71)))).toBe('sent');
    const mails = unmatchedMail();
    expect(mails).toHaveLength(2);
    expect(mails[1].text).toContain('Your agent made 3 payments to this address without a check first since our last email.');
  });

  it('after a send that failed, the next email counts those payments too', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const n of [-4, -3]) await payment({ made: minutes(n), written: minutes(-1) });
    outbox.fail = true;
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps())).toBe('failed');
    outbox.fail = false;
    await payment({ made: minutes(2), written: minutes(3) });
    expect(await alerts.alertCheck(info({ kind: 'unmatched' }), alertDeps(minutes(3)))).toBe('sent');
    const text = unmatchedMail()[0].text;
    expect(text).toContain('Your agent made 3 payments to this address without a check first.');
    expect(text).not.toContain('since our last email');
  });

  it('a count, never an amount: still no address, label or amount in the email', async () => {
    for (const n of [-4, -3]) await payment({ made: minutes(n), written: minutes(-1) });
    await alerts.alertCheck(info({ kind: 'unmatched', address: addr(1) }), alertDeps());
    const mail = unmatchedMail()[0];
    expect(`${mail.subject}\n${mail.text}`.toLowerCase()).not.toContain(addr(1).toLowerCase());
    expect(mail.text).not.toMatch(/\$\d|\bETH\b/);
  });
});

describe('the account\'s copy of each alert (account_messages)', () => {
  const record = vi.fn<(input: unknown, outcome: unknown) => Promise<string | null>>(async () => 'row-id');
  const withRecord = (now: Date = NOW) => ({ ...alertDeps(now), record });

  beforeEach(() => record.mockClear());

  it('a sent alert is recorded once, under the account, naming the agent and never the address', async () => {
    expect(await alerts.alertCheck(info(), withRecord())).toBe('sent');
    expect(record).toHaveBeenCalledTimes(1);
    const [row, outcome] = record.mock.calls[0] as unknown as [Record<string, unknown>, Record<string, unknown>];
    expect(row).toMatchObject({ tenantId: A, kind: 'agent_alert', ref: 'tin-1', lang: 'en', templateVersion: 'agent-alert/1', to: 'operator-a@example.test' });
    expect(row.subject).toBe(outbox.sent[0].subject);
    expect(JSON.stringify(row)).not.toContain(addr(1));
    expect(outcome).toEqual({ status: 'sent', messageId: null, error: null });
    // The hour is spent: the next check records nothing more.
    expect(await alerts.alertCheck(info(), withRecord())).toBe('rate_limited');
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('a failed send is recorded as failed with a short class, and the hour is still given back', async () => {
    outbox.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await alerts.alertCheck(info(), withRecord())).toBe('failed');
    expect(record).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0][1]).toEqual({ status: 'failed', messageId: null, error: 'connection_refused' });
    outbox.fail = false;
    expect(await alerts.alertCheck(info(), withRecord(new Date(NOW.getTime() + 60_000)))).toBe('sent');
    expect(record.mock.calls[1][1]).toMatchObject({ status: 'sent' });
  });

  it('a check that alerts nobody (no address on file, or an Established answer with the switch off) records nothing', async () => {
    expect(await alerts.alertCheck(info({ kind: 'established' }), withRecord())).toBe('not_turned_on');
    outbox.inboxes[A] = null;
    expect(await alerts.alertCheck(info(), withRecord())).toBe('no_recipient');
    expect(record).not.toHaveBeenCalled();
  });
});
