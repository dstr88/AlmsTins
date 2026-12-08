import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as policy from '@/i18n/privacyPolicy';
import * as faqEn from '@/i18n/faq/en';
import * as faqEs from '@/i18n/faq/es';
import * as faqFr from '@/i18n/faq/fr';

/**
 * Privacy Policy, Section 10 (v1.16, Dec 8, 2026; reworded in v1.17 the same day): to value a record
 * in a currency other than US dollars (a Kraken trade, any row of a Coinbase file), Almstins
 * downloads the European Central Bank's exchange-rate file
 * (src/lib/fx/server/ecbDailyRates.ts). The policy names the bank in each language, with what the
 * request carries: nothing. The Kraken FAQ answer and the changelog say what was wrong and how to
 * correct rows already imported.
 */

const SENTENCE = {
	en: 'The <strong>European Central Bank</strong> (its published exchange-rate file, used to value a record in a currency other than US dollars) receives a request for the whole file and nothing else: no currency, no date, nothing about you.',
	es: 'El <strong>Banco Central Europeo</strong> (su archivo publicado de tipos de cambio, que se usa para valorar un registro en una moneda distinta del dólar estadounidense) recibe una solicitud del archivo completo y nada más: ninguna moneda, ninguna fecha, nada sobre usted.',
	fr: "La <strong>Banque centrale européenne</strong> (son fichier publié de taux de change, utilisé pour valoriser un enregistrement dans une devise autre que le dollar américain) reçoit une demande du fichier entier et rien d'autre : aucune devise, aucune date, rien sur vous.",
} as const;

const COINBASE = {
	en: 'receives only the coin and the dates, nothing about you.',
	es: 'recibe solo la moneda y las fechas, nada sobre usted.',
	fr: 'ne reçoit que la crypto-monnaie et les dates, rien sur vous.',
} as const;

describe('Privacy Policy, Section 10: the European Central Bank rate file', () => {
	for (const lang of ['en', 'es', 'fr'] as const) {
		it(`${lang}: says it once, in the Prices item, right after Coinbase`, () => {
			const body = policy[lang].body;
			expect(body.split(SENTENCE[lang])).toHaveLength(2);
			expect(body).toContain(`${COINBASE[lang]} ${SENTENCE[lang]}</li>`);
		});
	}

	it('what the policy says matches the request the code makes: the file, with no query', async () => {
		const { ECB_HISTORY_URL } = await import('@/lib/fx/server/ecbDailyRates');
		const url = new URL(ECB_HISTORY_URL);
		expect(url.hostname).toBe('www.ecb.europa.eu');
		expect(url.search).toBe('');
	});
});

describe('the Kraken FAQ answer and the changelog', () => {
	const answers = { en: faqEn, es: faqEs, fr: faqFr } as Record<string, Record<string, unknown>>;
	const kraken = (lang: string): string => {
		const found = JSON.stringify(Object.values(answers[lang])).split('faq-kraken-export')[1] ?? '';
		return found.split('faq-coinbase-currency')[0];
	};

	it.each([
		['en', 'European Central Bank', 'upload the same file again', 'left as it is'],
		['es', 'Banco Central Europeo', 'suba el mismo', 'se deja como está'],
		['fr', 'Banque centrale européenne', 'envoyez de nouveau le même', 'reste telle quelle'],
	])('%s: names the rate source, says to upload the file again, and that an edited value is kept', (lang, source, again, kept) => {
		const text = kraken(lang).replace(/\\n\s*/g, ' ');
		expect(text).toContain(source);
		expect(text).toContain(again);
		expect(text).toContain(kept);
	});

	it('the changelog says plainly what was stored wrong and how to correct it', () => {
		const changelog = readFileSync(path.resolve(__dirname, '../../src/pages/changelog.astro'), 'utf8');
		expect(changelog).toContain('a purchase for 1,000 euros was recorded as $1,000');
		expect(changelog).toContain('upload the same Kraken file again');
		expect(changelog).toContain('Privacy Policy version 1.16 and User Agreement version 1.16 are in effect');
	});

	it('v1.17: the policy says a record, not only a trade, and the changelog says why', () => {
		for (const lang of ['en', 'es', 'fr'] as const) {
			expect(policy[lang].body).not.toMatch(/a trade paid in a currency|una operación pagada en una moneda|une opération payée dans une devise/);
		}
		const changelog = readFileSync(path.resolve(__dirname, '../../src/pages/changelog.astro'), 'utf8');
		const entry = changelog.split('Privacy Policy version 1.17 and User Agreement version 1.17 are in effect')[1]?.split('</article>')[0] ?? '';
		expect(entry).toContain('a record in a currency other than US dollars');
		expect(entry).toContain('rewards and transfers');
		expect(entry).toContain('What the bank receives is unchanged');
		expect(entry).not.toContain('—');
	});

	it('no em dash in the new text', () => {
		for (const lang of ['en', 'es', 'fr'] as const) expect(SENTENCE[lang]).not.toContain('—');
		const changelog = readFileSync(path.resolve(__dirname, '../../src/pages/changelog.astro'), 'utf8');
		const entry = changelog.split('The Kraken import stored trades paid in euros')[1].split('</article>')[0];
		expect(entry).not.toContain('—');
	});
});
