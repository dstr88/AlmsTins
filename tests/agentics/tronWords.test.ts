import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { addr, tronResult, walletResult } from '../helpers/agentVault';
import { brightLineViolations } from '../helpers/brightLineWording';
import { ALICE, BOB } from '../tron/fixtures';
import { copy } from '../../src/components/agentics/copy';
import { errorText } from '../../src/components/agentics/errors';
import { describePaste, planPaste, runPaste } from '../../src/components/agentics/paste';
import { parseLedgerLines, toLedgerRow, type ListChangeRow } from '../../src/lib/agentVault/ledgerView';
import { summarizeChecks } from '../../src/lib/agentVault/trustPolicy';
import { reasonText } from '../../src/lib/agentVault/reportText';
import { classifyCheck } from '../../src/lib/agentVault/report';
import { alertKindOf } from '../../src/lib/agentVault/alerts';
import { getAgentReportEmail } from '../../src/i18n/emails/agentReport';
import { transferFromAgentEvent } from '../../src/lib/lookalikeAlerts/server/scan';
import { failure } from '../../src/lib/agentVault/api';
import { addressFormatOf } from '../../src/lib/verifyCheckWarning';
import { VAULT_CHAINS, VAULT_LIST_CHAINS } from '../../src/lib/agentVault/addresses';
import type { Destination } from '../../src/lib/agentVault/store';
import type { LedgerEvent } from '../../src/lib/agentVault/events';
import * as policy from '../../src/i18n/privacyPolicy';
import * as terms from '../../src/i18n/termsOfService';
import * as learn from '../../src/i18n/learn';
import { enOpen } from '../../src/i18n/agentics';
import { items as enItems } from '../../src/i18n/faq/en';
import { items as esItems } from '../../src/i18n/faq/es';
import { items as frItems } from '../../src/i18n/faq/fr';

/**
 * What the screens, the files, the email and the public pages say about a Tron address on an agent's
 * list: every Pass says fewer checks ran and which one didn't, a freeze is said in plain words, and no
 * document claims what the product does not do. No database and no network; every value is invented.
 */
vi.mock('@/lib/db', () => ({ db: { execute: async () => { throw new Error('no database in this test'); } } }));

const ROOT = path.resolve(__dirname, '../..');
const source = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const textOf = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const NO_VERIFY = { level: null, domain: null, claimedElsewhere: false };
const AT = '2026-12-19T14:00:00.000Z';
const readout = (over: Parameters<typeof tronResult>[0] = {}) => summarizeChecks({ wallet: tronResult(over), verify: NO_VERIFY, checkedAt: AT, tron: true });
const dest = (over: Partial<Destination> = {}): Destination => ({ id: 'd1', tinId: 'tin-1', chain: 'tron', address: ALICE, label: 'USDT payouts', trustStatus: 'trusted', trust: readout(), checkedAt: AT, createdAt: AT, ...over }) as Destination;
const evm = (over: Partial<Destination> = {}) => dest({ id: 'd2', chain: 'ethereum', address: addr(1), trust: summarizeChecks({ wallet: walletResult(), verify: NO_VERIFY, checkedAt: AT }), ...over });
const plan = { plan: 'free', limits: { bots: 3, addresses: 15, wallets: 5 }, use: { bots: 1, addresses: 2, wallets: 0 } } as any;

let ui: typeof import('../../src/components/agentics/ui');
let RegistryPanel: typeof import('../../src/components/agentics/RegistryPanel').default;
let WalletsPanel: typeof import('../../src/components/agentics/WalletsPanel').default;
let QrPanel: typeof import('../../src/components/agentics/WalletQr').QrPanel;
let LedgerItem: typeof import('../../src/components/agentics/LedgerPanel').LedgerItem;
let LedgerPanel: typeof import('../../src/components/agentics/LedgerPanel').default;
let ex: typeof import('../../src/lib/agentVault/ledgerExport');
beforeAll(async () => {
  process.env.ALMSTINS_SIGNING_KEY = randomBytes(32).toString('hex');
  (globalThis as { React?: typeof React }).React = React;
  ui = await import('../../src/components/agentics/ui');
  RegistryPanel = (await import('../../src/components/agentics/RegistryPanel')).default;
  WalletsPanel = (await import('../../src/components/agentics/WalletsPanel')).default;
  ({ QrPanel } = await import('../../src/components/agentics/WalletQr'));
  ({ LedgerItem, default: LedgerPanel } = await import('../../src/components/agentics/LedgerPanel'));
  ex = await import('../../src/lib/agentVault/ledgerExport');
});
afterAll(() => { delete process.env.ALMSTINS_SIGNING_KEY; });
const render = (el: React.ReactElement) => renderToStaticMarkup(el);

const FEWER = 'Pass, fewer checks';
const NOTE = "No scam service we use screens Tron, so that check wasn't run.";

describe('the agent\'s page', () => {
  it('a Tron pass reads "Pass, fewer checks" with the line that says what was not run; another network\'s reads Pass', () => {
    const tron = textOf(render(React.createElement(RegistryPanel, { tinId: 'tin-1', destinations: [dest()], plan })));
    expect(tron).toContain(FEWER);
    expect(tron).toContain(NOTE);
    const html = render(React.createElement(ui.DestinationPill, { d: evm() }));
    expect(textOf(html).trim()).toMatch(/Pass$/);
    expect(render(React.createElement(ui.FewerChecksNote, { d: evm() }))).toBe('');
  });

  it('only a pass says it: a frozen, pending or unchecked Tron address keeps its own pill', () => {
    const others: Array<Partial<Destination>> = [
      { trustStatus: 'flagged', trust: readout({ flags: { tetherFrozen: true } }) },
      { trustStatus: 'pending', trust: readout({ coverage: { tetherFreeze: 'error' } }) },
      { trustStatus: 'pending', trust: null },
    ];
    for (const over of others) {
      expect(render(React.createElement(ui.DestinationPill, { d: dest(over) }))).not.toContain(FEWER);
      expect(render(React.createElement(ui.FewerChecksNote, { d: dest(over) }))).toBe('');
    }
  });

  it('the readout lists the freeze list for Tron alone, and never calls the missing screening clear', () => {
    const tron = textOf(render(React.createElement(ui.Readout, { id: 'r', d: dest() })));
    expect(tron).toContain("Tether's freeze list Not frozen");
    expect(tron).toContain('Not run: no scam service we use screens Tron');
    expect(textOf(render(React.createElement(ui.Readout, { id: 'r', d: evm() })))).not.toContain('Tether');
    const frozen = textOf(render(React.createElement(ui.Readout, { id: 'r', d: dest({ trustStatus: 'flagged', trust: readout({ flags: { tetherFrozen: true } }) }) })));
    expect(frozen).toContain('Frozen by Tether');
    expect(frozen).toContain("can't move, and that would include any USDT you send");
  });

  it('the QR window says it too', () => {
    const text = textOf(render(React.createElement(QrPanel, { subject: { kind: 'destination', destination: dest() }, chainName: 'Tron', titleId: 't', onClose: () => {} })));
    expect(text).toContain(FEWER);
    expect(text).toContain(NOTE);
    expect(text).toContain(ALICE);
  });

  it('the list form offers Tron and the wallet form never does', () => {
    const values = (html: string) => [...html.matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]);
    expect(values(render(React.createElement(RegistryPanel, { tinId: 'tin-1', destinations: [], plan })))).toEqual([...VAULT_LIST_CHAINS]);
    const wallets = values(render(React.createElement(WalletsPanel, { tinId: 'tin-1', wallets: [], plan })));
    expect(wallets).toEqual([...VAULT_CHAINS]);
    expect(wallets).not.toContain('tron');
  });

  it('a paste with Tron passes in it says how many took fewer checks, and one without says nothing of it', async () => {
    const answer = (destinations: unknown[]) => async () => ({ status: 201, ok: true, body: { ok: true, summary: { added: destinations.length, trusted: destinations.length, flagged: 0, pending: 0, skipped: 0, rejected: 0 }, destinations, skipped: [], rejected: [] } });
    const run = async (list: unknown[]) => describePaste(await runPaste(planPaste('x\ny'), { tinId: 'tin-1', chain: 'ethereum', call: answer(list) as any })).join(' ');
    expect(await run([dest(), evm()])).toContain("1 of the trusted is on Tron: Pass, fewer checks. No scam service we use screens Tron, so that check wasn't run");
    expect(await run([evm()])).not.toContain('Tron');
  });

  it('every refusal has its words, and the server answers them as a bad request', () => {
    for (const code of ['tron_wallet_not_watched', 'invalid_tron_address'] as const) {
      expect(failure({ ok: false, error: code }).status).toBe(400);
      expect(errorText(code)).not.toBe(copy.errors.generic);
    }
    expect(errorText('tron_wallet_not_watched')).toContain("Tron wallets aren't watched yet");
    expect(copy.registry.lineReasons.bad_tron_address).toContain('capital letters');
    expect(copy.registry.lineReasons.wrong_chain).toContain('A 0x address is never on Tron');
  });
});

describe('the ledger, the record of changes, the report and the email', () => {
  const check = (screening: Record<string, unknown>, over: Partial<LedgerEvent> = {}): LedgerEvent => ({
    id: '00000000-0000-4000-8000-000000000001', tinId: 'tin-1', kind: 'checked', at: AT, address: ALICE, chain: 'tron', answer: 'consistent-with-history', registry: 'trusted',
    status: 'unknown', keyId: 'k1', sourceIp: null, tx: null, detail: { basis: 'registered_and_checked_before', screening }, ...over,
  });
  const PASS = { result: 'pass', hits: [], limits: [], checkedAt: AT, cached: false, notRun: ['scam_screening'] };

  it('a check\'s line says fewer checks, and a frozen address says why', () => {
    const line = (e: LedgerEvent) => textOf(render(React.createElement(LedgerItem, { row: toLedgerRow(e as never)! })));
    expect(line(check(PASS))).toContain(FEWER);
    expect(line(check(PASS))).toContain(NOTE);
    expect(line(check({ ...PASS, notRun: undefined }, { chain: 'ethereum', address: addr(1) }))).toContain('Sanctions and security screening: nothing found.');
    const frozen = line(check({ ...PASS, result: 'fail', hits: ['tetherFrozen'] }, { answer: 'flagged', detail: { basis: 'tether_frozen', screening: { ...PASS, result: 'fail', hits: ['tetherFrozen'] } } }));
    expect(frozen).toContain('Tether has frozen this address');
  });

  it('a list change to a Tron address says the new address passed with fewer checks', () => {
    const row = { id: 'l1', at: AT, kind: 'list', change: 'changed', source: 'list', chain: 'tron', oldAddress: ALICE, newAddress: BOB, label: null, by: 'pat@ops.example', confirmedBy: 'call', reason: 'New wallet', checks: { result: 'pass', hits: [], limits: [], notRun: ['scam_screening'] }, recorded: true } as ListChangeRow;
    const totals = { transactions: 0, bought: { transactions: 0, usd: 0, unpriced: 0 }, sold: { transactions: 0, usd: 0, unpriced: 0 }, fakes: 0, undecided: 0 } as any;
    const show = (r: ListChangeRow) => textOf(render(React.createElement(LedgerPanel, { tinId: 'tin-1', ledger: { rows: parseLedgerLines([r]), next: null }, totals })));
    expect(show(row)).toContain(`${FEWER}. ${NOTE}`);
    expect(show(row)).toContain(BOB);
    expect(show({ ...row, chain: 'ethereum', oldAddress: addr(1), newAddress: addr(2), checks: { result: 'pass', hits: [], limits: [] } })).not.toContain('fewer');
  });

  it('the signed file says scam screening was not run, only on Tron; the CSV says fewer checks, with no new column', () => {
    const tron = ex.leafOf(check(PASS))!;
    const eth = ex.leafOf(check({ ...PASS, notRun: undefined }, { id: '00000000-0000-4000-8000-000000000002', chain: 'ethereum', address: addr(1), at: '2026-12-19T14:01:00.000Z' }))!;
    expect(tron).toMatchObject({ address: ALICE, screening: 'pass', scam_screening: 'not_run' });
    expect('scam_screening' in eth).toBe(false);
    const bundle = ex.buildLedgerBundle({ tenantId: 'tenant-a', tin: { id: 'tin-1', label: 'Payouts agent' }, range: { from: '2026-12-19', to: '2026-12-19' }, partial: false, generatedAt: '2026-12-19T15:00:00.000Z', leaves: [tron, eth] });
    expect(ex.verifyLedgerBundle(bundle).verdict).toBe('verified');
    const csv = ex.ledgerCsv(bundle);
    expect(csv).toContain(ALICE);
    expect(csv).toContain('"pass, fewer checks"');
    expect(csv.match(/fewer checks/g)).toHaveLength(1);
    expect(ex.CSV_COLUMNS).toHaveLength(25);
  });

  it('a freeze is an issue in the report, and has an email of its own that never shows the address', () => {
    expect(classifyCheck({ answer: 'flagged', detail: { basis: 'tether_frozen' } })).toBe('issues');
    expect(reasonText('tether_frozen')).toContain('Tether has frozen this address');
    expect(alertKindOf('tether_frozen', 'unknown')).toBe('frozen');
    const mail = getAgentReportEmail('en').alert({ appBase: 'https://almstins.example', kind: 'frozen', tinId: 'tin-1' });
    expect(mail.text).toContain('a Tron address that Tether has frozen');
    expect(mail.text).not.toContain(ALICE);
  });

  it('the look-alike reading keeps a wallet\'s letters unless it is a 0x address', () => {
    const key = (wallet: string) => transferFromAgentEvent({ tin_id: 't', chain: 'tron', wallet, address: BOB, direction: 'in', amount: 1, asset: 'X', asset_contract: null, usd_value: null, detail_json: null, occurred_at: AT } as never).wallet;
    expect(key(ALICE)).toContain(ALICE);
    expect(key(addr(1).toUpperCase().replace('0X', '0x'))).toContain(addr(1));
  });
});

describe('a T address in the pre-send check', () => {
  it('is a typo when its checksum fails or its letters were lost, and null when it is right', () => {
    const typo = ALICE.slice(0, -1) + (ALICE.endsWith('a') ? 'b' : 'a');
    expect(addressFormatOf(ALICE)).toBeNull();
    for (const bad of [typo, ALICE.toLowerCase()]) expect(addressFormatOf(bad)).toBe('typo');
    for (const other of [addr(1), 'https://buy.stripe.example/x', '7'.repeat(44)]) expect(addressFormatOf(other)).toBeNull();
  });
});

describe('nothing here watches a Tron wallet', () => {
  it('the watcher, the explorers and the Live read take the wallet chains, never the list\'s', () => {
    for (const rel of ['watcher', 'explorer', 'baseRpc', 'liveRead', 'syncPass', 'transfers']) {
      let src = '';
      try { src = source(`src/lib/agentVault/${rel}.ts`); } catch { continue; }
      expect(src, rel).not.toMatch(/VAULT_LIST_CHAINS|parseListChain/);
    }
  });
});

describe('the documents', () => {
  const faq = { en: enItems, es: esItems, fr: frItems };
  const LANGS = ['en', 'es', 'fr'] as const;
  const answer = (l: (typeof LANGS)[number]) => faq[l].find((i) => i.id === 'faq-tron-checks')?.a ?? '';
  const docs = source('src/pages/agentics/docs.astro');
  const page = source('src/pages/changelog.astro');
  const entry = (start: string) => { const at = page.indexOf(start); expect(at, start).toBeGreaterThan(-1); return page.slice(at, page.indexOf('</article>', at)); };
  const agentics = entry('In Almstins Agentics, the addresses an agent may pay can now be on Tron.');
  const checker = entry('The Wallet &amp; Site Checker now asks Tether');

  it('the FAQ says what is checked, what is missed and that wallets are not watched, in every language', () => {
    for (const [l, lines] of [
      ['en', ['Pass, fewer checks', 'no scam service we use screens Tron', "doesn't watch Tron wallets yet", "doesn't say why"]],
      ['es', ['Pass, fewer checks', 'ningún servicio de estafas que usamos revisa Tron', 'todavía no vigila billeteras de Tron', 'no dice por qué']],
      ['fr', ['Pass, fewer checks', 'aucun service anti-arnaque que nous utilisons ne couvre Tron', 'ne surveille pas encore les portefeuilles Tron', 'ne dit pas pourquoi']],
    ] as const) for (const line of lines) expect(answer(l), `${l}: ${line}`).toContain(line);
  });

  it('the API docs name the fields, and say the vault reads no Tron wallet', () => {
    for (const s of ['notRun', 'tetherFrozen', '<b>Tron gets fewer checks.</b>', 'the vault reads no\n      Tron wallet', "Can I add my agent\\'s own Tron wallet?"]) expect(docs, s).toContain(s);
  });

  it('the policy says TronGrid receives a Tron address being checked, and the Agreement that fewer checks ran', () => {
    for (const l of LANGS) {
      const body = policy[l].body;
      const s10 = body.slice(body.indexOf('<h2>10.'), body.indexOf('<h2>11.'));
      const item = s10.split('<li>').find((i) => i.includes('honeypot.is'))!;
      expect(item, l).toContain('<strong>TronGrid</strong>');
      expect(item, l).toContain('Agentics');
      expect(body.slice(body.indexOf('<h2>5.'), body.indexOf('<h2>6.')), l).toContain('TronGrid');
      const b93 = terms[l].body.slice(terms[l].body.indexOf('<strong>B.9.3'), terms[l].body.indexOf('<strong>B.9.4'));
      expect(b93, l).toContain('Tether');
    }
  });

  it('the changelog, the door and Learn say it, and no text calls an address safe or uses an em dash', () => {
    expect(agentics).toContain('Privacy Policy version 1.32 and User Agreement version 1.32 are in effect.');
    expect(agentics).toContain("Agentics doesn't watch Tron wallets yet");
    expect(enOpen.landing.steps[0].body).toContain('No scam service we use screens Tron');
    const all = JSON.stringify(learn);
    for (const s of ['An agent’s own Tron wallet isn’t watched', 'La billetera de Tron de un agente no se vigila', 'Le portefeuille Tron d’un agent n’est pas surveillé']) expect(all).toContain(s);
    for (const text of [agentics, checker, answer('en'), copy.registry.fewer.note, copy.registry.lede, ...Object.values(copy.ledger.screeningTron)]) {
      expect(text).not.toMatch(/\bsafe\b|—/i);
      expect(brightLineViolations(text)).toEqual([]);
    }
    expect(answer('es')).not.toMatch(/—|\bsegur[ao]\b/i);
    expect(answer('fr')).not.toMatch(/—|\bsûre?\b/i);
  });
});
