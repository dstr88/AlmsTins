import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { KeyVisibleNote } from '@/components/verify/KeyVisibleNote';
import { VERIFY_ADDRESS_RAILS } from '@/lib/chains';
import * as dashboard from '@/i18n/dashboard/verify';
import * as risks from '@/i18n/walletRisks';
import { copy } from '@/i18n/verify';
import { readFileSync } from 'node:fs';

/**
 * A satoshi test is a send, so on Bitcoin and Litecoin it makes the address's public key visible.
 * The owner reads that before sending. No text claims to know what no computer can do: a weakness
 * in this kind of key was reported in December 2026 and its details aren't public.
 */
const LANGS = ['en', 'es', 'fr'] as const;
const TOO_SURE = /no computer can|ningún ordenador puede|aucun ordinateur ne peut|quantum|cuántic|quantique/i;

describe('the public key note of the satoshi test', () => {
	for (const lang of LANGS) {
		it(`shows on Bitcoin and Litecoin only, ${lang}`, () => {
			const t = dashboard[lang];
			const shown = VERIFY_ADDRESS_RAILS.filter((rail) => renderToStaticMarkup(React.createElement(KeyVisibleNote, { rail, t })).includes(t.ssKeyNote));
			expect([...shown].sort()).toEqual(['bitcoin', 'litecoin']);
		});

		it(`the warning, the FAQ and the note don't claim more than is known, ${lang}`, () => {
			const warning = Object.values(risks[lang].risk({ key: 'key_visible', level: 'amber', code: 'key_visible' })).join(' ');
			const faq = readFileSync(`src/i18n/faq/${lang}.ts`, 'utf8');
			for (const text of [warning, faq, dashboard[lang].ssKeyNote, JSON.stringify(copy[lang])]) expect(text).not.toMatch(TOO_SURE);
		});
	}

	it('is drawn before the "I\'ve sent it" button', () => {
		const src = readFileSync('src/components/verify/SatoshiTest.tsx', 'utf8');
		expect(src.indexOf('<KeyVisibleNote')).toBeGreaterThan(0);
		expect(src.indexOf('<KeyVisibleNote')).toBeLessThan(src.lastIndexOf('onClick={sent}'));
	});
});
