import { describe, it, expect, beforeAll } from 'vitest';
import { verifyLabelsCopy } from '../../src/i18n/verifyLabels';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { addr } from '../helpers/agentVault';
import { shortenAddress } from '../../src/lib/addressDisplay';
import { brightLineViolations } from '../helpers/brightLineWording';
import type { TrustReadout } from '../../src/lib/agentVault/trustPolicy';
import type { Destination, AgentWallet } from '../../src/lib/agentVault/store';
import type { LedgerRow } from '../../src/lib/agentVault/ledgerView';
import type { AgentPageData, HomePageData, AgentCard } from '../../src/lib/agentVault/vaultPages';
import type { PlanSummary } from '../../src/lib/agentVault/entitlements';
import { copy } from '../../src/components/agentics/copy';
import { explorerTxHref } from '../../src/components/agentics/paths';
import { pillOf } from '../../src/components/agentics/ui';

/**
 * The Agent Vault's screens, rendered the way the server renders them. What matters here: every
 * string from the registry, the ledger or the chain comes out as escaped text (hostile text is
 * rendered to prove it); a status is always a word; a flagged address offers no way to trust it
 * anyway; the limits are said before they are reached and calmly when they are; the two honest
 * sentences are on the page; every link goes somewhere real; every class is Agentics'; every
 * control has a label. Interactions are covered where they can be, in the tests of the pure logic
 * they run (paste.test.ts, refresh.test.ts, clientApi.test.ts); the built server is exercised by
 * hand in a browser.
 *
 * The unit config compiles JSX with the classic runtime (React.createElement), so React is provided
 * as a global before the components are imported.
 */
let AgentsHome: typeof import('../../src/components/agentics/AgentsHome').default;
let AgentPage: typeof import('../../src/components/agentics/AgentPage').default;
let RegistryPanel: typeof import('../../src/components/agentics/RegistryPanel').default;
let WalletsPanel: typeof import('../../src/components/agentics/WalletsPanel').default;
let LedgerPanel: typeof import('../../src/components/agentics/LedgerPanel').default;
let LedgerItem: typeof import('../../src/components/agentics/LedgerPanel').LedgerItem;
let usdLine: typeof import('../../src/components/agentics/LedgerPanel').usdLine;
let AgentKeyCard: typeof import('../../src/components/agentics/AgentKeyCard').default;
let RemoveAgent: typeof import('../../src/components/agentics/RemoveAgent').default;
let PlanMeter: typeof import('../../src/components/agentics/PlanMeter').default;
let ui: typeof import('../../src/components/agentics/ui');
beforeAll(async () => {
  (globalThis as { React?: typeof React }).React = React;
  AgentsHome = (await import('../../src/components/agentics/AgentsHome')).default;
  AgentPage = (await import('../../src/components/agentics/AgentPage')).default;
  RegistryPanel = (await import('../../src/components/agentics/RegistryPanel')).default;
  WalletsPanel = (await import('../../src/components/agentics/WalletsPanel')).default;
  const ledger = await import('../../src/components/agentics/LedgerPanel');
  LedgerPanel = ledger.default;
  usdLine = ledger.usdLine;
  LedgerItem = ledger.LedgerItem;
  AgentKeyCard = (await import('../../src/components/agentics/AgentKeyCard')).default;
  RemoveAgent = (await import('../../src/components/agentics/RemoveAgent')).default;
  PlanMeter = (await import('../../src/components/agentics/PlanMeter')).default;
  ui = await import('../../src/components/agentics/ui');
});

const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const render = (el: React.ReactElement) => renderToStaticMarkup(el);
const textOf = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');
const classes = (html: string) => [...html.matchAll(/\sclass="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/).filter(Boolean));
const hrefs = (html: string) => [...html.matchAll(/\shref="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
/** Every attribute name on every tag, read the way a browser reads them (a quoted value is one token). */
const attributeNames = (html: string): string[] => {
  const names: string[] = [];
  for (const tag of html.matchAll(/<([a-zA-Z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/g)) {
    for (const a of tag[2].matchAll(/\s+([^\s"'>/=]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?/g)) names.push(a[1].toLowerCase());
  }
  return names;
};
const HOSTILE = '"><script>alert(1)</script><img src=x onerror=alert(2)> & \'quoted\'';

const FREE: PlanSummary = { plan: 'free', label: 'Free', limits: { bots: 3, addresses: 15, wallets: 5 }, use: { bots: 2, addresses: 9, wallets: 1 } };
const UNLIMITED: PlanSummary = { plan: 'unlimited', label: 'Unlimited', limits: { bots: null, addresses: null, wallets: null }, use: { bots: 4, addresses: 17, wallets: 6 } };
const readout = (over: Partial<TrustReadout> = {}): TrustReadout => ({
  v: 1, checkedAt: '2026-10-17T09:30:00.000Z', result: 'pass', hits: [], limits: [], sanctions: 'clear', screening: 'clear', verify: 'unknown', provenBy: null, tested: null, communityReports: null, ...over,
});
const dest = (n: number, over: Partial<Destination> = {}): Destination => ({
  id: `d${n}`, tinId: 'tin-1', chain: 'ethereum', address: addr(n), label: `Label ${n}`, trustStatus: 'trusted', trustCheckedAt: '2026-10-17 09:30:00', trust: readout(), createdAt: '2026-10-01 00:00:00', ...over,
});
const wallet = (n: number, over: Partial<AgentWallet> = {}): AgentWallet => ({ id: `w${n}`, tinId: 'tin-1', chain: 'ethereum', address: addr(900 + n), createdAt: '2026-10-01 00:00:00', ...over });
const HASH = `0x${'ab'.repeat(32)}`;
const row = (over: Partial<LedgerRow> = {}): LedgerRow => ({
  id: 'e1', at: '2026-10-17T09:30:00.123Z', kind: 'checked', address: addr(1), chain: 'ethereum', answer: 'flagged', registry: 'flagged', basis: 'registry_flagged', linkReason: null, counterparty: null, unmatched: false, doubt: null, contract: null, limitReached: false, keyState: 'active', tx: null, screening: null, ...over,
});
const transfer = (over: Partial<LedgerRow> = {}): LedgerRow =>
  row({ id: 'e2', kind: 'transaction', answer: 'unknown', registry: 'trusted', counterparty: 'trusted', basis: null, keyState: null, linkReason: 'no_preceding_check', tx: { hash: HASH, direction: 'in', amount: '1.5', asset: 'ETH', usd: 4500.5, pricePending: false }, ...over });
const totals = (over: Record<string, unknown> = {}) => ({
  transactions: 2,
  bought: { count: 1, pricedCount: 1, unpricedCount: 0, usd: 4500.5 },
  sold: { count: 1, pricedCount: 0, unpricedCount: 1, usd: 0 },
  ...over,
});
const agentData = (over: Partial<AgentPageData> = {}): AgentPageData => ({
  plan: FREE,
  tin: { id: 'tin-1', label: 'Treasury agent', createdAt: '2026-10-01 00:00:00' },
  since: '2026-10-01',
  today: '2026-10-18',
  key: { id: 'k1', domain: 'ops.example.test', status: 'active' },
  availableKeys: [{ id: 'k2', domain: 'pay.example.test', status: 'active' }],
  wallets: [wallet(1)],
  destinations: [dest(1), dest(2, { trustStatus: 'flagged', trust: readout({ result: 'fail', hits: ['sanctioned'], sanctions: 'hit' }) }), dest(3, { trustStatus: 'pending', trust: null, trustCheckedAt: null })],
  ledger: { rows: [row(), transfer()], next: null },
  totals: totals() as never,
  signing: { available: true },
  logLimit: { perDay: 5000, flaggedExtra: 500, reached: false, reachedAt: null },
  ...over,
});
const card = (n: number, over: Partial<AgentCard> = {}): AgentCard => ({
  id: `tin-${n}`, label: `Agent ${n}`, key: { id: 'k1', domain: 'ops.example.test', status: 'active' }, wallets: 2,
  destinations: { trusted: 3, flagged: 1, pending: 0 }, lastCheckAt: '2026-10-17T09:30:00.123Z', lastTransferAt: '2026-10-16T22:05:00.000Z', ...over,
});
const home = (over: Partial<HomePageData> = {}): HomePageData => ({ plan: FREE, agents: [card(1), card(2, { key: null, destinations: { trusted: 0, flagged: 0, pending: 0 }, lastCheckAt: null, lastTransferAt: null, wallets: 0 })], availableKeys: [{ id: 'k2', domain: 'pay.example.test', status: 'active' }], ...over });

describe('the home page', () => {
  it('shows a card for each agent with its key, its counts in words, its wallets and its last check and transfer, linking to its page', () => {
    const html = render(React.createElement(AgentsHome, { data: home() }));
    const t = textOf(html);
    expect(t).toContain('Agents');
    expect(t).toContain('Agent 1');
    expect(t).toContain('Key linked: ops.example.test');
    expect(t).toContain('3 trusted');
    expect(t).toContain('1 flagged');
    expect(t).toContain('0 pending');
    expect(t).toContain('2 wallets');
    expect(t).toContain('Last check 2026-10-17 09:30:00 UTC');
    expect(t).toContain('Last transfer 2026-10-16 22:05:00 UTC');
    expect(html).toContain('href="/dashboard/agentics/tins/tin-1"');
    expect(html).toContain('href="/dashboard/agentics/tins/tin-2"');
    // The second agent has nothing yet, and says so rather than showing zeros as if they were news.
    expect(t).toContain('No key linked yet');
    expect(t).toContain('No registered addresses yet');
    expect(t).toContain('No checks yet');
    expect(t).toContain('No transfers yet');
    expect(t).toContain('0 wallets');
  });

  it('says what a revoked or inactive key means for an agent', () => {
    const revoked = render(React.createElement(AgentsHome, { data: home({ agents: [card(1, { key: { id: 'k', domain: 'old.example.test', status: 'revoked' } })] }) }));
    expect(textOf(revoked)).toContain('Key revoked: old.example.test. Link another key to record new checks.');
    const pending = render(React.createElement(AgentsHome, { data: home({ agents: [card(1, { key: { id: 'k', domain: 'new.example.test', status: 'pending' } })] }) }));
    expect(textOf(pending)).toContain('Key not active: new.example.test');
  });

  it('walks a new account through the first five steps when it has no agent, and shows no list', () => {
    const html = render(React.createElement(AgentsHome, { data: home({ agents: [] }) }));
    const t = textOf(html);
    expect(t).toContain('Start with your first agent');
    for (const step of copy.home.steps) expect(t).toContain(step);
    expect(copy.home.steps).toHaveLength(5);
    expect(html).toContain('<ol class="ag-steps">');
    expect(html).not.toContain('class="ag-agents"');
    expect(html).toContain('href="/agentics/docs"');
  });

  it('says what the Vault records and what it cannot see, up top', () => {
    const t = textOf(render(React.createElement(AgentsHome, { data: home() })));
    expect(t).toContain('every direct transfer its own wallets make or receive, marking whether the other side was on its list');
    expect(t).toContain('with no check before it, is marked as unmatched');
  });

  it('has a form to add an agent: a name (required, 80 characters), an optional key from the keys it could take, and a way to mint one', () => {
    const html = render(React.createElement(AgentsHome, { data: home() }));
    expect(html).toMatch(/<input[^>]*type="text"[^>]*maxLength="80"[^>]*required=""|<input[^>]*maxLength="80"[^>]*required=""[^>]*type="text"/);
    expect(textOf(html)).toContain('Agent key (optional)');
    expect(html).toMatch(/<option value=""( selected="")?>No key yet<\/option>/);
    expect(html).toContain('<option value="k2">pay.example.test</option>');
    expect((html.match(/<option /g) ?? []).length).toBe(2);
    expect(html).toContain('href="/verify/agent-keys"');
    expect(textOf(html)).toContain('Create agent');
  });

  it('with no key to offer, the select offers only "No key yet"', () => {
    const html = render(React.createElement(AgentsHome, { data: home({ availableKeys: [] }) }));
    expect((html.match(/<option /g) ?? []).length).toBe(1);
  });

  it('at the agent limit the form is off and says why, calmly; an account with no limit is never held back', () => {
    const full = render(React.createElement(AgentsHome, { data: home({ plan: { ...FREE, use: { bots: 3, addresses: 9, wallets: 1 } } }) }));
    expect(textOf(full)).toContain('You are at the most agents the free plan covers. Remove one to add another, or upgrade: a paid plan has no limit on agents. Upgrade your plan');
    expect(full).toContain('href="/agentics/billing"');
    // Read-only and aria-disabled, never `disabled`: a field that goes disabled while it holds focus drops that focus to the page.
    expect(full).toMatch(/<input[^>]*\sreadonly=""[^>]*aria-disabled="true"|<input[^>]*aria-disabled="true"[^>]*\sreadonly=""/i);
    expect(full).toMatch(/<select[^>]*aria-disabled="true"/);
    expect(full).not.toMatch(/<(input|select)[^>]*\sdisabled=""/);
    expect(full).toMatch(/<button[^>]*aria-disabled="true"[^>]*type="submit"|<button[^>]*type="submit"[^>]*aria-disabled="true"/);
    const roomy = render(React.createElement(AgentsHome, { data: home({ plan: { ...FREE, use: { bots: 2, addresses: 9, wallets: 1 } } }) }));
    expect(textOf(roomy)).not.toContain('You are at the most agents');
    const unlimited = render(React.createElement(AgentsHome, { data: home({ plan: UNLIMITED }) }));
    expect(textOf(unlimited)).not.toContain('You are at the most agents');
    expect(unlimited).not.toMatch(/<input[^>]*\sreadonly=""/i);
    expect(unlimited).not.toMatch(/<(input|select)[^>]*aria-disabled/);
  });

  it('shows an agent\'s name and a key\'s domain as text, whatever they hold', () => {
    const html = render(React.createElement(AgentsHome, { data: home({ agents: [card(1, { label: HOSTILE, key: { id: 'k', domain: HOSTILE, status: 'active' } })], availableKeys: [{ id: 'k2', domain: HOSTILE, status: 'active' }] }) }));
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expect(attributeNames(html).filter((a) => /^on/.test(a))).toEqual([]);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(textOf(html)).toContain(HOSTILE);
  });

  it('every class is Agentics\', every link goes to a page that exists, and every control has a label', () => {
    for (const data of [home(), home({ agents: [] })]) {
      const html = render(React.createElement(AgentsHome, { data }));
      for (const c of classes(html)) expect(c, c).toMatch(/^ag-/);
      for (const h of hrefs(html)) expect(h, h).toMatch(/^(\/dashboard\/agentics\/tins\/[\w-]+|\/verify\/agent-keys|\/agentics\/docs)$/);
      expect(unlabelled(html)).toEqual([]);
    }
  });
});

/** The form controls in some markup that no label names: not inside a label, no aria-label, no <label for>. */
function unlabelled(html: string): string[] {
  const out: string[] = [];
  const stripped = html.replace(/<label\b[^>]*>[\s\S]*?<\/label>/g, '');
  const forIds = new Set([...html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map((m) => m[1]));
  for (const m of stripped.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const attrs = m[2];
    if (/type="hidden"/.test(attrs)) continue;
    const id = /\sid="([^"]+)"/.exec(` ${attrs}`)?.[1];
    if (/aria-label=/.test(attrs) || (id && forIds.has(id))) continue;
    out.push(m[0]);
  }
  return out;
}

describe('one agent', () => {
  let html = '';
  let t = '';
  beforeAll(() => {
    html = render(React.createElement(AgentPage, { data: agentData() }));
    t = textOf(html);
  });

  it('puts the two honest sentences near the top, in the words the brief fixed', () => {
    expect(t).toContain('Records the checks this agent asks with its key and every direct transfer of its own wallets, in and out, with the hash and the other side\'s address. Each transfer says whether the other side was on your list when it was recorded. A payment to an address that was never registered, with no check before it, is marked as unmatched.');
    expect(t).toContain('Pass means the checks we ran came back without a flag. It is not a statement that an address is safe or legitimate.');
    expect(html.indexOf('marked as unmatched')).toBeLessThan(html.indexOf('Registered addresses'));
  });

  it('shows its name, when it was created, a way back, and the sections in order: key, registry, wallets, ledger, export, remove', () => {
    expect(t).toContain('Treasury agent');
    expect(t).toContain('Created 2026-10-01 (UTC)');
    expect(html).toContain('href="/dashboard/agentics"');
    const order = ['Agent key', 'Registered addresses', 'Agent wallets', 'Ledger', 'Export', 'Remove this agent'].map((h) => html.indexOf(`>${h}<`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('says nothing about the daily limit on recorded checks until it is reached, and says what happens then', () => {
    expect(t).not.toContain('recorded checks');
    const reached = textOf(render(React.createElement(AgentPage, { data: agentData({ logLimit: { perDay: 5000, flaggedExtra: 500, reached: true, reachedAt: '2026-10-18T00:17:33.000Z' } }) })));
    expect(reached).toContain("This agent reached today's limit of 5,000 recorded checks at 00:17 UTC. Checks after that are still answered, but they are not recorded, except checks that come back flagged (up to 500 more). The ledger marks the check that found the limit used up. The count starts over at midnight UTC.");
    // A day that filled without a marked check (checks that raced) says so without a time.
    const noTime = textOf(render(React.createElement(AgentPage, { data: agentData({ logLimit: { perDay: 5000, flaggedExtra: 500, reached: true, reachedAt: null } }) })));
    expect(noTime).toContain("This agent reached today's limit of 5,000 recorded checks. Checks after that are still answered, but they are not recorded, except checks that come back flagged (up to 500 more).");
    const none = textOf(render(React.createElement(AgentPage, { data: agentData({ logLimit: null }) })));
    expect(none).not.toContain('recorded checks');
  });

  it('marks, in the ledger itself, the check that found the limit used up, and no other row', () => {
    const marked = textOf(render(React.createElement(LedgerItem, { row: row({ limitReached: true, answer: 'proven', registry: 'trusted', basis: 'domain_proof' }) })));
    expect(marked).toContain('The daily limit of recorded checks was reached with this check. Checks after it that day were answered and not recorded, except flagged ones.');
    expect(textOf(render(React.createElement(LedgerItem, { row: row() })))).not.toContain('daily limit');
    expect(textOf(render(React.createElement(LedgerItem, { row: transfer({ limitReached: false }) })))).not.toContain('daily limit');
  });

  it('says the limits of what it sees where the ledger is read, and the plan\'s places in the registry', () => {
    expect(t).toContain('9 of 15 addresses used on this account');
    expect(t).toContain('1 of 5 wallets used on this account');
  });

  it('gives every control a label, every class to Agentics or the shared label key, and every link a real destination', () => {
    expect(unlabelled(html)).toEqual([]);
    for (const c of classes(html)) expect(c, c).toMatch(/^(ag|vl)-/);
    for (const h of hrefs(html)) {
      expect(h, h).toMatch(/^(\/dashboard\/agentics|\/dashboard\/agentics\/wallets|\/verify\/agent-keys|\/verify-record|https:\/\/(etherscan\.io|polygonscan\.com|snowtrace\.io)\/tx\/0x[0-9a-f]{64})$/);
    }
  });

  it('puts every announcement for a screen reader in a live region: errors assertive, progress and success polite', () => {
    expect(html).toContain('role="alert" aria-live="assertive"');
    expect(html).toContain('role="status" aria-live="polite"');
  });
});

describe('the registry', () => {
  const panel = (destinations: Destination[], plan: PlanSummary = FREE) => render(React.createElement(RegistryPanel, { tinId: 'tin-1', destinations, plan }));

  it('gives each registered address a QR button, named for that address, so the other side of the flow can be paid from a phone', () => {
    const html = panel([dest(1), dest(2, { trustStatus: 'flagged', trust: readout({ result: 'fail', hits: ['phishing'] }) })]);
    expect((html.match(/<button[^>]*aria-haspopup="dialog"[^>]*>/g) ?? []).length).toBe(2);
    expect(html).toContain(`aria-label="Show a QR code for address ${shortenAddress(addr(1))}"`);
    expect(html).toContain('title="Show a QR code to pay this address"');
    expect(html).not.toMatch(/role="dialog"/);
    expect(unlabelled(html)).toEqual([]);
  });

  it('a registered address\'s QR dialog shows its standing and label, the whole address and the chain; it encodes the address and nothing else', async () => {
    const { QrPanel, qrTextOf, qrFileNameOf } = await import('../../src/components/agentics/WalletQr');
    const d = dest(5, { chain: 'polygon', label: 'Supplier invoices' });
    const subject = { kind: 'destination' as const, destination: d };
    const html = render(React.createElement(QrPanel, { subject, chainName: 'Polygon', titleId: 't', onClose: () => {} }));
    const t = textOf(html);
    expect(t).toContain('Registered address QR code');
    expect(t).toContain('Pass');
    expect(t).toContain('Your label: Supplier invoices');
    expect(t).toContain(addr(5));
    expect(t).toContain('Send only on Polygon.');
    expect(t).not.toContain('flagged on your list');
    expect(qrTextOf(subject)).toBe(addr(5));
    expect(qrFileNameOf(subject)).toBe('almstins-registered-address-polygon-qr.png');
    expect(qrFileNameOf(subject)).not.toMatch(/Supplier|c0ffee/i);
  });

  it('a flagged address keeps its QR code, but its dialog says first that a person should review it; a pending one says nothing is claimed yet', async () => {
    const { QrPanel } = await import('../../src/components/agentics/WalletQr');
    const flagged = render(React.createElement(QrPanel, { subject: { kind: 'destination', destination: dest(6, { trustStatus: 'flagged', trust: readout({ result: 'fail', hits: ['sanctioned'] }) }) }, chainName: 'Ethereum', titleId: 't', onClose: () => {} }));
    expect(textOf(flagged)).toContain('Fail');
    expect(textOf(flagged)).toContain('This address is flagged on your list. A person should review it before anything is sent to it.');
    expect(flagged).toContain('ag-notice ag-notice--warn');
    expect(flagged.indexOf('flagged on your list')).toBeLessThan(flagged.indexOf(addr(6)));
    const pending = render(React.createElement(QrPanel, { subject: { kind: 'destination', destination: dest(7, { trustStatus: 'pending', trust: null }) }, chainName: 'Ethereum', titleId: 't', onClose: () => {} }));
    expect(textOf(pending)).toContain('Its checks have not finished, so nothing is claimed about it yet.');
    const unlabelledDest = render(React.createElement(QrPanel, { subject: { kind: 'destination', destination: dest(8, { label: null }) }, chainName: 'Ethereum', titleId: 't', onClose: () => {} }));
    expect(textOf(unlabelledDest)).not.toContain('Your label');
  });

  it('shows Pass, Fail, Limited or Not checked as a word on every address, and a mark that is not a color', () => {
    const html = panel([
      dest(1),
      dest(2, { trustStatus: 'flagged', trust: readout({ result: 'fail', hits: ['phishing'] }) }),
      dest(3, { trustStatus: 'pending', trust: readout({ result: 'limited', sanctions: 'unavailable', limits: ['sanctions'] }) }),
      dest(4, { trustStatus: 'pending', trust: null, trustCheckedAt: null }),
    ]);
    const pills = [...html.matchAll(/<span class="ag-pill[^"]*">(?:<span aria-hidden="true">([^<]*)<\/span>)?([^<]*)<\/span>/g)].map((m) => [m[1]?.trim(), m[2]]);
    expect(pills).toEqual([['✓', 'Pass'], ['✕', 'Fail'], ['◐', 'Limited'], ['–', 'Not checked']]);
    expect(html).toContain('ag-pill ag-pill--gain');
    expect(html).toContain('ag-pill ag-pill--bad');
    expect(html).toContain('ag-pill ag-pill--warn');
  });

  it('decides the pill from where the address stands: flagged is Fail, trusted is Pass, pending is Limited once a check could not run and Not checked before any ran', () => {
    expect(pillOf(dest(1))).toBe('pass');
    expect(pillOf(dest(1, { trustStatus: 'flagged' }))).toBe('fail');
    expect(pillOf(dest(1, { trustStatus: 'flagged', trust: null }))).toBe('fail');
    expect(pillOf(dest(1, { trustStatus: 'pending', trust: readout({ result: 'limited' }) }))).toBe('limited');
    expect(pillOf(dest(1, { trustStatus: 'pending', trust: null }))).toBe('unchecked');
    // Whatever the readout says, a status that is not trusted is never a Pass.
    expect(pillOf(dest(1, { trustStatus: 'pending', trust: readout({ result: 'pass' }) }))).toBe('limited');
  });

  it('offers Trust on a pending address, Check again on a trusted one, and on a flagged one no way to trust it, only the plain instruction', () => {
    const trusted = panel([dest(1)]);
    expect(textOf(trusted)).toContain('Check again');
    expect(textOf(trusted)).not.toMatch(/\bTrust\b(?! ?ed)/);
    const pending = panel([dest(3, { trustStatus: 'pending', trust: null })]);
    expect(pending).toMatch(/>Trust<\/button>/);
    const flagged = panel([dest(2, { trustStatus: 'flagged', trust: readout({ result: 'fail', hits: ['sanctioned'] }) })]);
    expect(flagged).not.toMatch(/>Trust<\/button>/);
    expect(flagged).not.toContain('Check again');
    expect(textOf(flagged)).toContain('A flagged address stays flagged. To check it again, remove it and add it back.');
  });

  it('says what each pill means', () => {
    const t = textOf(panel([dest(1)]));
    expect(t).toContain('Pass: every check we ran came back without a flag.');
    expect(t).toContain('Fail: a check we ran came back with a flag.');
    expect(t).toContain('Limited: a check could not run, so nothing is claimed either way.');
  });

  it('shows each address in full, with its chain and its label, and a button that copies it', () => {
    const html = panel([dest(1, { chain: 'polygon', label: 'Payroll' }), dest(2, { label: null })]);
    const t = textOf(html);
    expect(t).toContain(addr(1));
    expect(t).toContain(addr(2));
    expect(t).toContain('Polygon');
    expect(t).toContain('Payroll');
    expect(t).toContain('No label');
    expect(html).toContain(`aria-label="Copy address ${addr(1).slice(0, 8)}…${addr(1).slice(-6)}"`);
    expect((html.match(/>Copy<\/button>/g) ?? []).length).toBe(2);
  });

  it('keeps the checks behind each pill one click away: closed to begin with, the button says it controls them', () => {
    const html = panel([dest(1)]);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="ag-readout-d1"');
    expect(html).toContain('>Show checks<');
    expect(html).not.toContain('id="ag-readout-d1"');
  });

  it('shows the readout: each check that ran and what it said, what hit, the community reports and when', () => {
    const open = render(React.createElement(ui.Readout, {
      id: 'ag-readout-x',
      d: { trust: readout({ result: 'fail', hits: ['sanctioned', 'mixer'], sanctions: 'hit', screening: 'unavailable', verify: 'proven', provenBy: 'pay.example.test', communityReports: 3 }) },
    }));
    const t = textOf(open);
    expect(t).toContain('Sanctions lists Flagged');
    expect(t).toContain('Security screening Could not run');
    expect(t).toContain('Verify registry pay.example.test listed this address when it was last checked.');
    expect(t).toContain('On a sanctions list');
    expect(t).toContain('Mixer activity');
    expect(t).toContain('3 community scam reports on file. Shown for context; it is not part of the result.');
    expect(t).toContain('Checked 2026-10-17 09:30:00 UTC');
    expect(open).toContain('id="ag-readout-x"');
  });

  it('shows a readout for an address whose checks never ran as exactly that', () => {
    expect(textOf(render(React.createElement(ui.Readout, { id: 'x', d: { trust: null } })))).toContain('The checks have not run for this address yet.');
  });

  it('words every way a check can come back, and a hit it has no words for as a plain hit', () => {
    const said = (over: Parameters<typeof readout>[0]) => textOf(render(React.createElement(ui.Readout, { id: 'x', d: { trust: readout(over) } })));
    const { names, meanings } = verifyLabelsCopy.en;
    const provenBy = 'a.example.test';
    expect(said({ verify: 'proven', provenBy, tested: true })).toContain(`Verify registry ${names.verified}: ${meanings.verified} Listed on ${provenBy}.`);
    expect(said({ verify: 'proven', provenBy, tested: false })).toContain(`Verify registry ${names.listed}: ${meanings.listed} Listed on ${provenBy}.`);
    expect(said({ verify: 'claimed', provenBy: null })).toContain(`Verify registry ${names.claimed}: ${meanings.claimed}`);
    expect(said({ verify: 'disputed', provenBy: null })).toContain(`Verify registry ${names.disputed}: ${meanings.disputed}`);
    expect(said({ verify: 'unknown', provenBy: null })).toContain(`Verify registry ${names.none}: ${meanings.none}`);
    expect(said({ verify: 'unavailable', provenBy: null })).toContain('Verify registry Could not run');
    // A readout stored before the two were told apart says only what that check established.
    expect(said({ verify: 'proven', provenBy })).toContain(`Verify registry ${provenBy} listed this address when it was last checked.`);
    const odd = textOf(render(React.createElement(ui.Readout, { id: 'x', d: { trust: readout({ hits: ['something new' as never] }) } })));
    expect(odd).toContain('Flagged');
    expect(odd).not.toContain('something new');
  });

  it('has a paste box with a label, its help tied to it, a chain to use for lines that name none, and a button', () => {
    const html = panel([]);
    expect(html).toContain('<label class="ag-field" for="ag-paste-text">Paste addresses</label>');
    expect(html).toMatch(/<textarea[^>]*id="ag-paste-text"[^>]*aria-describedby="ag-paste-help"|<textarea[^>]*aria-describedby="ag-paste-help"[^>]*id="ag-paste-text"/);
    expect(html).toContain('id="ag-paste-help"');
    for (const chain of ['Ethereum', 'Polygon', 'Avalanche']) expect(html).toContain(`>${chain}</option>`);
    expect(textOf(html)).toContain('Add and check');
    expect(textOf(html)).toContain('A pasted CSV works.');
  });

  it('says plainly when nothing is registered yet', () => {
    expect(textOf(panel([]))).toContain('No addresses registered yet. Paste the addresses this agent may pay.');
    expect(panel([])).not.toContain('class="ag-dests"');
  });

  it('offers to check the pending addresses only when there are some', () => {
    expect(textOf(panel([dest(1)]))).not.toContain('Check pending addresses');
    expect(textOf(panel([dest(1), dest(3, { trustStatus: 'pending', trust: null })]))).toContain('Check pending addresses');
  });

  it('counts the account\'s places used on a plan with a limit, and just the addresses on one without', () => {
    expect(textOf(panel([dest(1)], FREE))).toContain('9 of 15 addresses used on this account');
    expect(textOf(panel([dest(1), dest(2)], UNLIMITED))).toContain('2 addresses');
    expect(textOf(panel([dest(1)], UNLIMITED))).toContain('1 address');
  });

  it('at the limit the paste box and its button are off and the plan says why, calmly, with no price', () => {
    const full = panel([dest(1)], { ...FREE, use: { bots: 2, addresses: 15, wallets: 1 } });
    expect(textOf(full)).toContain('You are at the most addresses the free plan covers. Remove one to add another, or upgrade: a paid plan has no limit on addresses. Upgrade your plan');
    expect(full).toContain('href="/agentics/billing"');
    expect(textOf(full)).not.toMatch(/\$\d/);
    expect(full).toMatch(/<textarea[^>]*\sreadonly=""[^>]*aria-disabled="true"|<textarea[^>]*aria-disabled="true"[^>]*\sreadonly=""/i);
    expect(full).toMatch(/<select[^>]*aria-disabled="true"/);
    expect(full).not.toMatch(/<(textarea|select)[^>]*\sdisabled=""/);
    expect(full).toMatch(/<button[^>]*aria-disabled="true"[^>]*type="submit"|<button[^>]*type="submit"[^>]*aria-disabled="true"/);
    const roomy = panel([dest(1)], { ...FREE, use: { bots: 2, addresses: 14, wallets: 1 } });
    expect(textOf(roomy)).not.toContain('You are at the most addresses');
    expect(roomy).not.toMatch(/<textarea[^>]*\sreadonly=""/i);
    expect(roomy).not.toMatch(/<(textarea|select)[^>]*aria-disabled/);
  });

  it('shows an address and a label as text, whatever they hold', () => {
    const html = panel([dest(1, { label: HOSTILE, address: HOSTILE })]);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expect(attributeNames(html).filter((a) => /^on/.test(a))).toEqual([]);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(textOf(html)).toContain(HOSTILE);
  });

  it('removes only after asking: the button is a plain Remove, and the question is not in the page until it is pressed', () => {
    const html = panel([dest(1)]);
    expect(html).toContain('>Remove</button>');
    expect(html).not.toContain('Yes, remove it');
  });
});

describe('the wallets', () => {
  const panel = (wallets: AgentWallet[], plan: PlanSummary = FREE) => render(React.createElement(WalletsPanel, { tinId: 'tin-1', wallets, plan }));

  it('says what reading a wallet records: every direct transfer, marked with whether the other side was on the list, not only transfers with registered addresses', () => {
    const t = textOf(panel([wallet(1)]));
    expect(t).toContain('The wallets this agent sends from and receives to. Almstins only reads them, and records every direct transfer they make or receive, marking whether the other side was on your list.');
    expect(t).not.toMatch(/to find transfers between them and your registered addresses/);
  });

  it('gives each wallet a QR button, named for the wallet, that opens a dialog and is not one by itself', () => {
    const html = panel([wallet(1), wallet(2, { chain: 'avalanche' })]);
    const buttons = html.match(/<button[^>]*aria-haspopup="dialog"[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(2);
    expect(html).toContain(`aria-label="Show a QR code for wallet ${shortenAddress(addr(901))}"`);
    expect(html).toContain(`aria-label="Show a QR code for wallet ${shortenAddress(addr(902))}"`);
    expect(html).toContain('title="Show a QR code for this wallet"');
    expect(html).not.toMatch(/role="dialog"/); // closed until pressed
    expect(unlabelled(html)).toEqual([]);
  });

  it('the QR dialog shows the whole address, the chain to send on, a copy button and a way to close, and encodes the address and nothing else', async () => {
    const { WalletQrPanel, walletQrText, walletQrFileName } = await import('../../src/components/agentics/WalletQr');
    const w = wallet(2, { chain: 'avalanche' });
    const html = render(React.createElement(WalletQrPanel, { wallet: w, chainName: 'Avalanche', titleId: 'qr-title', onClose: () => {} }));
    const t = textOf(html);
    expect(html).toContain('id="qr-title"');
    expect(t).toContain('Wallet QR code');
    expect(t).toContain(addr(902)); // whole, never shortened: someone may send money to it
    expect(t).toContain('Send only on Avalanche. The code contains the address and nothing else, so the wallet app that scans it cannot tell the chain from it.');
    expect(t).toContain('Close');
    expect(html).toMatch(/Copy/);
    expect(walletQrText(w)).toBe(addr(902));
    expect(walletQrFileName(w)).toBe('almstins-agent-wallet-avalanche-qr.png');
    expect(walletQrFileName(w)).not.toContain(addr(902).slice(2));
    expect(t).not.toMatch(/\bsafe\b/i);
  });

  it('the code it draws reads back as exactly the wallet\'s address', async () => {
    const { toQrDataUrl } = await import('../../src/lib/qrMake');
    const { decodeQrFromImageData } = await import('../../src/lib/qrScan');
    // @ts-expect-error pngjs (a dependency of qrcode) ships no type declarations
    const { PNG } = await import('pngjs');
    const { WALLET_QR_SIZE, WALLET_QR_MARGIN, walletQrText } = await import('../../src/components/agentics/WalletQr');
    const w = wallet(3);
    const url = await toQrDataUrl(walletQrText(w), { width: WALLET_QR_SIZE, margin: WALLET_QR_MARGIN });
    const png = PNG.sync.read(Buffer.from(url.replace(/^data:image\/png;base64,/, ''), 'base64'));
    expect(decodeQrFromImageData({ data: new Uint8ClampedArray(png.data), width: png.width, height: png.height })).toBe(addr(903));
  });

  it('lists each wallet in full with its chain and a copy button, and counts the account\'s wallets against the plan\'s limit', () => {
    const html = panel([wallet(1), wallet(2, { chain: 'avalanche' })], { ...FREE, use: { ...FREE.use, wallets: 3 } });
    const t = textOf(html);
    expect(t).toContain(addr(901));
    expect(t).toContain(addr(902));
    expect(t).toContain('Avalanche');
    expect(t).toContain('3 of 5 wallets used on this account');
    expect((html.match(/>Remove<\/button>/g) ?? []).length).toBe(2);
    expect(unlabelled(html)).toEqual([]);
  });

  it('says plainly when there are none, and counts without a limit when the plan has none', () => {
    expect(textOf(panel([]))).toContain('No wallets yet. Add the address this agent sends from.');
    expect(textOf(panel([wallet(1)], UNLIMITED))).toContain('1 wallet');
    expect(textOf(panel([wallet(1)], UNLIMITED))).not.toContain(' of ');
  });

  it('at the limit the form is off and the plan says why', () => {
    const five = [1, 2, 3, 4, 5].map((n) => wallet(n));
    const full = panel(five, { ...FREE, use: { ...FREE.use, wallets: 5 } });
    expect(textOf(full)).toContain('5 of 5 wallets used on this account');
    expect(textOf(full)).toContain('Your agents are at the most wallets your plan covers. Remove one to add another, or see Plan on your Account page for more.');
    expect(full).toMatch(/<input[^>]*\sreadonly=""[^>]*aria-disabled="true"|<input[^>]*aria-disabled="true"[^>]*\sreadonly=""/i);
    expect(full).toMatch(/<select[^>]*aria-disabled="true"/);
    expect(full).not.toMatch(/<(input|select)[^>]*\sdisabled=""/);
    const unlimited = panel(five, UNLIMITED);
    expect(textOf(unlimited)).not.toContain('This agent is at the most wallets');
    expect(unlimited).not.toMatch(/<input[^>]*\sreadonly=""/i);
  });

  it('shows a wallet address as text, whatever it holds', () => {
    const html = panel([wallet(1, { address: HOSTILE })]);
    expect(html).not.toMatch(/<script/i);
    expect(attributeNames(html).filter((a) => /^on/.test(a))).toEqual([]);
    expect(textOf(html)).toContain(HOSTILE);
  });
});

describe('the ledger', () => {
  const item = (r: LedgerRow) => render(React.createElement('ol', null, React.createElement(LedgerItem, { row: r })));

  it('shows a check: when (UTC), what was asked about, the answer and the registry\'s word, and why', () => {
    const html = item(row());
    const t = textOf(html);
    expect(t).toContain('2026-10-17 09:30:00 UTC');
    expect(html).toContain('dateTime="2026-10-17T09:30:00.123Z"');
    expect(t).toContain('Checked');
    expect(t).toContain(addr(1));
    expect(t).toContain('Answer: Flagged');
    expect(t).toContain('Registry: Flagged');
    expect(t).toContain('Flagged. The address is flagged in your registry. A person should review it.');
  });

  it('words every answer and every registry word, and a check with no answer as that', () => {
    for (const [answer, title] of [['proven', 'Proven'], ['consistent-with-history', 'Established'], ['flagged', 'Flagged'], ['unknown', 'Unknown']] as const) {
      expect(textOf(item(row({ answer }))), answer).toContain(`Answer: ${title}`);
    }
    for (const [registry, word] of [['trusted', 'Trusted'], ['flagged', 'Flagged'], ['pending', 'Pending'], ['none', 'Not registered']] as const) {
      expect(textOf(item(row({ registry }))), registry).toContain(`Registry: ${word}`);
    }
    expect(textOf(item(row({ answer: null, registry: null })))).toContain('No answer recorded');
  });

  it('says when a check was asked with a key that was revoked since, or one the account no longer has', () => {
    expect(textOf(item(row({ keyState: 'revoked' })))).toContain('Asked with a key that has since been revoked.');
    expect(textOf(item(row({ keyState: 'unknown' })))).toContain('Asked with a key that is no longer on this account.');
    expect(textOf(item(row({ keyState: 'active' })))).not.toContain('Asked with a key');
  });

  it('shows a transfer in as bought and one out as sold, with the amount, the USD at the time and a link to the explorer that is safe to follow', () => {
    const inbound = item(transfer());
    expect(textOf(inbound)).toContain('Received');
    expect(textOf(inbound)).toContain('1.5 ETH');
    expect(textOf(inbound)).toContain('$4,500.50 at the time');
    expect(inbound).toContain(`href="https://etherscan.io/tx/${HASH}"`);
    expect(inbound).toContain('target="_blank"');
    expect(inbound).toContain('rel="noopener noreferrer"');
    const outbound = item(transfer({ tx: { hash: HASH, direction: 'out', amount: '300', asset: 'USDC', usd: 300, pricePending: false } }));
    expect(textOf(outbound)).toContain('Sent');
    expect(textOf(outbound)).toContain('300 USDC');
  });

  it('says what the registry said about the other side of a transfer, in words and in color, and shows the hash beside the explorer link (slice 8)', () => {
    const trusted = item(transfer());
    expect(textOf(trusted)).toContain('Other side: trusted');
    expect(trusted).toContain('ag-pill ag-pill--gain');
    expect(textOf(trusted)).toContain('Transaction 0xababab…ababab');
    expect(textOf(trusted)).toContain('View on the explorer');
    expect(textOf(trusted)).not.toContain('Registry:'); // a transfer's row says "Other side", a check's says "Registry"
    for (const [status, word, cls] of [['pending', 'Other side: pending', 'ag-pill--muted'], ['flagged', 'Other side: flagged', 'ag-pill--bad'], ['unregistered', 'Other side: not on the list', 'ag-pill--warn']] as const) {
      const html = item(transfer({ registry: status === 'unregistered' ? 'none' : status, counterparty: status }));
      expect(textOf(html), status).toContain(word);
      expect(html, status).toContain(cls);
    }
    expect(textOf(item(transfer({ counterparty: null })))).not.toContain('Other side');
  });

  it('marks the unmatched line in words and with a class, and says when a payment went through a contract', () => {
    const unmatched = item(transfer({ registry: 'none', counterparty: 'unregistered', unmatched: true, tx: { hash: HASH, direction: 'out', amount: '9', asset: 'ETH', usd: 18000, pricePending: false } }));
    expect(textOf(unmatched)).toContain('Unmatched: this payment went to an address not on the list, and no check was asked about it in the hour before.');
    expect(unmatched).toContain('ag-event ag-event--unmatched');
    expect(item(transfer())).not.toContain('ag-event--unmatched');
    expect(textOf(item(transfer()))).not.toContain('Unmatched');
    expect(textOf(item(transfer({ contract: true })))).toContain('Paid through a contract: the other side is the contract, not whoever is behind it.');
    expect(textOf(item(transfer({ contract: false })))).not.toContain('Paid through a contract');
    expect(textOf(item(transfer({ contract: null })))).not.toContain('Paid through a contract');
  });

  it('never shows an unpriced transfer as zero', () => {
    const t = textOf(item(transfer({ tx: { hash: HASH, direction: 'in', amount: '10', asset: 'ODD', usd: null, pricePending: false } })));
    expect(t).toContain('No USD value on record');
    expect(t).not.toContain('$0.00');
  });

  it('says where a transfer\'s status came from, or why it has none', () => {
    expect(textOf(item(transfer({ linkReason: null, answer: 'proven' })))).toContain('Status taken from the check that came before it.');
    expect(textOf(item(transfer()))).toContain('No check came before this transfer, so it carries the status unknown.');
    expect(textOf(item(transfer({ linkReason: 'ambiguous_checks' })))).toContain('Checks about this address disagreed at that moment, so the transfer took none of their answers.');
  });

  it('links to the explorer of the chain the transfer is on, and to nothing for a chain or a hash it does not trust', () => {
    expect(explorerTxHref('ethereum', HASH)).toBe(`https://etherscan.io/tx/${HASH}`);
    expect(explorerTxHref('polygon', HASH)).toBe(`https://polygonscan.com/tx/${HASH}`);
    expect(explorerTxHref('avalanche', HASH)).toBe(`https://snowtrace.io/tx/${HASH}`);
    expect(explorerTxHref('ethereum', HASH.toUpperCase().replace('0X', '0x'))).toBe(`https://etherscan.io/tx/${HASH}`);
    for (const [chain, hash] of [
      ['solana', HASH], [null, HASH], [undefined, HASH], ['constructor', HASH], ['__proto__', HASH], ['ethereum', '0x123'], ['ethereum', `${HASH}/../..`], ['ethereum', `${HASH}?x=1`], ['ethereum', '" onmouseover="alert(1)'],
      ['ethereum', `javascript:alert(1)`], ['ethereum', ''], ['ethereum', `0x${'g'.repeat(64)}`],
    ] as const) {
      expect(explorerTxHref(chain as never, hash), `${chain} ${hash}`).toBeNull();
    }
    const odd = item(transfer({ tx: { hash: '" onmouseover="alert(1)', direction: 'in', amount: '1', asset: 'ETH', usd: 1, pricePending: false } }));
    expect(odd).not.toContain('href=');
    expect(attributeNames(odd).filter((a) => /^on/.test(a))).toEqual([]);
    expect(item(transfer({ chain: null }))).not.toContain('href=');
  });

  it('shows what came from the chain, an asset\'s symbol and an amount, as text, whatever it holds', () => {
    const html = item(transfer({ tx: { hash: HASH, direction: 'in', amount: HOSTILE, asset: HOSTILE, usd: null, pricePending: false } }));
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expect(attributeNames(html).filter((a) => /^on/.test(a))).toEqual([]);
    expect(textOf(html)).toContain(HOSTILE);
  });

  it('offers the switch that narrows the list to transfers whose other side was not on the list, off by default', () => {
    const html = render(React.createElement(LedgerPanel, { tinId: 'tin-1', ledger: { rows: [transfer()], next: null }, totals: totals() as never }));
    expect(html).toMatch(/<label class="ag-check"><input type="checkbox"\/><span>Not on the list only<\/span><\/label>/);
    expect(textOf(html)).not.toContain('Showing only the transfers');
    const src = read('src/components/agentics/LedgerPanel.tsx');
    // The narrowing is the server's: the page asks the ledger endpoint with the filter and pages inside it, never filters a page it already has.
    expect(src).toContain("&filter=unregistered");
    expect(src).toContain('pageUrl(unregisteredOnly, next)');
  });

  it('lists the rows newest first as given, says so when there are none, and offers more only when there is more', () => {
    const rows = [row({ id: 'a', at: '2026-10-17T10:00:00.000Z' }), row({ id: 'b', at: '2026-10-17T09:00:00.000Z' })];
    const html = render(React.createElement(LedgerPanel, { tinId: 'tin-1', ledger: { rows, next: null }, totals: totals() as never }));
    expect(html.indexOf('10:00:00')).toBeLessThan(html.indexOf('09:00:00'));
    expect(textOf(html)).toContain('That is every row.');
    expect(textOf(html)).not.toContain('Load more');
    const more = render(React.createElement(LedgerPanel, { tinId: 'tin-1', ledger: { rows, next: '2026-10-17T09:00:00.000Z|00000000-0000-4000-8000-000000000001' }, totals: totals() as never }));
    expect(textOf(more)).toContain('Load more');
    expect(textOf(more)).not.toContain('That is every row.');
    const empty = render(React.createElement(LedgerPanel, { tinId: 'tin-1', ledger: { rows: [], next: null }, totals: totals({ transactions: 0, bought: { count: 0, pricedCount: 0, unpricedCount: 0, usd: 0 }, sold: { count: 0, pricedCount: 0, unpricedCount: 0, usd: 0 } }) as never }));
    expect(textOf(empty)).toContain('Nothing recorded yet.');
    expect(empty).not.toContain('class="ag-events"');
  });

  it('shows the totals strip: bought and sold, raw, with a transfer without a price counted on its own and no word for any difference', () => {
    const html = render(React.createElement(LedgerPanel, { tinId: 'tin-1', ledger: { rows: [], next: null }, totals: totals() as never }));
    const t = textOf(html);
    expect(t).toContain('Received $4,500.50 1 transfer');
    expect(t).toContain('Sent $0.00 1 transfer, 1 without a USD value (not in the total)');
    expect(t).toContain('The two sides are not compared.');
    expect(t).not.toMatch(/\bnet\b|\bloss\b|\bprofit\b|\bgain\b/i);
  });

  it('has a button to read the chain now, with a place for an honest progress and result line', () => {
    const html = render(React.createElement(LedgerPanel, { tinId: 'tin-1', ledger: { rows: [], next: null }, totals: totals() as never }));
    expect(textOf(html)).toContain('Read the chain now');
    expect(html).toContain('class="ag-readresult"');
    expect(html).toContain('role="status" aria-live="polite" class="ag-readresult"');
  });
});

describe('the agent key and removing an agent', () => {
  it('says which key is linked, and offers the other keys it could take', () => {
    const html = render(React.createElement(AgentKeyCard, { tinId: 'tin-1', linked: { id: 'k1', domain: 'ops.example.test', status: 'active' }, available: [{ id: 'k2', domain: 'pay.example.test', status: 'active' }] }));
    const t = textOf(html);
    expect(t).toContain('Linked to the key proven by ops.example.test.');
    expect(t).toContain('Unlink key');
    expect(html).toContain('<option value="k2">pay.example.test</option>');
    expect(html).toContain('href="/verify/agent-keys"');
    expect(unlabelled(html)).toEqual([]);
  });

  it('says there is no key, offers no unlink, and says so when there is no key left to link', () => {
    const html = render(React.createElement(AgentKeyCard, { tinId: 'tin-1', linked: null, available: [] }));
    expect(textOf(html)).toContain('No key is linked.');
    expect(textOf(html)).toContain('No other active key is free to link.');
    expect(textOf(html)).not.toContain('Unlink key');
  });

  it('says what a revoked key means', () => {
    const html = render(React.createElement(AgentKeyCard, { tinId: 'tin-1', linked: { id: 'k1', domain: 'ops.example.test', status: 'revoked' }, available: [] }));
    expect(textOf(html)).toContain('The key proven by ops.example.test was revoked. Checks asked with it are not recorded. Link another key to record new ones.');
  });

  it('asks before it removes an agent: the button is a plain Remove agent, and what it does is said first', () => {
    const html = render(React.createElement(RemoveAgent, { tinId: 'tin-1' }));
    expect(textOf(html)).toContain('Removing an agent takes it, its wallets and its registered addresses out of use and frees their places.');
    expect(html).toContain('>Remove agent<');
    expect(html).not.toContain('Yes, remove it');
  });
});

describe('the meter', () => {
  it('says what is used and what the plan covers, as a status', () => {
    const html = render(React.createElement(PlanMeter, { plan: FREE }));
    expect(textOf(html)).toContain('Free plan: 2 of 3 agents, 9 of 15 addresses');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Plan and use"');
    expect(textOf(render(React.createElement(PlanMeter, { plan: UNLIMITED })))).toContain('No limits on this account: 4 agents, 17 addresses');
  });
});

describe('the words on the screens', () => {
  const strings = (v: unknown, out: string[] = []): string[] => {
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'function') {
      const r = (v as (...a: unknown[]) => unknown)('sample', 'two', 'three', 'four');
      if (typeof r === 'string') out.push(r);
    } else if (v && typeof v === 'object') for (const x of Object.values(v)) strings(x, out);
    return out;
  };
  const screens = [copy.plan, copy.home, copy.agent, copy.registry, copy.readout, copy.wallets, copy.walletsPage, copy.historyPage, copy.sources, copy.ledger, copy.refresh, copy.export];

  it('keep to the product\'s verbs and say nothing that stops a payment', () => {
    const all = screens.flatMap((s) => strings(s));
    expect(all.length).toBeGreaterThan(120);
    for (const s of all) {
      expect(brightLineViolations(s), s).toEqual([]);
      expect(s, s).not.toMatch(/\b(blocked|stopped|halted|rejected|refused|holds?|holding)\b/i);
    }
  });

  it('never name a price, a gain, a loss, a profit or a net figure, and never call an address safe outside a denial', () => {
    // The one exception to "no billing, no upgrade" (owner decision, Dec 14, 2026): the free plan's agent and address
    // limits send the account to Billing & Plan, since a paid plan has no limit on either. Still no price.
    const upgradeWords = new Set([copy.plan.full.bots, copy.plan.full.addresses, copy.plan.upgrade]);
    const isUpgradeWord = (s: string) => upgradeWords.has(s) || /^Your free plan covers .+ (agents|addresses)\. A paid plan has no limit on \1: upgrade on Billing & Plan, in the Account menu\.$/.test(s);
    for (const s of screens.flatMap((x) => strings(x))) {
      expect(s, s).not.toMatch(/cost[ -]basis|capital gain|realized|unrealized|\bP\/L\b|\bprofit|\bloss\b|\bnet\b|\b8949\b|\$\d|\bprices?\b|\bpricing\b/i);
      if (!isUpgradeWord(s)) expect(s, s).not.toMatch(/\bbilling\b|\bupgrade/i);
      if (/\bsafe\b/i.test(s)) expect(s, s).toMatch(/\b(never|not|no)\b/i);
    }
  });

  it('write American English and no exclamation marks', () => {
    for (const s of screens.flatMap((x) => strings(x))) expect(s, s).not.toContain('!');
  });

  it('never say Almstins verifies a payment, only addresses: the Vault is not in the payment path', () => {
    for (const s of screens.flatMap((x) => strings(x))) expect(s, s).not.toMatch(/\b(approve|authorize|release|hold|freeze|reverse)s?\b.*\b(payment|transfer|funds)\b/i);
  });
});

describe('a transfer\'s USD value, as a row and the Live card say it', () => {
  it('is the value at the time, never $0.00 for a tiny one, and says when it is still to come', () => {
    expect(usdLine({ usd: 3000, pricePending: false })).toBe(copy.ledger.usd('$3,000.00'));
    expect(usdLine({ usd: 0.0002, pricePending: false })).toBe(copy.ledger.usdUnderCent);
    expect(usdLine({ usd: 0.01, pricePending: false })).toBe(copy.ledger.usd('$0.01'));
    expect(usdLine({ usd: 0, pricePending: false })).toBe(copy.ledger.usd('$0.00'));
    expect(usdLine({ usd: null, pricePending: true })).toBe(copy.ledger.pricePending);
    expect(usdLine({ usd: null, pricePending: false })).toBe(copy.ledger.noUsd);
  });

  it('the Live card uses the same words as the row', () => {
    const src = read('src/components/agentics/FeedPage.tsx');
    expect(src).toContain('usdLine(tx)');
    expect(src).not.toContain('copy.ledger.noUsd');
  });
});

describe('the files', () => {
  const files = [
    'AgentsHome.tsx', 'AgentPage.tsx', 'RegistryPanel.tsx', 'WalletsPanel.tsx', 'WalletQr.tsx', 'LedgerPanel.tsx', 'AgentKeyCard.tsx', 'RemoveAgent.tsx', 'PlanMeter.tsx', 'PlanBilling.tsx', 'ExportCard.tsx', 'ChangeAddress.tsx', 'ListChangeItem.tsx', 'ui.tsx',
  ].map((f) => `src/components/agentics/${f}`);

  it('build no HTML from data, run no code from a string, and never make an element out of a div or a span that is clicked', () => {
    for (const f of files) {
      const src = read(f);
      expect(src, f).not.toMatch(/innerHTML|outerHTML|dangerouslySetInnerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function\(/);
      expect(src, f).not.toMatch(/<(div|span|p|li)\b[^>]*\bonClick=/);
    }
  });

  it('are client code: they import no database, no secret and no module that does', () => {
    for (const f of [...files, 'src/components/agentics/client.ts', 'src/components/agentics/paste.ts', 'src/components/agentics/refresh.ts', 'src/components/agentics/errors.ts', 'src/components/agentics/paths.ts', 'src/components/agentics/exportDownload.ts', 'src/lib/agentVault/ledgerView.ts']) {
      const src = read(f);
      const imports = [...src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => ({ type: !!m[1], spec: m[2] }));
      for (const { spec } of imports.filter((i) => !i.type)) {
        expect(spec, `${f} imports ${spec}`).not.toMatch(/^@\/lib\/(db|agentKeys|auth|tenants|owner|subscriptions)|agentVault\/(store|vault|events|entitlements|vaultPages|reports|reportStore|watcher|checkLog)['"]?$|node:|^pg$/);
      }
      expect(src, f).not.toMatch(/process\.env|import\.meta\.env/);
    }
  });

  it('send nothing to any address but the Vault\'s own API', () => {
    for (const f of [...files, 'src/components/agentics/client.ts', 'src/components/agentics/paste.ts']) {
      for (const m of read(f).matchAll(/'(\/api\/[^'`]*)'|`(\/api\/[^`]*)`/g)) {
        // The Plan card alone calls the shared billing routes for Agentics (src/lib/billing/).
        expect(m[1] ?? m[2], f).toMatch(f.endsWith('/PlanBilling.tsx') ? /^\/api\/billing\/agentics\// : /^\/api\/agentics\//);
      }
      expect(read(f), f).not.toMatch(/https?:\/\/(?!etherscan\.io|polygonscan\.com|snowtrace\.io|almstins\.com)/);
    }
  });
});

describe('keyboard and screen readers', () => {
  const registry = () => render(React.createElement(RegistryPanel, { tinId: 'tin-1', destinations: [dest(1), dest(2, { trustStatus: 'pending', trust: null })], plan: FREE }));
  const wallets = () => render(React.createElement(WalletsPanel, { tinId: 'tin-1', wallets: [wallet(1)], plan: FREE }));

  it('has a live region for the result of a paste before there is any text in it, so the result is announced when it arrives', () => {
    const html = registry();
    expect(html).toMatch(/<p class="ag-sr" role="status" aria-live="polite" aria-atomic="true"><\/p>/);
    // The region is for the ear: nothing in it is shown, and the visible summary is a separate card.
    expect(html).not.toContain('What happened to your paste');
  });

  it('says "Copied" or "Copy failed" in a live region next to the button, whose own name stays the same', () => {
    const html = render(React.createElement(ui.VaultCopyButton, { value: addr(1) }));
    expect(html).toMatch(/aria-label="Copy address 0x[0-9a-f]{6}…[0-9a-f]{6}"/);
    expect(html).toMatch(/<span class="ag-sr" role="status" aria-live="polite"><\/span>/);
    expect(textOf(html).trim()).toBe('Copy');
  });

  it('lets focus land on the heading of the card when the row it was on is removed', () => {
    expect(registry()).toMatch(/<h2 class="ag-card__title" id="ag-registry-h" tabindex="-1">/);
    expect(wallets()).toMatch(/<h2 class="ag-card__title" id="ag-wallets-h" tabindex="-1">/);
  });

  it('shows Remove as a plain button until it is pressed, and asks in place only then', () => {
    for (const html of [registry(), wallets(), render(React.createElement(RemoveAgent, { tinId: 'tin-1' }))]) {
      expect(html).toMatch(/<button[^>]*>Remove( agent)?<\/button>/);
      expect(html).not.toContain('ag-confirm');
    }
  });

  it('keeps focus where it belongs when it asks: on "Keep it" (the answer that does nothing), and back on "Remove" when kept', () => {
    const src = read('src/components/agentics/ui.tsx');
    const confirm = src.slice(src.indexOf('export function ConfirmRemove'));
    expect(confirm).toMatch(/focusNext\.current = 'keep';\s*setAsking\(true\)/);
    expect(confirm).toMatch(/focusNext\.current = 'remove';\s*setAsking\(false\)/);
    expect(confirm).toMatch(/keepRef\.current\?\.focus\(\)/);
    expect(confirm).toMatch(/removeRef\.current\?\.focus\(\)/);
    // The two answers are never `disabled` while it works (a disabled button drops the focus it holds); they say so with aria-disabled.
    expect(confirm).toMatch(/aria-disabled=\{working \|\| undefined\}/);
    expect(confirm).not.toMatch(/\bdisabled=\{working\}/);
    // All three places that remove something use it, and none keeps a confirm group of its own.
    for (const f of ['RegistryPanel.tsx', 'WalletsPanel.tsx', 'RemoveAgent.tsx']) {
      const s = read(`src/components/agentics/${f}`);
      expect(s, f).toMatch(/<ConfirmRemove/);
      expect(s, f).not.toMatch(/className="ag-confirm"/);
    }
  });

  it('gives each row its own busy flag and its own message, so one row finishing never clears another\'s', () => {
    const src = read('src/components/agentics/RegistryPanel.tsx');
    expect(src).toMatch(/const \[rowBusy, setRowBusy\] = useState<ReadonlySet<string>>/);
    expect(src).toMatch(/const \[rowMessages, setRowMessages\] = useState<Readonly<Record<string, RowMessage>>>/);
    expect(src).not.toMatch(/setRowBusy\(null\)|setRowBusy\(d\.id\)|setRowMessage\(/);
    const w = read('src/components/agentics/WalletsPanel.tsx');
    expect(w).toMatch(/const \[removing, setRemoving\] = useState<ReadonlySet<string>>/);
    expect(w).not.toMatch(/setRemoving\(null\)|setRemoving\(w\.id\)/);
  });

  /**
   * The opening tags of the given elements in a JSX source, each reduced to its attribute names: what is
   * inside a string or a `{...}` value is dropped, so the `>` of an arrow function inside an attribute
   * cannot end the tag early (a plain `[^>]*` pattern stops there and never sees the attributes after it),
   * and a word inside a value is not mistaken for an attribute.
   */
  function openingTags(src: string, names: readonly string[]): Array<{ name: string; attrs: string }> {
    const found: Array<{ name: string; attrs: string }> = [];
    const re = new RegExp(`<(${names.join('|')})(?=[\\s/>])`, 'g');
    for (let m = re.exec(src); m; m = re.exec(src)) {
      let depth = 0;
      let quote: string | null = null;
      let attrs = '';
      for (let i = m.index + m[0].length; i < src.length; i += 1) {
        const c = src[i];
        if (quote) {
          if (c === '\\' && depth > 0) i += 1; // an escape inside a JavaScript string
          else if (c === quote) quote = null;
          continue;
        }
        if (c === '"' || c === "'" || c === '`') quote = c;
        else if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        else if (depth === 0) {
          if (c === '>') break;
          attrs += c;
        }
      }
      found.push({ name: m[1], attrs });
    }
    return found;
  }
  const HAS_DISABLED = /\sdisabled(?=[=\s/]|$)/;
  const CONTROLS = ['button', 'input', 'select', 'textarea'] as const;

  it('reads a tag\'s attributes through an arrow function, which a plain pattern cannot', () => {
    const [bad] = openingTags('<button className="ag-btn" onClick={() => { go(); }} disabled={busy}>Go</button>', ['button']);
    expect(bad.attrs).toMatch(HAS_DISABLED);
    // The pattern the guard used to be, and why it was not enough: it ends at the `>` of the arrow.
    expect('<button className="ag-btn" onClick={() => { go(); }} disabled={busy}>').not.toMatch(/<button\b[^>]*?\sdisabled=/s);
    const [good] = openingTags('<button className="ag-btn disabled" aria-disabled={busy || undefined} onClick={() => { if (!busy) go(); }}>Go</button>', ['button']);
    expect(good.attrs).not.toMatch(HAS_DISABLED);
    const [multi, second] = openingTags('<input\n  type="text"\n  onChange={(e) => set(e.target.value)}\n  disabled={full}\n/>\n<select value={a} onChange={(e) => set(`${e.target.value}`)} disabled>', ['input', 'select']);
    expect(multi.attrs).toMatch(HAS_DISABLED);
    expect(second.attrs).toMatch(HAS_DISABLED); // a bare `disabled`
    expect(openingTags('<ConfirmRemove disabled={x} /><button type="button">', ['button'])).toHaveLength(1); // a component is not an element
  });

  it('never makes a button, field or list `disabled`: it would drop the focus the person holds, so one that cannot be used is aria-disabled (read-only for a text field) and its handler ignores the press', () => {
    const dir = path.join(ROOT, 'src/components/agentics');
    const files = readdirSync(dir).filter((f) => f.endsWith('.tsx'));
    expect(files.length).toBeGreaterThan(10);
    let looked = 0;
    for (const f of files) {
      for (const tag of openingTags(read(`src/components/agentics/${f}`), CONTROLS)) {
        looked += 1;
        expect(tag.attrs, `${f} <${tag.name}>`).not.toMatch(HAS_DISABLED);
      }
    }
    expect(looked, 'a guard that reads no controls proves nothing').toBeGreaterThan(25);
    // Each field that can be unavailable says so with aria-disabled; a text field is also read-only, so it cannot be typed in.
    for (const [f, name, readOnly] of [
      ['WalletsPanel.tsx', 'select', false],
      ['WalletsPanel.tsx', 'input', true],
      ['RegistryPanel.tsx', 'select', false],
      ['RegistryPanel.tsx', 'textarea', true],
      ['RegistryPanel.tsx', 'input', true],
      ['ChangeAddress.tsx', 'select', false],
      ['AgentKeyCard.tsx', 'select', false],
      ['AgentsHome.tsx', 'select', false],
      ['AgentsHome.tsx', 'input', true],
    ] as const) {
      const tags = openingTags(read(`src/components/agentics/${f}`), [name]);
      expect(tags.length, `${f} <${name}>`).toBeGreaterThan(0);
      for (const tag of tags) {
        expect(tag.attrs, `${f} <${name}>`).toMatch(/\saria-disabled=/);
        if (readOnly) expect(tag.attrs, `${f} <${name}>`).toMatch(/\sreadOnly=/);
      }
    }
    // Every submit button that can be unavailable has its form refuse the press as well (aria-disabled does not stop a submit).
    for (const [f, guard] of [
      ['RegistryPanel.tsx', /if \(busy !== null \|\| full \|\| !text\.trim\(\)\) return;/],
      ['ChangeAddress.tsx', /if \(working\) return;/],
      ['WalletsPanel.tsx', /if \(busy \|\| full \|\| !address\.trim\(\)\) return;/],
      ['AgentsHome.tsx', /if \(busy \|\| full \|\| !name\.trim\(\)\) return;/],
      ['AgentKeyCard.tsx', /if \(busy\) return;/],
      ['DeliverySettings.tsx', /if \(busy\) return;/],
      ['ReportsPage.tsx', /if \(busy \|\| !day\) return;/],
    ] as const) expect(read(`src/components/agentics/${f}`), f).toMatch(guard);
  });

  it('takes focus to the card\'s heading after a removal only when focus was on the removed row or nowhere', () => {
    const row = { contains: (n: unknown) => n === 'inside' };
    const body = 'body';
    expect(ui.shouldTakeFocus('inside', row, body)).toBe(true); // on the row that is about to go (its button held it)
    expect(ui.shouldTakeFocus(body, row, body)).toBe(true); // nowhere
    expect(ui.shouldTakeFocus(null, row, body)).toBe(true);
    expect(ui.shouldTakeFocus(undefined, row, body)).toBe(true);
    expect(ui.shouldTakeFocus('paste box', row, body)).toBe(false); // the person moved on: leave it
    expect(ui.shouldTakeFocus('inside', null, body)).toBe(false); // the row is already gone and focus is somewhere else
    expect(ui.shouldTakeFocus(body, null, body)).toBe(true);
    for (const f of ['RegistryPanel.tsx', 'WalletsPanel.tsx']) {
      const src = read(`src/components/agentics/${f}`);
      expect(src, f).toMatch(/const takeFocus = shouldTakeFocus\(document\.activeElement, document\.getElementById\(`ag-(dest|wallet)-\$\{\w\.id\}`\), document\.body\);/);
      // Without scrolling: focus on the page body (a click that did not focus the button) must not drag the page back to the card.
      expect(src, f).toMatch(/if \(takeFocus\) heading\.current\?\.focus\(\{ preventScroll: true \}\);/);
      expect(src, f).not.toMatch(/^\s*heading\.current\?\.focus\(/m); // never unconditionally
    }
    // Each row carries the id the check looks for.
    expect(registry()).toMatch(/<li class="ag-dest" id="ag-dest-d1">/);
    expect(wallets()).toMatch(/<li class="ag-dest" id="ag-wallet-w1">/);
  });

  it('puts the registry\'s own words on a wait: it is about checks', () => {
    const src = read('src/components/agentics/RegistryPanel.tsx');
    expect(src).toMatch(/const REGISTRY_ERRORS[^=]*= \{ rate_limited: copy\.registry\.rateLimited \}/);
    expect(copy.registry.rateLimited).toBe('That is a lot of checks in a short time. Wait a minute, then try again.');
    expect((src.match(/failureText\(r, REGISTRY_ERRORS\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
