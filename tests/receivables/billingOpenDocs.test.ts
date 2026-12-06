import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { en as pricesEn, es as pricesEs, fr as pricesFr } from '../../src/i18n/prices';

/**
 * Receivables Standard is sold online since Dec 6, 2026 (RECEIVABLES_BILLING_OPEN). No page that
 * describes it may still say it is arranged by email or that billing is not open yet.
 */
const read = (f: string) => readFileSync(f, 'utf8');

describe('the documents say Standard is bought online', () => {
	it('the prices page, in every language', () => {
		for (const c of [pricesEn, pricesEs, pricesFr]) {
			const text = JSON.stringify(c.receivables);
			expect(text, c.lang).not.toMatch(/email|correo|e-mail/i);
		}
		expect(read('src/components/prices.astro')).toMatch(/const RECEIVABLES_STANDARD = '\/receivables\/desk';/);
	});

	it('User Agreement B.10.12(c), in every language', () => {
		const terms = read('src/i18n/termsOfService.ts');
		expect(terms).not.toMatch(/set up on request|se configura a solicitud|configuré sur demande/);
		expect(terms).toContain('You buy Standard online from the Financing Desk');
		expect(terms).toContain('Usted compra Standard en línea desde la Mesa de Financiación');
		expect(terms).toContain('Vous achetez Standard en ligne depuis le Bureau de Financement');
	});

	it('the Receivables FAQ and guide', () => {
		expect(read('src/pages/verify/faq.astro')).not.toMatch(/Billing is not open yet|set it up by hand/);
		expect(read('src/lib/receivables/copy/legal.ts')).not.toMatch(/not open yet|set up by hand/);
	});
});
