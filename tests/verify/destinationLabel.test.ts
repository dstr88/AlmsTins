import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * The owner's own label on a destination ("Front counter") can be added, changed and removed
 * after the destination is registered, on a wallet and on a payment link, by the same rules as
 * when adding one. Changing it changes nothing else, and a label change and a monitor-URL change
 * never touch each other's field.
 *
 * The routes and the registry run for real over an in-memory stand-in that answers only the
 * statements these paths issue and applies exactly the columns an UPDATE names, so a write to
 * any other column would show. Every address, link and name is made up.
 */
type Row = Record<string, unknown> & { id: string; tenant_id: string; value: string; label: string | null };
const mem = vi.hoisted(() => ({
  rows: [] as any[],
  names: [] as { name_key: string; tenant_id: string; display_name: string; domain: string }[],
  domains: [] as { tenant_id: string; domain: string }[],
  writes: [] as string[],
  session: null as { tenantId: string; isDemo: boolean } | null,
}));

vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => mem.session }));
vi.mock('@/lib/verifyPlanEnd', () => ({ reconcileVerifyPlan: async () => {}, getVerifyPlanNotice: async () => null }));
vi.mock('@/lib/db', () => {
  const execute = async (stmt: { sql: string; args?: unknown[] }) => {
    const sql = stmt.sql.replace(/\s+/g, ' ').trim();
    const args = (stmt.args ?? []) as any[];
    if (/^(CREATE|ALTER) /.test(sql) || sql.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
    const update = /^UPDATE verify_destinations SET (.+) WHERE id = \? AND tenant_id = \?$/.exec(sql);
    if (update) {
      const sets = update[1].split(',').map((s) => s.trim().split(' = '));
      const values = sets.map(([, v]) => (v === '?' ? args.shift() : v === 'NULL' ? null : `unread ${v}`));
      const hit = mem.rows.filter((r) => r.id === args[0] && r.tenant_id === args[1]);
      for (const r of hit) sets.forEach(([col], i) => { r[col] = values[i]; });
      mem.writes.push(sql);
      return { rows: [], rowsAffected: hit.length };
    }
    if (/^UPDATE verify_destinations /.test(sql)) return { rows: [] }; // the cold-start backfills
    if (/FROM verify_destinations WHERE id = \? AND tenant_id = \?$/.test(sql)) return { rows: mem.rows.filter((r) => r.id === args[0] && r.tenant_id === args[1]) };
    if (sql.startsWith('SELECT 1 FROM verify_destinations WHERE tenant_id = ? AND kind = ? AND value = ?')) {
      return { rows: mem.rows.filter((r) => r.tenant_id === args[0] && r.kind === args[1] && r.value === args[2]) };
    }
    if (sql.startsWith('SELECT COUNT(*) AS cnt FROM verify_destinations')) return { rows: [{ cnt: 0 }] };
    if (sql.startsWith('SELECT plan, status, paid_through FROM verify_subscriptions')) return { rows: [] };
    if (sql.startsWith('INSERT INTO verify_destinations')) {
      const [id, tenant_id, kind, rail, value, label] = args;
      mem.rows.push({ id, tenant_id, kind, rail, value, label, registered_at: '2026-12-01 00:00:00' });
      return { rows: [], rowsAffected: 1 };
    }
    if (sql.startsWith('SELECT tenant_id FROM verify_claimed_names WHERE name_key = ?')) return { rows: mem.names.filter((n) => n.name_key === args[0]) };
    if (sql.startsWith("SELECT domain FROM verify_domain_proofs WHERE tenant_id = ? AND status = 'proven'")) return { rows: mem.domains.filter((d) => d.tenant_id === args[0]) };
    if (sql.startsWith("SELECT 1 FROM verify_domain_proofs WHERE tenant_id = ? AND status = 'proven'")) return { rows: [] };
    if (sql.startsWith('INSERT INTO verify_claimed_names')) {
      const [name_key, tenant_id, display_name, domain] = args;
      if (!mem.names.some((n) => n.name_key === name_key)) mem.names.push({ name_key, tenant_id, display_name, domain });
      return { rows: [] };
    }
    throw new Error(`unexpected statement: ${sql}`);
  };
  return { db: { execute, batch: async (stmts: any[]) => { const out = []; for (const s of stmts) out.push(await execute(s)); return out; } } };
});

import { PATCH } from '../../src/pages/api/verify/destinations/[id]';
import { POST } from '../../src/pages/api/verify/destinations/index';
import { DESTINATION_LABEL_MAX, cleanDestinationLabel, saveDestinationLabel } from '../../src/lib/verifyDestinationLabel';
import { OWNER_TENANT_ID } from '../../src/lib/owner';
import { PAGE_WATCH_OPEN, maySetWatchedPage } from '../../src/lib/pageWatch';
import * as dash from '../../src/i18n/dashboard/verify';

const ME = 't-owner';
const OTHER = 't-other';
const WATCHED = 'https://shop.example/pay';

/** A wallet with everything a label change must leave alone: a claim, a test, a website, a monitor, a pause. */
const wallet = (over: Partial<Row> = {}): Row => ({
  id: 'w1', tenant_id: ME, kind: 'address', rail: 'ethereum', value: '0x' + 'ab'.repeat(20), label: null, display_hint: null,
  proof_method: 'micro_deposit', proof_status: 'proven', proof_domain: 'shop.example', domain_anchored_at: '2026-03-01 00:00:00',
  last_confirmed_at: '2026-12-10 00:00:00', registered_at: '2026-01-01 00:00:00', proven_at: '2026-01-02 00:00:00',
  last_tested_at: '2026-06-01 00:00:00', monitor_url: WATCHED, monitor_status: 'present', monitor_checked_at: '2026-12-10 00:00:00',
  platform_listed_at: null, paused_at: '2026-12-05 00:00:00', keep_at: null, legacy_unbound: false, updated_at: 'before', ...over,
});
const link = (over: Partial<Row> = {}): Row => wallet({
  id: 'q1', kind: 'qr', rail: 'url', value: 'https://buy.example.com/made_up_1', proof_method: 'account_claim', proof_domain: null,
  domain_anchored_at: null, last_tested_at: null, paused_at: null, ...over,
});

async function call(handler: any, id: string, body: unknown) {
  const request = new Request(`https://almstins.com/api/verify/destinations/${id}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const res: Response = await handler({ request, params: { id } });
  return { status: res.status, body: await res.json() };
}
const patch = (id: string, body: unknown) => call(PATCH, id, body);
const row = (id: string) => mem.rows.find((r) => r.id === id) as Row;

beforeEach(() => {
  mem.session = { tenantId: ME, isDemo: false };
  mem.rows = [wallet(), link()];
  mem.names = [];
  mem.domains = [];
  mem.writes = [];
});

describe('an address that does not fit its network', () => {
  // Public, well-known examples: EIP-55's own test address, Bitcoin's first block, Tether's Tron contract.
  const EVM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
  const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
  const GENESIS = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
  const add = (rail: string, value: string) => call(POST, '', { kind: 'address', rail, value, label: null });

  it.each([
    ['a Tron address filed as Ethereum', 'ethereum', TRON, 'wrong_network'],
    ['a 0x address filed as Solana', 'solana', EVM, 'wrong_network'],
    ['a 0x address with a character missing', 'ethereum', EVM.slice(0, -1), 'address_format'],
    ['a 0x address with one letter wrong', 'ethereum', EVM.replace('aAeb', 'aAec'), 'address_format'],
    ['a mistyped Bitcoin address starting with 1', 'bitcoin', `${GENESIS.slice(0, -1)}b`, 'address_format'],
    ['two addresses at once', 'ethereum', `${EVM} ${EVM}`, 'address_format'],
    ['plain words', 'ethereum', 'hello there', 'address_format'],
  ])('%s is refused, and nothing is saved', async (_what, rail, value, error) => {
    mem.rows = [];
    const res = await add(rail, value);
    expect(res).toMatchObject({ status: 400, body: { ok: false, error } });
    expect(mem.rows).toEqual([]);
  });

  it('says which network it is on', async () => {
    expect((await add('ethereum', TRON)).body.message).toBe('This is a Tron address. Choose Tron and add it again.');
    expect((await add('solana', EVM)).body.message).toContain('Ethereum, Polygon or Avalanche');
  });

  it('a good address is saved exactly as typed', async () => {
    mem.rows = [];
    expect((await add('polygon', EVM)).status).toBe(200);
    expect((await add('bitcoin', GENESIS)).status).toBe(200);
    expect(mem.rows.map((r) => r.value)).toEqual([EVM, GENESIS]);
  });
});

describe.each([['a wallet', 'w1'], ['a payment link', 'q1']])('the label on %s', (_what, id) => {
  it('is added, changed and removed, and nothing else on the row moves', async () => {
    const { label: _l, updated_at: _u, ...before } = { ...row(id) };
    for (const [sent, stored] of [['Front counter', 'Front counter'], ['Back office', 'Back office'], ['', null], ['Till', 'Till'], ['   ', null], ['Till', 'Till'], [null, null]] as const) {
      const res = await patch(id, { label: sent });
      expect(res.status).toBe(200);
      expect(res.body.destination.label).toBe(stored);
      const { label, updated_at: _w, ...after } = { ...row(id) };
      expect(label).toBe(stored);
      expect(after).toEqual(before);
    }
    // One column besides the row's own stamp, on every write.
    expect(new Set(mem.writes)).toEqual(new Set(['UPDATE verify_destinations SET label = ?, updated_at = ? WHERE id = ? AND tenant_id = ?']));
  });

  it('is refused on another account’s row, which stays as it was and reserves no name', async () => {
    mem.rows = [{ ...row(id), tenant_id: OTHER, label: 'Theirs' }];
    mem.domains = [{ tenant_id: ME, domain: 'acme.example' }];
    const res = await patch(id, { label: 'Acme' });
    expect(res.status).toBe(404);
    expect(row(id).label).toBe('Theirs');
    expect(mem.names).toEqual([]);
    expect(mem.writes).toEqual([]);
  });
});

describe('who may change a label', () => {
  it('the demo account is refused, and so is a visitor who is not signed in', async () => {
    mem.session = { tenantId: ME, isDemo: true };
    expect(await patch('w1', { label: 'Till' })).toMatchObject({ status: 403, body: { error: 'demo_readonly' } });
    mem.session = null;
    expect((await patch('w1', { label: 'Till' })).status).toBe(401);
    expect(mem.writes).toEqual([]);
  });
});

/** Both ways a label is saved, so one rule serves both. */
const add = async (label: string) => {
  const res = await call(POST, '', { kind: 'address', rail: 'ethereum', value: '0x' + 'cd'.repeat(20), label });
  return { status: res.status, body: res.body, stored: mem.rows.find((r) => r.value === '0x' + 'cd'.repeat(20))?.label };
};
const change = async (label: string) => ({ ...(await patch('w1', { label })), stored: row('w1').label });

describe.each([['adding', add], ['changing', change]])('the label rules when %s', (_how, save) => {
  it('trims the text', async () => {
    expect((await save('  Front counter  ')).stored).toBe('Front counter');
  });

  it('a longer label is cut at 80', async () => {
    expect(DESTINATION_LABEL_MAX).toBe(80);
    expect((await save('x'.repeat(81))).stored).toBe('x'.repeat(80));
  });

  it('refuses a name another business verified, in any spelling, and saves nothing', async () => {
    mem.names = [{ name_key: 'acme', tenant_id: OTHER, display_name: 'Acme', domain: 'acme.example' }];
    const res = await save('  ACME ');
    expect(res).toMatchObject({ status: 409, body: { ok: false, error: 'name_taken' } });
    expect(res.stored ?? null).toBeNull();
  });

  it('a label that matches this account’s proven domain becomes its public business name', async () => {
    mem.domains = [{ tenant_id: ME, domain: 'acme.example' }];
    expect((await save('Acme')).status).toBe(200);
    expect(mem.names).toMatchObject([{ name_key: 'acme', tenant_id: ME, display_name: 'Acme' }]);
  });
});

it('a public business name stays when its label is changed or removed', async () => {
  mem.domains = [{ tenant_id: ME, domain: 'acme.example' }];
  await patch('w1', { label: 'Acme' });
  const claimed = structuredClone(mem.names);
  await patch('w1', { label: 'Front counter' });
  await patch('w1', { label: null });
  expect(claimed).toHaveLength(1);
  expect(mem.names).toEqual(claimed);
});

describe('the monitor URL, on the same route', () => {
  it('is refused from any other account while page watching is closed, and nothing is written', async () => {
    expect(PAGE_WATCH_OPEN).toBe(false);
    for (const url of ['https://shop.example/new', 'http://shop.example', ' x ']) {
      expect(await patch('w1', { monitorUrl: url })).toMatchObject({ status: 403, body: { ok: false, error: 'not_open' } });
    }
    expect(row('w1')).toEqual(wallet());
    expect(mem.writes).toEqual([]);
  });

  it('any account can still clear a page it saved', async () => {
    for (const cleared of [null, '', '  ']) {
      row('w1').monitor_url = WATCHED;
      expect((await patch('w1', { monitorUrl: cleared })).status).toBe(200);
      expect(row('w1').monitor_url).toBeNull();
    }
  });

  it('one switch opens it to every account', () => {
    expect(maySetWatchedPage(ME)).toBe(false);
    expect(maySetWatchedPage(ME, true)).toBe(true);
    expect(maySetWatchedPage(OWNER_TENANT_ID)).toBe(true);
    expect(maySetWatchedPage(null)).toBe(false);
  });

  it('is still set and cleared by the deployment owner, and leaves the label alone', async () => {
    mem.session = { tenantId: OWNER_TENANT_ID, isDemo: false };
    mem.rows = [wallet({ tenant_id: OWNER_TENANT_ID })];
    row('w1').label = 'Till';
    expect((await patch('w1', { monitorUrl: 'https://shop.example/new' })).body.destination.monitorUrl).toBe('https://shop.example/new');
    for (const cleared of [null, '']) {
      row('w1').monitor_url = WATCHED;
      expect((await patch('w1', { monitorUrl: cleared })).status).toBe(200);
      expect(row('w1').monitor_url).toBeNull();
    }
    expect((await patch('w1', { monitorUrl: 'http://shop.example' })).body.error).toBe('invalid_url');
    expect(row('w1').label).toBe('Till');
  });

  it('a request that names neither field, both, or a label that is not text changes nothing', async () => {
    for (const body of [{}, null, 'not json', [], { label: 'Till', monitorUrl: null }, { label: 7 }, { label: {} }]) {
      expect((await patch('w1', body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(row('w1')).toEqual(wallet());
  });
});

describe('what the browser sends and says', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const answer = (body: unknown) => { const f = vi.fn(async () => new Response(JSON.stringify(body))); vi.stubGlobal('fetch', f); return f; };

  it('names the label and no other field', async () => {
    const f = answer({ ok: true });
    expect(await saveDestinationLabel('w/1', '  Till ', dash.en)).toEqual({ ok: true });
    await saveDestinationLabel('w1', '  ', dash.en);
    const calls = f.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toBe('/api/verify/destinations/w%2F1');
    expect(calls.map(([, init]) => [init.method, init.body])).toEqual([['PATCH', '{"label":"Till"}'], ['PATCH', '{"label":null}']]);
  });

  it('a taken name reads as it does when adding; anything else is one plain sentence', async () => {
    answer({ ok: false, error: 'name_taken', message: 'x' });
    expect(await saveDestinationLabel('w1', 'Acme', dash.es)).toEqual({ ok: false, text: dash.es.addErrNameTaken });
    answer({ ok: false, error: 'not_found', message: 'Destination not found.' });
    expect(await saveDestinationLabel('w1', 'Acme', dash.fr)).toEqual({ ok: false, text: dash.fr.labelSaveError });
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    expect(await saveDestinationLabel('w1', 'Acme', dash.en)).toEqual({ ok: false, text: dash.en.labelSaveError });
  });

  it('the rule is the same one the server applies', () => {
    expect([null, undefined, '', '  ', ' a '].map(cleanDestinationLabel)).toEqual([null, null, null, null, 'a']);
  });
});

describe('the dashboard row', () => {
  let View: (p: any) => React.ReactElement;
  let Editor: (p: any) => React.ReactElement;
  beforeAll(async () => {
    (globalThis as any).React = React;
    View = (await import('../../src/components/verify/VerifyDashboard')).VerifyDashboardView as any;
    Editor = (await import('../../src/components/verify/DestinationLabelEditor')).DestinationLabelEditor as any;
  });
  const dest = (kind: 'address' | 'qr', label: string | null) => ({
    id: kind, kind, rail: kind === 'qr' ? 'url' : 'bitcoin', value: `made-up-${kind}`, label, displayHint: null,
    proofStatus: 'unproven', proofMethod: 'none', proofDomain: null, domainAnchoredAt: null, lastConfirmedAt: null, lastTestedAt: null,
    provenAt: null, registeredAt: '2026-12-01 12:00:00', monitorUrl: null, monitorStatus: null, monitorCheckedAt: null,
  });
  const render = (label: string | null, isDemo = false) => renderToStaticMarkup(React.createElement(View, {
    t: dash.en, isDemo, entitiesApproved: false, firstRun: false, destinations: [dest('address', label), dest('qr', label)],
    limits: { address: 2, qr: 1, total: null }, planName: 'Free', planId: 'free', loading: false, error: null,
    firstId: null, proveRequest: null, billing: null, onChange: () => {}, onRegisteredFirst: () => {}, onStartProof: () => {},
  }));

  it('offers "Add label" without one and "Edit label" with one, on wallets and payment links', () => {
    const none = render(null);
    expect(none.match(/>Add label<\/button>/g)).toHaveLength(2);
    expect(none).toContain('aria-label="Add label: made-up-qr"');
    const some = render('Front counter');
    expect(some.match(/>Edit label<\/button>/g)).toHaveLength(2);
    expect(some).toContain('aria-label="Edit label: Front counter"');
    expect(some).not.toContain('Add label');
  });

  it('is not offered in the demo', () => {
    expect(render('Front counter', true)).not.toMatch(/Add label|Edit label/);
  });

  it.each(Object.entries({ en: dash.en, es: dash.es, fr: dash.fr }))('the field in %s: named, prefilled, 80 characters, with its note', (_lang, t) => {
    const html = renderToStaticMarkup(React.createElement(Editor, { id: 'w1', label: 'Till', t, onSaved: () => {}, onClose: () => {} }));
    const input = /<input[^>]*>/.exec(html)![0];
    expect(input).toContain('value="Till"');
    expect(input).toContain('maxLength="80"');
    const id = /id="([^"]+)"/.exec(input)![1];
    expect(html).toContain(`for="${id}"`);
    expect(html).toContain(`id="${/aria-describedby="([^"]+)"/.exec(input)![1]}"`);
    expect(html).toContain(t.labelRemoveHint);
    expect(html).toContain(t.labelNote);
    for (const s of [t.labelAddBtn, t.labelEditBtn, t.labelNote, t.labelRemoveHint, t.labelSaveError]) expect(s).not.toMatch(/[—–]/);
    expect(renderToStaticMarkup(React.createElement(Editor, { id: 'w1', label: null, t, onSaved: () => {}, onClose: () => {} }))).not.toContain(t.labelRemoveHint);
  });
});
