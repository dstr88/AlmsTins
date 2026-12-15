import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as copy from '../../src/lib/receivables/copy/transportDoc';
import {
	bookTransportDocAges, canAddTransportDoc, hasCheckableTransportDoc, transportDocAgeLine, transportDocFact, transportDocHistoryLine, transportDocLaterLine,
} from '../../src/lib/receivables/transportDocView';
import { markDeskBookTransportDocAges } from '../../src/lib/receivables/client/withdrawnRows';

/**
 * What the desk and the Client Portal show about a transport document that was "not known yet":
 * the age and history lines (transportDocView.ts), who sees the form, and the TransportDocLater
 * widget over a small fake DOM that mirrors TransportDocLater.astro.
 */

const flag = vi.hoisted(() => ({ log: [] as string[] }));
vi.mock('../../src/components/receivables/DuplicateFlag/duplicateFlag.client', () => ({
	mountDuplicateFlag: (_root: unknown, opts: { variant: string }) => ({
		update: (a: any, phase: string) => { flag.log.push(`${opts.variant}:${phase}:${a.duplicateCheck?.state}`); },
		clear: () => { flag.log.push('clear'); },
	}),
}));
import { TRANSPORT_DOC_ADD_URL, mountTransportDocLater, transportDocAddLine } from '../../src/components/receivables/TransportDocLater/transportDocLater.client';

const NOW = new Date('2026-12-31T15:00:00Z');
const NOT_KNOWN = { transportDoc: { answer: 'not_known' } };
const ADDED = { id: 'e1', type: 'cmr', date: '2026-12-20 09:00:00', signed: true, anchored: true, anchoredAt: null };
const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

describe('the age line', () => {
	it('counts whole UTC days since the record was made', () => {
		expect(transportDocAgeLine('2026-12-10 23:59:59', NOW)).toBe('Transport document not known yet, 21 days.');
		expect(transportDocAgeLine('2026-12-30 23:59:59', NOW)).toBe('Transport document not known yet, 1 day.');
		expect(transportDocAgeLine('2026-12-31 01:00:00', NOW)).toBe('Transport document not known yet, recorded today.');
		// A clock a little behind the server's never counts below today.
		expect(transportDocAgeLine('2027-01-01 00:10:00', NOW)).toBe('Transport document not known yet, recorded today.');
	});
	it('says nothing when the date cannot be read', () => {
		for (const bad of [null, undefined, '', 'soon', '2026-13-01', '2026-02-31 10:00:00', 5]) expect(transportDocAgeLine(bad, NOW), String(bad)).toBeNull();
	});
});

describe('the history line', () => {
	it('gives both days, with years only when one is not the current year', () => {
		expect(transportDocHistoryLine('2026-12-10 10:00:00', '2026-12-20 10:00:00', NOW)).toBe('Recorded Dec 10 with the transport document not known yet. Number added Dec 20.');
		expect(transportDocHistoryLine('2026-12-10 10:00:00', '2027-01-04 10:00:00', new Date('2027-01-05T00:00:00Z')))
			.toBe('Recorded Dec 10, 2026 with the transport document not known yet. Number added Jan 4, 2027.');
		expect(transportDocHistoryLine(null, '2026-12-20', NOW)).toBe(copy.TRANSPORT_DOC_HISTORY_UNDATED);
	});
	it('a record shows its age while open, its history once added, and neither for any other answer', () => {
		const rcv = { details: NOT_KNOWN, createdAt: '2026-12-10 10:00:00' };
		expect(transportDocLaterLine(rcv, NOW)).toContain('21 days');
		expect(transportDocLaterLine({ ...rcv, transportDocAdded: ADDED }, NOW)).toContain('Number added Dec 20');
		for (const details of [null, {}, { transportDoc: { answer: 'none' } }, { transportDoc: { answer: 'number', type: 'cmr' } }]) {
			expect(transportDocLaterLine({ ...rcv, details }, NOW)).toBeNull();
		}
	});
});

describe('the facts and the check', () => {
	it('an added number reads like one given at the start: the type, and the number only to its owner', () => {
		expect(transportDocFact(NOT_KNOWN).value).toBe(copy.TRANSPORT_DOC_RECORD_NOT_KNOWN);
		expect(transportDocFact(NOT_KNOWN, undefined, ADDED).value).toBe(`CMR road consignment note: ${copy.TRANSPORT_DOC_RECORD_NUMBER_HIDDEN}`);
		expect(transportDocFact(NOT_KNOWN, 'X1', ADDED).value).toBe('CMR road consignment note: X1');
		// "None" never turns into a number, whatever else the status says.
		expect(transportDocFact({ transportDoc: { answer: 'none' } }, 'X1', ADDED).value).toBe(copy.TRANSPORT_DOC_RECORD_NONE);
		expect(hasCheckableTransportDoc(NOT_KNOWN, ADDED)).toBe(true);
		expect(hasCheckableTransportDoc(NOT_KNOWN, null)).toBe(false);
		expect(hasCheckableTransportDoc({ transportDoc: { answer: 'none' } }, ADDED)).toBe(false);
	});
	it('only the owner of a live record still waiting for its number gets the form', () => {
		const mine = { yours: true, details: NOT_KNOWN, transportDocAdded: null };
		expect(canAddTransportDoc(mine)).toBe(true);
		expect(canAddTransportDoc({ ...mine, yours: undefined })).toBe(false);
		expect(canAddTransportDoc({ ...mine, transportDocAdded: ADDED })).toBe(false);
		expect(canAddTransportDoc({ ...mine, withdrawnAt: '2026-12-01' })).toBe(false);
		expect(canAddTransportDoc({ ...mine, details: { transportDoc: { answer: 'none' } } })).toBe(false);
		expect(canAddTransportDoc(null)).toBe(false);
	});
});

describe('the desk book', () => {
	it('lists unsettled rows that still wait', () => {
		const rows = [
			{ id: 'a', createdAt: '2026-12-10 10:00:00', transportDocPending: true },
			{ id: 'b', createdAt: '2026-12-10 10:00:00', transportDocPending: true, settled: true },
			{ id: 'c', createdAt: '2026-12-10 10:00:00', transportDocPending: false },
			{ id: 'd', transportDocPending: true },
		];
		expect([...bookTransportDocAges(rows, NOW)]).toEqual([['a', 'Transport document not known yet, 21 days.']]);
		expect(bookTransportDocAges(null).size).toBe(0);
	});
	it('puts the line in the State cell once, as text', () => {
		vi.stubGlobal('document', { createElement: () => ({ dataset: {}, className: '', textContent: '' }) });
		const cell = { kids: [] as any[], querySelector: () => cell.kids[0] ?? null, append: (n: any) => { cell.kids.push(n); } };
		const row = { querySelector: () => ({ dataset: { open: 'a' } }), lastElementChild: cell };
		const root = { querySelectorAll: () => [row] } as any;
		markDeskBookTransportDocAges(root, new Map([['a', '<b>21 days</b>']]));
		markDeskBookTransportDocAges(root, new Map([['a', '<b>21 days</b>']]));
		expect(cell.kids).toHaveLength(1);
		expect(cell.kids[0].textContent).toBe('<b>21 days</b>');
		vi.unstubAllGlobals();
	});
});

// ---- The widget ----

function part(over: Record<string, unknown> = {}) {
	const on: Record<string, Array<(e: any) => void>> = {};
	const classes = new Set<string>();
	return {
		textContent: '', value: '', hidden: true, disabled: false, selectedIndex: 0, focus: vi.fn(), classes,
		classList: { toggle: (c: string, yes: boolean) => { if (yes) classes.add(c); else classes.delete(c); } },
		addEventListener: (t: string, fn: (e: any) => void) => { (on[t] ??= []).push(fn); },
		fire: (t: string, e: any = {}) => { for (const fn of on[t] ?? []) fn(e); },
		...over,
	};
}
function widget(variant: 'desk' | 'client' = 'desk') {
	const p = { line: part(), own: part(), form: part(), type: part({ value: 'bill_of_lading' }), number: part(), go: part(), out: part(), flag: part() };
	const map: Record<string, unknown> = {
		'[data-tdl-line]': p.line, '[data-tdl-own]': p.own, '[data-tdl-form]': p.form, '[data-tdl-type]': p.type,
		'[data-tdl-number]': p.number, '[data-tdl-go]': p.go, '[data-tdl-out]': p.out, '[data-rcv-root="dup-transport-doc"]': p.flag,
	};
	const root = { querySelector: (s: string) => map[s] ?? null, scrollIntoView: vi.fn() };
	const refresh = vi.fn();
	const posts: any[] = [];
	let answer: (status: number, body: unknown) => void = () => {};
	const fetchImpl = vi.fn((url: string, init: any) => new Promise<any>((resolve) => {
		posts.push({ url, method: init.method, body: JSON.parse(init.body) });
		answer = (status, body) => resolve({ status, json: async () => body });
	}));
	const w = mountTransportDocLater(root as any, { variant, refresh }, fetchImpl as any);
	return { ...p, root, refresh, posts, fetchImpl, update: w.update, answer: async (s: number, b: unknown) => { answer(s, b); await new Promise((r) => setTimeout(r)); } };
}
const MINE = { id: A, yours: true, details: NOT_KNOWN, createdAt: '2026-12-10 10:00:00', transportDocAdded: null };

beforeEach(() => { flag.log = []; vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('TransportDocLater', () => {
	it('the owner sees the age and the form; anyone else the age alone; another answer nothing', () => {
		const w = widget();
		w.update(MINE);
		expect([w.line.hidden, w.line.textContent, w.form.hidden]).toEqual([false, 'Transport document not known yet, 21 days.', false]);
		expect(w.line.classes.has('tdl__line--open')).toBe(true);
		w.update({ ...MINE, yours: undefined });
		expect([w.line.hidden, w.form.hidden]).toEqual([false, true]);
		w.update({ ...MINE, details: { transportDoc: { answer: 'none' } } });
		expect([w.line.hidden, w.line.textContent, w.form.hidden]).toEqual([true, '', true]);
		w.update(null);
		expect([w.line.hidden, w.form.hidden]).toEqual([true, true]);
	});

	it('adds in a POST body, shows the duplicate answer, asks for a refresh, and keeps the outcome through it', async () => {
		const w = widget();
		w.update(MINE);
		w.number.value = ' MAEU 0123-456 ';
		w.go.fire('click');
		w.go.fire('click'); // a second click while it saves sends nothing
		expect(w.posts).toEqual([{ url: TRANSPORT_DOC_ADD_URL, method: 'POST', body: { receivableId: A, type: 'bill_of_lading', number: 'MAEU 0123-456' } }]);
		expect([w.go.disabled, w.go.textContent]).toEqual([true, copy.TRANSPORT_DOC_ADD_BUSY]);
		flag.log = [];
		await w.answer(200, { ok: true, duplicateCheck: { state: 'possible_duplicate' } });
		expect(flag.log).toEqual(['desk:created:possible_duplicate']);
		expect(w.refresh).toHaveBeenCalledExactlyOnceWith(A);
		expect([w.number.value, w.form.hidden, w.go.disabled, w.go.textContent]).toEqual(['', true, false, copy.TRANSPORT_DOC_ADD_BUTTON]);
		w.update({ ...MINE, transportDocAdded: ADDED });
		expect(w.out.textContent).toBe(copy.TRANSPORT_DOC_ADD_DONE);
		expect(flag.log).not.toContain('clear');
		expect(w.root.scrollIntoView).toHaveBeenCalledTimes(1);
		expect(w.line.textContent).toBe('Recorded Dec 10 with the transport document not known yet. Number added Dec 20.');
		expect(w.line.classes.has('tdl__line--open')).toBe(false);
		// Opening it again later starts clean.
		w.update({ ...MINE, transportDocAdded: ADDED });
		expect(w.out.textContent).toBe('');
		expect(flag.log).toContain('clear');
	});

	it('an empty number is asked for, not sent; a refusal shows the server\'s words and keeps what was typed', async () => {
		const w = widget();
		w.update(MINE);
		w.go.fire('click');
		expect(w.posts).toEqual([]);
		expect(w.out.textContent).toBe(copy.TRANSPORT_DOC_ADD_INVALID);
		w.number.value = 'X1';
		w.number.fire('keydown', { key: 'Enter', preventDefault: () => {} });
		await w.answer(503, { ok: false, error: 'transport_doc_unavailable', message: copy.TRANSPORT_DOC_ADD_UNAVAILABLE });
		expect([w.out.textContent, w.number.value, w.form.hidden]).toEqual([copy.TRANSPORT_DOC_ADD_UNAVAILABLE, 'X1', false]);
		expect(w.refresh).not.toHaveBeenCalled();
	});

	it('an answer for a record no longer open is not shown on the next one, and the box was emptied', async () => {
		const w = widget();
		w.update(MINE);
		w.number.value = 'X1';
		w.go.fire('click');
		w.update({ ...MINE, id: B });
		expect(w.number.value).toBe('');
		await w.answer(200, { ok: true, duplicateCheck: { state: 'no_match', hasDebtorReference: true } });
		expect(w.out.textContent).toBe('');
		expect(w.refresh).not.toHaveBeenCalled();
		expect(w.go.disabled).toBe(false);
	});

	it('the Client Portal shows the owner their own number; the desk leaves it to the facts', () => {
		const rcv = { ...MINE, transportDocAdded: ADDED, transportDocNumber: 'X1' };
		const c = widget('client');
		c.update(rcv);
		expect([c.own.hidden, c.own.textContent]).toEqual([false, 'Transport document: CMR road consignment note: X1']);
		c.update({ ...rcv, yours: undefined });
		expect(c.own.hidden).toBe(true);
		const d = widget('desk');
		d.update(rcv);
		expect(d.own.hidden).toBe(true);
	});

	it('says "no other record matches" only when the check ran and the flag has nothing to add', () => {
		const ok = (duplicateCheck: unknown) => transportDocAddLine(200, { ok: true, duplicateCheck });
		expect(ok({ state: 'no_match', hasDebtorReference: true })).toBe(copy.TRANSPORT_DOC_ADD_DONE_NO_MATCH);
		expect(ok({ state: 'no_match' })).toBe(copy.TRANSPORT_DOC_ADD_DONE_NO_MATCH);
		for (const c of [{ state: 'no_match', basis: null, hasDebtorReference: false }, { state: 'unavailable' }, { state: 'possible_duplicate' }, undefined]) expect(ok(c)).toBe(copy.TRANSPORT_DOC_ADD_DONE);
		expect(transportDocAddLine(401, null)).toBe(copy.TRANSPORT_DOC_ADD_SESSION);
		expect(transportDocAddLine(403, { error: 'demo_readonly' })).toBe(copy.TRANSPORT_DOC_ADD_DEMO);
		expect(transportDocAddLine(429, { error: 'rate_limited' })).toBe(copy.TRANSPORT_DOC_ADD_RATE_LIMITED);
		expect(transportDocAddLine(500, null)).toBe(copy.TRANSPORT_DOC_ADD_FAILED);
	});
});

describe('copy and markup', () => {
	it('every later-number line warns at most: no em dash, and never blocks, prevents or safe', () => {
		const lines = Object.entries(copy).filter(([k, v]) => /_(ADD|AGE|HISTORY)(_|$)/.test(k) && typeof v === 'string') as Array<[string, string]>;
		expect(lines.length).toBeGreaterThan(20);
		for (const [k, v] of lines) expect(v, k).not.toMatch(/—|–|\b(block|prevent|safe|stop)/i);
	});
	it('TransportDocLater.astro has each slot once; the form and lines start hidden', () => {
		const src = fs.readFileSync(fileURLToPath(new URL('../../src/components/receivables/TransportDocLater/TransportDocLater.astro', import.meta.url)), 'utf8');
		for (const slot of ['data-tdl-line', 'data-tdl-own', 'data-tdl-form', 'data-tdl-type', 'data-tdl-number', 'data-tdl-go', 'data-tdl-out']) expect(src.split(slot).length - 1, slot).toBe(1);
		for (const slot of ['data-tdl-line', 'data-tdl-own', 'data-tdl-form']) expect(src).toMatch(new RegExp(`${slot}[^>]*\\bhidden>`));
		expect(src).toContain('<DuplicateFlag variant={variant} name="transport-doc" />');
	});
});
