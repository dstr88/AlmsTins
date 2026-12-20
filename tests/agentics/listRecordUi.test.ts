import { describe, it, expect, beforeAll } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { addr } from '../helpers/agentVault';
import { brightLineViolations } from '../helpers/brightLineWording';
import { copy } from '../../src/components/agentics/copy';
import { errorText } from '../../src/components/agentics/errors';
import { planPaste, runPaste } from '../../src/components/agentics/paste';
import { CONFIRMATIONS, MAX_REASON_LENGTH } from '../../src/lib/agentVault/listRules';
import { isListChange, parseLedgerLines, toListChangeRow, type ListChangeRow } from '../../src/lib/agentVault/ledgerView';
import type { Destination } from '../../src/lib/agentVault/store';

/**
 * The Change address form and the list changes in an agent's ledger, rendered the way the server
 * renders them. The unit config compiles JSX with the classic runtime, so React is a global here.
 * Every address, label, email and reason is invented.
 */
let ChangeAddress: typeof import('../../src/components/agentics/ChangeAddress').default;
let missingFrom: typeof import('../../src/components/agentics/ChangeAddress').missingFrom;
let LedgerPanel: typeof import('../../src/components/agentics/LedgerPanel').default;
let RegistryPanel: typeof import('../../src/components/agentics/RegistryPanel').default;
let ExportCard: typeof import('../../src/components/agentics/ExportCard').default;
beforeAll(async () => {
  (globalThis as { React?: typeof React }).React = React;
  ({ default: ChangeAddress, missingFrom } = await import('../../src/components/agentics/ChangeAddress'));
  LedgerPanel = (await import('../../src/components/agentics/LedgerPanel')).default;
  RegistryPanel = (await import('../../src/components/agentics/RegistryPanel')).default;
  ExportCard = (await import('../../src/components/agentics/ExportCard')).default;
});

const textOf = (html: string) =>
  html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');
const form = (over: Record<string, unknown> = {}) =>
  renderToStaticMarkup(React.createElement(ChangeAddress, { destination: { id: 'd1', address: addr(1) }, working: false, error: null, onSubmit: () => {}, onCancel: () => {}, ...over }));
const line = (over: Partial<ListChangeRow> = {}): ListChangeRow => ({
  id: 'l1', at: '2026-12-19T14:02:00.000Z', kind: 'list', change: 'changed', source: 'list', chain: 'ethereum', oldAddress: addr(1), newAddress: addr(2), label: 'Acme Supplies',
  by: 'pat@ops.example', confirmedBy: 'call', reason: 'Supplier moved to a new wallet', checks: { result: 'pass', hits: [], limits: [] }, recorded: true, ...over,
});
const TOTALS = { transactions: 0, bought: { transactions: 0, usd: 0, unpriced: 0 }, sold: { transactions: 0, usd: 0, unpriced: 0 }, fakes: 0, undecided: 0 } as any;
const ledger = (rows: ListChangeRow[]) => textOf(renderToStaticMarkup(React.createElement(LedgerPanel, { tinId: 'tin-1', ledger: { rows, next: null }, totals: TOTALS })));

describe('the Change address form', () => {
  it('asks for the new address, how it was confirmed and a reason, each with its label and its help tied to it', () => {
    const html = form();
    for (const name of ['address', 'confirmedBy', 'reason']) {
      expect(html).toMatch(new RegExp(`<label[^>]*for="ag-change-d1-${name}"`));
      expect(html).toMatch(new RegExp(`<(input|select)[^>]*id="ag-change-d1-${name}"`));
      expect(html.match(new RegExp(`<(?:input|select)[^>]*id="ag-change-d1-${name}"[^>]*>`))?.[0]).toMatch(/aria-required="true"/);
    }
    for (const [, ids] of html.matchAll(/aria-describedby="([^"]+)"/g)) for (const id of ids.split(' ')) expect(html).toContain(`id="${id}"`);
    expect(html).toMatch(new RegExp(`maxlength="${MAX_REASON_LENGTH}"`, 'i'));
    const text = textOf(html);
    expect(text).toContain(addr(1));
    expect(text).toContain('Leave out private details');
    expect(text).toContain(String(MAX_REASON_LENGTH));
    expect(text).toContain('If a check flags it, the change still goes through');
  });

  it('offers every way of confirming in words, none chosen for the person, "Not confirmed" among them', () => {
    const options = [...form().matchAll(/<option value="([^"]*)"([^>]*)>([^<]+)</g)].map((m) => [m[1], m[3]]);
    expect(options.map((o) => o[0])).toEqual(['', ...CONFIRMATIONS]);
    expect(options.find((o) => o[0] === 'not_confirmed')?.[1]).toBe('Not confirmed');
    expect(new Set(options.map((o) => o[1])).size).toBe(CONFIRMATIONS.length + 1);
  });

  it('says what is missing, field by field, and takes "Not confirmed" for an answer', () => {
    expect(Object.keys(missingFrom({ address: ' ', confirmedBy: '', reason: '...' }))).toEqual(['address', 'confirmedBy', 'reason']);
    expect(missingFrom({ address: addr(2), confirmedBy: 'not_confirmed', reason: 'They asked' })).toEqual({});
  });

  it('while it works, says so and keeps its fields focusable; a refusal is an alert', () => {
    const busy = form({ working: true });
    expect(busy).not.toMatch(/\sdisabled/);
    expect(busy).toMatch(/readonly/i);
    expect(textOf(busy)).toContain(copy.registry.change.working);
    const refused = form({ error: copy.errors.already_registered });
    expect(refused).toMatch(/role="alert"[^>]*>(?:<[^>]+>)*[^<]*This agent already has that address/);
  });

  it('is behind a button on every address, flagged or not, closed to begin with', () => {
    const d = (n: number, trustStatus: Destination['trustStatus']): Destination => ({ id: `d${n}`, tinId: 'tin-1', chain: 'ethereum', address: addr(n), label: null, trustStatus, trustCheckedAt: null, trust: null, createdAt: '2026-10-01 00:00:00' });
    const plan = { plan: 'free', label: 'Free', limits: { bots: 3, addresses: 2, wallets: 5 }, use: { bots: 1, addresses: 2, wallets: 0 } } as any;
    const html = renderToStaticMarkup(React.createElement(RegistryPanel, { tinId: 'tin-1', destinations: [d(1, 'trusted'), d(2, 'flagged')], plan }));
    const buttons = [...html.matchAll(/<button[^>]*>Change address<\/button>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(2);
    // The plan is full, and the button still works: a change takes no new place.
    for (const b of buttons) { expect(b).toMatch(/aria-expanded="false"/); expect(b).not.toMatch(/aria-disabled/); }
    expect(html).not.toContain('ag-change__title');
    expect(textOf(html)).toContain('Nobody can edit or remove a line while the account exists');
  });

  it('has words for each way a change is refused', () => {
    for (const code of ['same_address', 'already_registered', 'confirmation_required', 'reason_required', 'reason_too_long']) {
      expect(errorText(code), code).not.toBe(copy.errors.generic);
    }
  });
});

describe('a reason for addresses added', () => {
  it('goes with the paste when there is one, and is left out when there is not', async () => {
    const sent: any[] = [];
    const call = async (_m: string, _u: string, body: unknown) => { sent.push(body); return { ok: true, status: 200, body: { ok: true, destinations: [], skipped: [], rejected: [], summary: {} } } as any; };
    await runPaste(planPaste(addr(1)), { tinId: 't', chain: 'ethereum', reason: 'New supplier', call } as any);
    await runPaste(planPaste(addr(1)), { tinId: 't', chain: 'ethereum', reason: '', call } as any);
    expect(sent[0]).toMatchObject({ reason: 'New supplier' });
    expect(sent[1]).not.toHaveProperty('reason');
  });
});

describe('the list changes in the ledger', () => {
  it('a change of address says both addresses, the sign-in, how it was confirmed, why and what the checks said', () => {
    const text = ledger([line()]);
    for (const part of [
      '2026-12-19 14:02:00 UTC', 'Address changed', `Old: ${addr(1)}`, `New: ${addr(2)}`, 'Ethereum', 'Label: Acme Supplies', 'By: pat@ops.example',
      'Confirmed by: Call to a number already on file', 'Reason: Supplier moved to a new wallet', 'Checks on the new address: passed.',
    ]) expect(text).toContain(part);
  });

  it('says plainly when the new address was not confirmed, was flagged, or could not be checked', () => {
    expect(ledger([line({ confirmedBy: 'not_confirmed' })])).toContain('The new address was not confirmed.');
    expect(ledger([line({ checks: { result: 'fail', hits: ['sanctioned'], limits: [] } })])).toContain(`Checks on the new address: flagged (${copy.readout.hits.sanctioned}).`);
    expect(ledger([line({ checks: { result: 'limited', hits: [], limits: [] } })])).toContain('not all of them could run');
  });

  it('says what an add, a removal, an agent\'s removal and a flag are', () => {
    expect(ledger([line({ change: 'added', oldAddress: null, confirmedBy: null, checks: null })])).toContain('Address added');
    const removed = ledger([line({ change: 'removed', newAddress: null, source: 'agent_removed', confirmedBy: null, reason: null, checks: null })]);
    expect(removed).toContain('Address removed');
    expect(removed).toContain('Removed along with its agent.');
    expect(removed).not.toContain('Reason:');
    const flag = { change: 'flagged', oldAddress: null, confirmedBy: null, reason: null, checks: { result: 'fail', hits: ['sanctioned'], limits: [] } } as const;
    expect(ledger([line(flag as any)])).toContain('Check started by: pat@ops.example');
    const asked = ledger([line({ ...(flag as any), source: 'agent_check', by: null })]);
    expect(asked).toContain('Found when the agent asked about this address.');
    expect(asked).not.toContain('By:');
  });

  it('a line from before the record says so, and gives no who, how or why', () => {
    const text = ledger([line({ change: 'added', oldAddress: null, by: null, confirmedBy: null, reason: null, checks: null, recorded: false })]);
    expect(text).toContain('Before this record began. Who did it and why were not recorded.');
    expect(text).not.toMatch(/By:|Confirmed by|Reason:/);
  });

  it('shows a label, a reason and an email as text, whatever they hold', () => {
    const hostile = '"><script>alert(1)</script><img src=x onerror=alert(2)>';
    const html = renderToStaticMarkup(React.createElement(LedgerPanel, { tinId: 'tin-1', ledger: { rows: [line({ label: hostile, reason: hostile, by: hostile })], next: null }, totals: TOTALS }));
    expect(html).not.toMatch(/<script|<img/);
  });

  it('reads an answer by what it knows: a line with an unknown word or no address is dropped, the rest stay in order', () => {
    expect(toListChangeRow({ ...line(), change: 'edited' })).toBeNull();
    expect(toListChangeRow({ ...line(), oldAddress: null, newAddress: null })).toBeNull();
    expect(toListChangeRow({ ...line(), confirmedBy: 'a hunch', checks: { result: 'pass', hits: ['made_up'] } })).toMatchObject({ confirmedBy: null, checks: { result: 'pass', hits: [] } });
    const lines = parseLedgerLines([line({ id: 'x' }), null, 'nope', { ...line(), change: 'edited' }, line({ id: 'y' })]);
    expect(lines.map((l) => l.id)).toEqual(['x', 'y']);
    expect(lines.every(isListChange)).toBe(true);
  });
});

describe('the words', () => {
  it('the download card says the changes are not in the file yet', () => {
    const html = renderToStaticMarkup(React.createElement(ExportCard, { tinId: 'tin-1', since: '2026-10-01', today: '2026-12-19', signing: { available: true } } as any));
    expect(textOf(html)).toContain('They are not in the signed file, the CSV or the reports yet.');
  });

  it('keep to the product\'s verbs, never call an address safe, and use no long dash', () => {
    const words = JSON.stringify([copy.registry.change, copy.registry.recordNote, copy.registry.addReasonHelp, copy.ledger.list, copy.export.listChanges, copy.registry.change.reasonHelp(200), copy.ledger.list.by('x')]);
    expect(brightLineViolations(words)).toEqual([]);
    expect(words).not.toMatch(/\bsafe\b|verified|—/i);
  });
});
