import { beforeAll, describe, expect, it } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { WalletCheckResult } from '../../src/lib/walletChecker';
import { en, es, fr } from '../../src/i18n/walletChecker';
import { checkerTetherFreezeLocales as T } from '../../src/i18n/components/checkerTetherFreeze';
import { SAFETY_CHECK_I18N } from '../../src/lib/safetyCheckText';

/**
 * Tether's freeze list on the checker page: a red notice when frozen, an amber one when the list
 * could not be read, and for "not frozen" a plain row that clears nothing. What a freeze means is
 * said; why it happened is not. The word safe never appears. No DOM, no network.
 */

let Notice: any;
let TabContent: any;
let CoverageNotice: any;
beforeAll(async () => {
	(globalThis as any).React = React;
	Notice = (await import('../../src/components/CheckerTetherFreeze')).CheckerTetherFreeze;
	({ TabContent, CoverageNotice } = await import('../../src/components/WalletChecker') as any);
});

const PAGE = { en, es, fr };
const LANGS = ['en', 'es', 'fr'] as const;
const FLAGS: WalletCheckResult['flags'] = {
	blacklisted: false, phishing: false, honeypotRelated: false, stealingAttack: false, darkwebTransactions: false,
	cybercrime: false, moneyLaundering: false, financialCrime: false, blackmail: false, mixer: false, sanctioned: false,
};

type State = 'frozen' | 'not_frozen' | 'unread';
function tron(state: State): WalletCheckResult {
	return {
		address: 'T', chain: 'tron', checkedAt: '2026-12-19T00:00:00Z',
		scamScore: state === 'frozen' ? 90 : 0, scamLevel: state === 'frozen' ? 'danger' : 'clean',
		flags: { ...FLAGS, tetherFrozen: state === 'frozen' },
		ensName: null, multiSig: null, chainabuseReports: null, holdings: [],
		activity: {} as WalletCheckResult['activity'],
		honeypot: { checked: false, isHoneypot: null, reason: null },
		fundingSource: { fromMixer: null, fromExchange: null, label: null },
		entityLabel: null, errors: [], partialCoverage: true,
		coverage: { goplus: 'skipped', honeypot: 'skipped', chainabuse: 'skipped', sanctions: 'ran', chainalysis: 'skipped', tetherFreeze: state === 'unread' ? 'error' : 'ran' },
	};
}
const evm = (): WalletCheckResult => ({
	...tron('not_frozen'), chain: 'evm', flags: FLAGS, partialCoverage: false,
	coverage: { goplus: 'ran', honeypot: 'ran', chainabuse: 'skipped', sanctions: 'ran', chainalysis: 'skipped' },
});

const draw = (c: any, props: Record<string, unknown>) => renderToStaticMarkup(React.createElement(c, props));
const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, ' ');
const safetyTab = (result: WalletCheckResult, lang: (typeof LANGS)[number] = 'en') =>
	draw(TabContent, { tab: 'safety', result, activityLoad: null, lang, c: PAGE[lang].checker });
const row = (html: string, label: string) =>
	html.match(new RegExp(`${label.replace(/[()/]/g, (m) => `\\${m}`)}</span><span style="([^"]*)">([^<]+)</span>`));

describe.each(LANGS)('%s', (lang) => {
	const t = T[lang];

	it('frozen: a red notice that says USDT there can’t move, and that the reason isn’t known', () => {
		const html = draw(Notice, { result: tron('frozen'), lang });
		expect(html).toContain('poison-warning--red');
		for (const s of [t.frozen, t.frozenBody, t.frozenWhy]) expect(textOf(html)).toContain(s);
		expect(row(safetyTab(tron('frozen'), lang), t.frozen)?.[2]).toBe(t.yes);
	});

	it('could not be read: an amber notice, and a row that says Unavailable', () => {
		const html = draw(Notice, { result: tron('unread'), lang });
		expect(html).not.toContain('poison-warning--red');
		expect(textOf(html)).toContain(t.unreadBody);
		expect(textOf(html)).not.toContain(t.frozenBody);
		const tab = safetyTab(tron('unread'), lang);
		expect(row(tab, t.frozen)?.[2]).toBe(PAGE[lang].checker.checksUnavailable);
		expect(tab).not.toContain(t.notFrozenNote);
	});

	it('not frozen: no notice, a plain No, and a line saying it clears nothing', () => {
		expect(draw(Notice, { result: tron('not_frozen'), lang })).toBe('');
		const tab = safetyTab(tron('not_frozen'), lang);
		expect(row(tab, t.frozen)?.[2]).toBe(t.no);
		expect(row(tab, t.frozen)?.[1]).not.toContain('#22c55e');
		expect(textOf(tab)).toContain(t.notFrozenNote);
	});

	it('never says safe, gives no reason for a freeze, and has no em dash', () => {
		const strings = [...Object.values(t), SAFETY_CHECK_I18N[lang].flags.tetherFrozen, PAGE[lang].signals.walletCards.find((c) => c.icon === '🧊')!.body];
		for (const s of strings) {
			expect(s, s).not.toMatch(/\bsafe|\bsegur|\bsûr/i);
			expect(s, s).not.toMatch(/stolen|theft|criminal|sanction|robad|delito|\bvol\b|crime/i);
			expect(s, s).not.toContain('—');
		}
	});
});

describe('the Safety tab for Tron', () => {
	it('a scam check that never ran reads Unavailable, not Clear; the sanctions check did run', () => {
		const c = en.checker;
		const tab = safetyTab(tron('not_frozen'));
		for (const label of [c.flags.blacklisted, c.flags.phishing, c.flags.stealing, c.flags.mixer, c.flags.blackmail]) {
			expect(row(tab, label)?.[2], label).toBe(c.checksUnavailable);
		}
		expect(row(tab, c.flags.sanctioned)?.[2]).toBe(c.clear);
	});

	it('names Tether among the sources that ran, or that did not', () => {
		const notice = (s: State) => textOf(draw(CoverageNotice, { result: tron(s), c: en.checker }));
		expect(notice('not_frozen')).toContain('Checked: OFAC SDN, Tether.');
		expect(notice('unread')).toContain('Unavailable: GoPlus, Tether.');
	});
});

describe('every other network', () => {
	it('shows no notice and no row', () => {
		expect(draw(Notice, { result: evm(), lang: 'en' })).toBe('');
		const tab = safetyTab(evm());
		expect(tab).not.toContain('Tether');
		expect(row(tab, en.checker.flags.blacklisted)?.[2]).toBe(en.checker.clear);
	});
});
