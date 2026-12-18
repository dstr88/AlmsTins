import { readdirSync, readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [], rowsAffected: 0 }) } }));
// The app compiles JSX with the automatic runtime; under vitest the components need React in scope.
(globalThis as Record<string, unknown>).React = React;

import { VerifyDashboardView } from '../../src/components/verify/VerifyDashboard';
import { WatchPanel } from '../../src/components/verify/watch/WatchPanel';
import { WatchSettingsView } from '../../src/components/verify/watch/WatchSettings';
import type { OpenWatchView, PageWatch } from '../../src/components/verify/watch/usePageWatch';
import { markOf } from '../../src/components/verify/watch/markOf';
import { getVerifyDashboard } from '../../src/i18n/dashboard/verify';
import { getVerifyPageWatch } from '../../src/i18n/dashboard/verifyPageWatch';
import { renderWatchAlert, renderWatchChange } from '../../src/i18n/emails/verifyWatch';
import { readPaymentMarks } from '../../src/lib/paymentMark';
import { ALL_ON, WATCH_PROBLEMS } from '../../src/lib/pageWatching/rules';

/** Page watching on the dashboard, and the words it uses. Addresses are public examples. */

const EVM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const THIEF = '0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb';
const PAGE = 'https://shop.example/pay';
const LANGS = ['en', 'es', 'fr'] as const;
const noop = async () => ({ ok: true as const });
const view = (o: Partial<OpenWatchView> = {}): OpenWatchView => ({ ok: true, open: true, paid: false, switches: ALL_ON, pages: [], log: [], ...o });
const watch = (v: OpenWatchView | null): PageWatch => ({ view: v, save: noop, checkNow: noop, stop: noop, setSwitches: noop });
const dest = (over: Record<string, unknown> = {}) => ({
	id: 'd1', kind: 'address', rail: 'ethereum', value: EVM, label: 'Online store', displayHint: null, proofStatus: 'proven', proofMethod: 'micro_deposit',
	proofDomain: null, domainAnchoredAt: null, lastConfirmedAt: null, provenAt: '2026-12-01 00:00:00', lastTestedAt: '2026-12-01 00:00:00', registeredAt: '2026-12-01 00:00:00', ...over,
});
const dashboard = (w: PageWatch | null, destinations = [dest()], isDemo = false) => renderToStaticMarkup(React.createElement(VerifyDashboardView as React.FC<Record<string, unknown>>, {
	t: getVerifyDashboard('en'), isDemo, firstRun: false, destinations, limits: { address: 2, qr: 1, total: null }, planName: 'Free', loading: false, error: null, watch: w,
	onChange: () => {}, onRegisteredFirst: () => {}, onStartProof: () => {},
}));
const changed = view({ pages: [{ destinationId: 'd1', url: PAGE, everyMinutes: 60, checkedAt: '2026-12-18 12:00:00', nextAt: '2026-12-18 13:00:00', problem: 'changed', problemSince: '2026-12-18T12:00:00.000Z', confirmed: false, told: false, found: [THIEF] }] });

describe('an account page watching isn’t open to', () => {
	it('sees the same disabled "coming soon" button, and no mark, panel or settings', () => {
		for (const html of [dashboard(null), dashboard(watch(null))]) {
			expect(html).toMatch(/<button[^>]*disabled=""[^>]*>👁 Live monitoring — coming soon<\/button>/);
			expect(html).not.toContain('Copy for my page');
			expect(html).not.toContain('Watch page');
			expect(html).not.toContain('vpw');
		}
	});

	it('the demo shows no settings', () => {
		expect(dashboard(watch(view()), [dest()], true)).not.toContain('vpw-set');
	});
});

describe('an account it is open to', () => {
	it('can copy the mark and watch a proven destination; a problem shows on the row', () => {
		expect(dashboard(watch(view()))).toContain('Watch page');
		expect(dashboard(watch(view()))).toContain('Copy for my page');
		expect(dashboard(watch(changed))).toContain('Problem on your page');
		const unproven = dashboard(watch(view()), [dest({ proofStatus: 'unproven' })]);
		expect(unproven).toContain('Copy for my page');
		expect(unproven).not.toContain('>Watch page<');
	});

	it('the copied mark reads back as the same address; a code stored as a fingerprint has none', () => {
		expect(readPaymentMarks(markOf(dest() as never)!)).toMatchObject([{ network: 'ethereum', value: EVM }]);
		expect(readPaymentMarks(markOf({ kind: 'qr', rail: 'url', value: 'https://buy.stripe.com/x', label: null })!)).toMatchObject([{ network: 'link', value: 'https://buy.stripe.com/x' }]);
		expect(markOf({ kind: 'qr', rail: 'pix', value: `emvqr:${'a'.repeat(64)}`, label: null })).toBeNull();
	});

	it('the panel says what it can’t catch; every 15 minutes is off on Free', () => {
		for (const lang of LANGS) {
			const html = renderToStaticMarkup(React.createElement(WatchPanel, { id: 'd1', kind: 'qr', lang, watch: watch(view()) }));
			for (const l of getVerifyPageWatch(lang).limits) expect(html).toContain(l.replace(/’/g, '’'));
			expect(html).toContain(getVerifyPageWatch(lang).linkNote.slice(0, 40));
			expect(html).toMatch(/<option[^>]*value="15"[^>]*disabled|<option[^>]*disabled=""[^>]*value="15"/);
		}
		expect(renderToStaticMarkup(React.createElement(WatchPanel, { id: 'd1', kind: 'address', lang: 'en', watch: watch(view({ paid: true })) }))).not.toMatch(/<option[^>]*disabled/);
	});

	it('what was found is text, never a link', () => {
		const evil = view({ pages: [{ ...changed.pages[0], found: ['https://evil.example/<img>'] }] });
		const html = renderToStaticMarkup(React.createElement(WatchPanel, { id: 'd1', kind: 'address', lang: 'en', watch: watch(evil) }));
		expect(html).toContain('<code>https://evil.example/&lt;img&gt;</code>');
		expect(html).not.toMatch(/<a[^>]*evil/);
		expect(html).toContain('We read it again before we email you.');
	});

	it('turning off "The address was changed" asks first; the record says who and when in UTC', () => {
		const log = [{ id: 'l1', batchId: 'b', at: '2026-12-18T14:05:00.000Z', email: 'manager@shop.example', change: 'switch_changed' as const, itemId: null, subject: null, from: 'on', to: 'off' }];
		const draw = (asking: boolean) => renderToStaticMarkup(React.createElement(WatchSettingsView, { view: view({ log }), items: [], lang: 'en', busy: false, failed: false, asking, onToggle: () => {}, onAnswer: () => {} }));
		expect(draw(true)).toContain('You won’t get an email if the address on your page is changed.');
		expect(draw(false)).not.toContain('Turn it off');
		expect(draw(false)).toMatch(/Dec 18, 2026.*UTC, by manager@shop\.example/);
		expect(draw(false).match(/role="switch" checked=""/g)).toHaveLength(3);
	});
});

describe('the words', () => {
	it('never call a page or an address safe, in any language', () => {
		const texts = LANGS.flatMap((lang) => [
			JSON.stringify(getVerifyPageWatch(lang), (_k, v) => (typeof v === 'function' ? v('x', 'y') : v)),
			...WATCH_PROBLEMS.map((problem) => renderWatchAlert({ notice: { kind: 'problem', problem }, name: 'n', url: PAGE, appBase: 'https://a.example' }, lang)).flatMap((e) => [e.subject, e.text]),
			renderWatchAlert({ notice: { kind: 'right_again' }, name: 'n', url: PAGE, appBase: 'https://a.example' }, lang).text,
			renderWatchChange({ lines: [], by: null, when: 'w', appBase: 'https://a.example' }, lang).text,
		]);
		for (const t of texts) expect(t).not.toMatch(/\b(safe|secure|protected)\b|segur[ao]s?\b|protegid|\bsûre?s?\b|protégé|sécurisé/i);
	});

	it('components have their own stylesheet, no inline style, and only design tokens for color', () => {
		const dir = 'src/components/verify/watch';
		for (const f of readdirSync(dir)) {
			const src = readFileSync(`${dir}/${f}`, 'utf8');
			if (f.endsWith('.css')) expect(src).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
			else expect(src, f).not.toMatch(/\bstyle=/);
		}
	});
});
