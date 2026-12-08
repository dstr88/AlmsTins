import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { checkerDelegationLocales } from '@/i18n/components/checkerDelegation';
import type { ActivityChain, WalletActivity } from '@/lib/walletActivity';

/**
 * The checker's EIP-7702 delegation notice (src/components/CheckerDelegation.tsx) and its copy.
 *
 * A delegation is a fact about the address. The copy never calls an address, a contract or a
 * delegation safe, never says Almstins protects anyone, and "no report" is never an all-clear.
 * Every address here is invented.
 */

vi.mock('@/lib/i18n/clientLang', () => ({ getClientLang: () => 'en' }));

const DELEGATE = `0x${'ab'.repeat(20)}`;
const row = (id: string, name: string, extra: Partial<ActivityChain> = {}): ActivityChain =>
	({ id, name, checked: true, firstSeen: null, lastActivity: null, txCount: 0, ...extra });
const activity = (chains: ActivityChain[]): WalletActivity =>
	({ firstSeen: null, lastActivity: null, txCount: null, totalReceivedEth: null, totalSentEth: null, ethBalance: null, chains });

const SAFE = /\bsafe|\bsafety|segur[oa]s?\b|seguridad|\bsûr(e|s|es)?\b|sécuris/i;
const PROTECT = /protect|proteg|protèg|protég/i;

function strings(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	if (typeof value === 'function') return [String((value as (...a: unknown[]) => unknown)('Ethereum', '0xabcd…1234'))];
	if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
	return [];
}

describe('checker delegation copy', () => {
	for (const [lang, t] of Object.entries(checkerDelegationLocales)) {
		it(`${lang}: never "safe", never "protects", no em dashes`, () => {
			const all = strings(t);
			expect(all.length).toBeGreaterThan(10);
			expect(all.filter((s) => SAFE.test(s))).toEqual([]);
			expect(all.filter((s) => PROTECT.test(s))).toEqual([]);
			expect(all.filter((s) => s.includes('—'))).toEqual([]);
		});
	}

	it('says it is a fact, apart from the result, and that no report is not an all-clear', () => {
		const { en } = checkerDelegationLocales;
		expect(en.fact).toMatch(/not part of the result/);
		expect(en.noReport).toMatch(/not an all-clear/);
		expect(en.panelNone('Ethereum')).toMatch(/Other networks are not read/);
	});

	it('the stylesheet uses design tokens only, and no gain colour', () => {
		const css = readFileSync(path.resolve(__dirname, '../../src/components/CheckerDelegation.css'), 'utf8');
		expect(css).not.toMatch(/--gain/);
		expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
	});
});

describe('<CheckerDelegation>', () => {
	let Notice: (p: { activity: WalletActivity | null; lang: 'en' | 'es' | 'fr'; poweredByGoPlus: string }) => React.ReactElement | null;
	beforeAll(async () => {
		(globalThis as any).React = React;
		Notice = (await import('@/components/CheckerDelegation')).CheckerDelegation as never;
	});
	const render = (chains: ActivityChain[] | null, lang: 'en' | 'es' | 'fr' = 'en') =>
		renderToStaticMarkup(React.createElement(Notice, { activity: chains ? activity(chains) : null, lang, poweredByGoPlus: 'Powered by GoPlus Security' }));

	it('shows nothing when no delegation was found, when none was read, or before the activity loads', () => {
		expect(render(null)).toBe('');
		expect(render([row('ethereum', 'Ethereum', { delegation: null }), row('polygon', 'Polygon')])).toBe('');
	});

	it('a delegation with no report: amber, the chain, the whole contract address, the explorer link, no all-clear', () => {
		const html = render([
			row('ethereum', 'Ethereum', { delegation: { delegate: DELEGATE, hits: [], checked: true, goplus: true } }),
			row('polygon', 'Polygon', { delegation: null }),
		]);
		expect(html).toContain('This address runs a contract’s code');
		expect(html).toContain('On Ethereum, this address has an EIP-7702 delegation');
		expect(html).toContain(DELEGATE);
		expect(html).toContain(`https://etherscan.io/address/${DELEGATE}`);
		expect(html).toContain('No report is not an all-clear.');
		expect(html).not.toContain('poison-warning--red');
		expect(html).toContain('Powered by GoPlus Security');
	});

	it("a contract the checker's sources flag: red, with the hits in words", () => {
		const html = render([
			row('arbitrum', 'Arbitrum', { delegation: { delegate: DELEGATE, hits: ['stealingAttack', 'phishing'], checked: true, goplus: true } }),
		]);
		expect(html).toContain('poison-warning--red');
		expect(html).toContain('The checker’s sources flag this contract: theft, phishing.');
		expect(html).toContain(`https://arbiscan.io/address/${DELEGATE}`);
	});

	it("when the sources couldn't all be reached, it says so instead of \"no report\", and gives no GoPlus credit", () => {
		const html = render([
			row('avalanche', 'Avalanche', { delegation: { delegate: DELEGATE, hits: [], checked: false, goplus: false } }),
		]);
		expect(html).toContain('couldn’t all be reached');
		expect(html).not.toContain('No report is not an all-clear.');
		expect(html).not.toContain('Powered by GoPlus Security');
	});

	it('is written in Spanish and French too', () => {
		const chains = [row('ethereum', 'Ethereum', { delegation: { delegate: DELEGATE, hits: ['sanctioned'], checked: true, goplus: false } })];
		expect(render(chains, 'es')).toContain('Esta dirección ejecuta el código de un contrato');
		expect(render(chains, 'fr')).toContain('Cette adresse exécute le code d’un contrat');
	});
});
