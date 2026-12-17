import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { en, es, fr, getWalletRisks } from '@/i18n/walletRisks';
import { getWalletRiskEmail } from '@/i18n/emails/walletRisk';
import type { WalletRisk, WalletRiskView } from '@/lib/walletRisks/rules';
import { WalletRiskNotice } from '@/components/walletRisks/WalletRiskNotice';
import { VaultWalletRisksView } from '@/components/walletRisks/VaultWalletRisks';

/**
 * The warnings never call a wallet safe, secure or protected, in any language, on any screen or in
 * the email (plan of Dec 17, 2026). No warning is "not an all-clear", and a check that couldn't
 * finish says so.
 */

const LOCALES = { en, es, fr };
const SAFE = /\bsafe|\bsafety|\bsecure(d|ly)?\b|\bsegur[oa]s?\b|\bsûr(e|s|es)?\b|\bsécurisé/i;
const PROTECT = /protect|proteg|protèg|protég/i;
const BAD = `0x${'bb'.repeat(20)}`;
const RISKS: WalletRisk[] = [
	{ key: 'd', level: 'red', code: 'delegation', chain: 'polygon', contract: BAD, name: 'Claim at evil.example' },
	{ key: 'a', level: 'red', code: 'approval', chain: 'ethereum', contract: BAD, name: null, tokens: ['USDC', 'Visit evil.example'] },
	{ key: 'browser', level: 'red', code: 'browser' },
	{ key: 'revoke_first', level: 'amber', code: 'revoke_first', chains: ['ethereum', 'arbitrum'], count: 4 },
	{ key: 'key_visible', level: 'amber', code: 'key_visible' },
];
const VIEW: WalletRiskView = {
	walletId: 'w1', address: `0x${'a1'.repeat(20)}`, label: 'Main', risks: RISKS, browser: 'ask', checkedAt: '2026-12-17T10:00:00.000Z', unfinished: ['avalanche'], fundsUsd: 1234.5, hasFunds: true,
};

function strings(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	if (typeof value === 'function') return value.length >= 1 && /\.code/.test(String(value))
		? RISKS.flatMap((r) => Object.values((value as (r: WalletRisk) => Record<string, string>)(r)))
		: [1, 3].map((n) => String((value as (x: unknown) => unknown)(n)));
	if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
	return [];
}
const emailOf = (lang: 'en' | 'es' | 'fr', view = VIEW) => getWalletRiskEmail(lang).render({ view, risks: RISKS.slice(0, 2), appBase: 'https://almstins.com' });

for (const lang of ['en', 'es', 'fr'] as const) {
	describe(`wallet warnings, ${lang}`, () => {
		const all = [...strings(LOCALES[lang]), ...Object.values(emailOf(lang))];

		it('never says safe, secure or protected, and has no em dashes', () => {
			expect(all.length).toBeGreaterThan(35);
			expect(all.filter((s) => SAFE.test(s) || PROTECT.test(s) || s.includes('—'))).toEqual([]);
		});

		it('says no warning is not an all-clear, and that a check did not finish', () => {
			expect(LOCALES[lang].noWarning('X')).toMatch(/not an all-clear|no significa|ne veut pas dire/);
			expect(LOCALES[lang].unfinished('Avalanche')).toContain('Avalanche');
		});

		it('the notice shows every risk with its fix, the question and the unfinished network', () => {
			const t = getWalletRisks(lang);
			const html = renderToStaticMarkup(React.createElement(WalletRiskNotice, { view: VIEW, lang })).replace(/&#x27;/g, "'");
			for (const r of RISKS) {
				expect(html).toContain(t.risk(r).what);
				expect(html).toContain(t.risk(r).fix);
			}
			expect(html).toContain(t.question);
			expect(html).toContain(t.unfinished('Avalanche'));
			expect(html).toContain('https://revoke.cash/address/');
		});

		it('the email leaves out contract and token names, and links only to Almstins', () => {
			const { subject, text } = emailOf(lang);
			expect(subject + text).not.toContain('evil.example');
			expect(text).toContain(BAD);
			expect(text.match(/https?:\/\/[^\s]+/g)).toEqual(['https://almstins.com/dashboard/wallets#wallet-w1', 'https://almstins.com/dashboard/alerts#wallet-warnings']);
		});
	});
}

describe('the Vault', () => {
	const html = (views: WalletRiskView[]) => renderToStaticMarkup(React.createElement(VaultWalletRisksView, { views }));
	it('shows a wallet with a red warning while funds are there, with the amount', () => {
		expect(html([VIEW])).toContain('$1,234.50');
		expect(html([VIEW])).toContain(en.vaultTitle);
	});
	it('folds amber ones into one line, and draws nothing without funds or without a warning', () => {
		const amber = { ...VIEW, risks: RISKS.slice(3) };
		expect(html([amber])).toContain('<details');
		expect(html([amber])).not.toContain(en.vaultTitle);
		expect(html([{ ...VIEW, hasFunds: false }])).toBe('');
		expect(html([{ ...VIEW, risks: [] }])).toBe('');
	});
});

describe('the screens', () => {
	const src = (p: string) => readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
	it('a red warning hides the QR code in the window until asked for; amber does not', () => {
		const modal = src('src/components/dashboard/AddressDetailsModal.tsx');
		expect(modal).toContain("!shown && risk.risks.some((r) => r.level === 'red')");
		expect(modal).toContain('entry.walletId ? <OwnWalletSend');
	});
	it('the checker asks for the warnings without naming the address', () => {
		expect(src('src/components/walletRisks/riskEvents.ts')).toContain("fetch('/api/wallet-risks',");
		expect(src('src/components/WalletChecker.tsx')).toContain('<CheckerWalletRisk address={checkedAddr}');
	});
});

describe('the documents', () => {
	const src = (p: string) => readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
	it('the FAQ answer says what each colour means, in every language, and calls no wallet safe', () => {
		for (const lang of ['en', 'es', 'fr']) {
			const answer = src(`src/i18n/faq/${lang}.ts`).split('id: "faq-wallet-warnings"')[1]?.split('\n  },')[0] ?? '';
			expect(answer, lang).toContain('revoke.cash');
			expect(answer, lang).toContain('2016');
			expect(SAFE.test(answer) || PROTECT.test(answer) || answer.includes('—'), lang).toBe(false);
		}
	});
	it('the Privacy Policy says what is kept and that the checks run on a schedule', () => {
		const policy = src('src/i18n/privacyPolicy.ts');
		expect(policy).toContain('Security checks of your own wallets:');
		expect(policy).toContain('Revisiones de seguridad de sus propias wallets:');
		expect(policy).toContain('Vérifications de sécurité de vos propres wallets :');
		for (const words of ['on a schedule, about once a day', 'de forma programada', 'de façon programmée']) expect(policy).toContain(words);
	});
});
