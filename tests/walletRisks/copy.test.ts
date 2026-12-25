import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { en, es, fr, getWalletRisks } from '@/i18n/walletRisks';
import { getWalletRiskEmail } from '@/i18n/emails/walletRisk';
import type { ChainApprovalToCancel, WalletRisk, WalletRiskView } from '@/lib/walletRisks/rules';
import { RiskBoxes, WalletRiskNotice } from '@/components/walletRisks/WalletRiskNotice';
import { AmberPill, tipLines, TIP_ITEMS } from '@/components/walletRisks/ToCancel';
import { shortenAddress } from '@/lib/addressDisplay';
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
const FINE = `0x${'cc'.repeat(20)}`;
const item = (over: Partial<ChainApprovalToCancel>): ChainApprovalToCancel => ({
	id: 'x', chain: 'ethereum', kind: 'token', token: 'USDC', tokenId: null, contract: FINE, name: null, all: false, amount: null, inactiveMonths: null, givenAt: null, ...over,
});
/** One of each shape: a named unlimited token, a limited amount, a whole collection, one NFT, a Permit2 allowance, an unnamed token. */
const ITEMS: ChainApprovalToCancel[] = [
	item({ id: 'a', name: 'Uniswap V3 Router', all: true, givenAt: '2024-03-12T23:30:00Z' }),
	item({ id: 'b', chain: 'arbitrum', amount: '250.5', inactiveMonths: 16 }),
	item({ id: 'c', kind: 'nft_all', token: 'Bored Apes', all: true, inactiveMonths: 14, givenAt: '2023-01-02T00:00:00Z' }),
	item({ id: 'd', kind: 'nft_one', token: 'Bored Apes', tokenId: '12' }),
	item({ id: 'e', kind: 'permit2', name: 'Uniswap Permit2', all: true }),
	item({ id: 'f', token: `0x${'dd'.repeat(20)}` }),
];
const RISKS: WalletRisk[] = [
	{ key: 'd', level: 'red', code: 'delegation', chain: 'polygon', contract: BAD, name: 'Claim at evil.example' },
	{ key: 'a', level: 'red', code: 'approval', chain: 'ethereum', contract: BAD, name: null, tokens: ['USDC', 'Visit evil.example'] },
	{ key: 'browser', level: 'red', code: 'browser' },
	{ key: 'revoke_first', level: 'amber', code: 'revoke_first', chains: ['ethereum', 'arbitrum'], count: 7, items: ITEMS },
	{ key: 'key_visible', level: 'amber', code: 'key_visible' },
];
const VIEW: WalletRiskView = {
	walletId: 'w1', address: `0x${'a1'.repeat(20)}`, label: 'Main', risks: RISKS, browser: 'ask', checkedAt: '2026-12-17T10:00:00.000Z', unfinished: ['avalanche'], fundsUsd: 1234.5, hasFunds: true,
};

/** Every string a locale can produce, each function called with the inputs it takes. */
function strings(value: unknown, key = ''): string[] {
	if (typeof value === 'string') return [value];
	if (typeof value === 'function') {
		const f = value as (...args: unknown[]) => unknown;
		if (key === 'risk' || key === 'amberPill') return RISKS.flatMap((r) => { const out = f(r); return typeof out === 'string' ? [out] : Object.values(out as Record<string, string>); });
		if (key === 'canTake' || key === 'why') return ITEMS.map((i) => String(f(i)));
		if (key === 'vaultAmber') return (['revoke_first', 'key_visible'] as const).flatMap((c) => [String(f(c, ['Main'])), String(f(c, ['Main', 'Cold']))]);
		return [1, 3].map((n) => String(f(n)));
	}
	if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => strings(v, k));
	return [];
}
const emailOf = (lang: 'en' | 'es' | 'fr', view = VIEW) => getWalletRiskEmail(lang).render({ view, risks: RISKS.slice(0, 2), appBase: 'https://almstins.com' });

for (const lang of ['en', 'es', 'fr'] as const) {
	describe(`wallet warnings, ${lang}`, () => {
		const all = [...strings(LOCALES[lang]), ...Object.values(emailOf(lang))];

		it('dates are drawn in UTC, the same on the server and in the browser', () => {
			expect(getWalletRisks(lang).why(ITEMS[0])).toMatch(/12/);
			expect(getWalletRisks(lang).why(ITEMS[0])).not.toMatch(/13/);
		});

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

		it('names who holds each approval to cancel, what it can take and why, with a link to the contract', () => {
			const t = getWalletRisks(lang);
			const html = renderToStaticMarkup(React.createElement(WalletRiskNotice, { view: VIEW, lang })).replace(/&#x27;/g, "'");
			for (const i of ITEMS) {
				expect(html).toContain(t.canTake(i));
				expect(html).toContain(t.why(i));
			}
			expect(html).toContain('Uniswap Permit2');
			expect(html).toContain(t.unnamedContract(shortenAddress(FINE)));
			expect(html).toContain(`/address/${FINE}`);
			expect(html).toContain(t.moreToCancel(1));
		});

		it('the list of approvals can start closed, with every approval still in it', () => {
			const t = getWalletRisks(lang);
			const html = renderToStaticMarkup(React.createElement(RiskBoxes, { view: VIEW, lang, level: 'amber', foldList: true })).replace(/&#x27;/g, "'");
			expect(html).toContain(`<details class="wrisk__fold"><summary>${t.showList}</summary>`);
			for (const i of ITEMS) expect(html).toContain(t.canTake(i));
			expect(html).not.toContain(t.risk(RISKS[0]).what);
			const open = renderToStaticMarkup(React.createElement(WalletRiskNotice, { view: VIEW, lang }));
			expect(open).not.toContain('<details');
		});

		it('a stored check with only a count says how to see which ones', () => {
			const t = getWalletRisks(lang);
			const view = { ...VIEW, risks: [{ ...RISKS[3], items: null } as WalletRisk] };
			const html = renderToStaticMarkup(React.createElement(WalletRiskNotice, { view, lang })).replace(/&#x27;/g, "'");
			expect(html).toContain(t.namesMissing);
		});

		it('the pill says what it is and its hover list matches the warning', () => {
			const t = getWalletRisks(lang);
			const html = renderToStaticMarkup(React.createElement(AmberPill, { risks: RISKS, walletId: 'w1', lang, onOpen: () => {} })).replace(/&#x27;/g, "'");
			expect(html).toContain(t.amberPill(RISKS[3]));
			expect(t.amberPill(RISKS[3])).toMatch(/7/);
			expect(html).toContain('role="tooltip"');
			expect(html).toContain('aria-describedby="wrisk-tip-w1"');
			const lines = tipLines(RISKS[3], lang);
			expect(lines).toHaveLength(TIP_ITEMS + 1);
			expect(lines.at(-1)).toBe(t.moreToCancel(7 - TIP_ITEMS));
			for (const line of lines) expect(html).toContain(line);
			expect(html).toContain(t.risk(RISKS[4]).what);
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
	it('folds amber ones into one line that names the wallets, and draws nothing without funds or without a warning', () => {
		const amber = { ...VIEW, risks: RISKS.slice(3) };
		expect(html([amber])).toContain('<details');
		expect(html([amber, { ...amber, walletId: 'w2', label: 'Cold', risks: [RISKS[4]] }])).toContain('1 wallet has approvals to cancel: Main');
		expect(html([amber, { ...amber, walletId: 'w2', label: 'Cold', risks: [RISKS[4]] }])).toContain('2 wallets have coins on an address whose public key is visible: Main and Cold');
		expect(html([amber])).not.toContain(en.vaultTitle);
		expect(html([{ ...VIEW, hasFunds: false }])).toBe('');
		expect(html([{ ...VIEW, risks: [] }])).toBe('');
	});
});

describe('the screens', () => {
	const src = (p: string) => readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
	it('a red warning hides the QR code in the window until asked for; amber does not', () => {
		const modal = src('src/components/dashboard/AddressDetailsModal.tsx');
		expect(modal).toContain("const red = risk.risks.some((r) => r.level === 'red')");
		expect(modal).toContain('const hidden = red && !shown;');
		expect(modal).toContain('entry.walletId ? <OwnWalletSend');
	});
	it('the QR code comes after a red warning and before an amber one, whose list starts closed', () => {
		const modal = src('src/components/dashboard/AddressDetailsModal.tsx');
		const red = modal.indexOf('level="red" />');
		const code = modal.indexOf(') : children}');
		const amber = modal.indexOf('level="amber" foldList />');
		expect(red).toBeGreaterThan(-1);
		expect(code).toBeGreaterThan(red);
		expect(amber).toBeGreaterThan(code);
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
