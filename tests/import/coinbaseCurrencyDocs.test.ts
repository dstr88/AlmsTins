import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as faqEn from '@/i18n/faq/en';
import * as faqEs from '@/i18n/faq/es';
import * as faqFr from '@/i18n/faq/fr';

/**
 * What the documents say about Coinbase files in a currency other than the US dollar: the FAQ
 * answer in each language, the changelog, and the workflow that starts the one-time pass.
 */

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

describe('the Coinbase currency FAQ answer', () => {
	const answers = { en: faqEn, es: faqEs, fr: faqFr } as Record<string, Record<string, unknown>>;
	const answer = (lang: string): string => {
		const found = JSON.stringify(Object.values(answers[lang])).split('faq-coinbase-currency')[1] ?? '';
		return found.split('"id":')[0].replace(/\\n\s*/g, ' ');
	};

	it.each([
		['en', 'European Central Bank', 'upload the same file again', 'left as it is', 'missing price'],
		['es', 'Banco Central Europeo', 'suba el mismo archivo otra vez', 'se deja como está', 'precio que falta'],
		['fr', 'Banque centrale européenne', 'envoyez de nouveau le même fichier', 'reste telle quelle', 'prix manquant'],
	])('%s: names the rate source, the missing price, the second upload, and that an edited value is kept', (lang, source, again, kept, missing) => {
		const text = answer(lang);
		expect(text).toContain(source);
		expect(text).toContain(again);
		expect(text).toContain(kept);
		expect(text).toContain(missing);
		expect(text).not.toContain('—');
	});

	it('each language has the entry once, right after the Kraken export answer', () => {
		for (const lang of ['en', 'es', 'fr']) {
			const ids = [...read(`src/i18n/faq/${lang}.ts`).matchAll(/id: "(faq-[a-z0-9-]+)"/g)].map((m) => m[1]);
			expect(ids.filter((id) => id === 'faq-coinbase-currency')).toHaveLength(1);
			expect(ids[ids.indexOf('faq-kraken-export') + 1]).toBe('faq-coinbase-currency');
		}
	});
});

describe('the changelog', () => {
	const entry = read('src/pages/changelog.astro').split('The Coinbase import read every file as if it were in US dollars')[1]?.split('</article>')[0] ?? '';

	it('says plainly what was stored wrong and how to correct it', () => {
		expect(entry).toContain('1,000 euros was recorded as $1,000');
		expect(entry).toContain('the row was stored with no value');
		expect(entry).toContain('upload the same Coinbase file again');
		expect(entry).toContain("European Central Bank's reference rate");
		expect(entry).not.toContain('—');
	});

	it('does not claim stored rows were corrected for anyone: the one-time pass has not been run', () => {
		expect(entry).not.toMatch(/have been corrected|were corrected automatically|we corrected/i);
	});
});

describe('the workflow that starts the one-time pass', () => {
	const workflow = read('.github/workflows/correct-coinbase-values.yml');

	it('runs by hand only and counts unless told to correct', () => {
		expect(workflow).toContain('workflow_dispatch:');
		expect(workflow).not.toMatch(/^\s*schedule:/m);
		expect(workflow).toMatch(/apply:[\s\S]*?default: false/);
		expect(workflow).toContain('if [ "$APPLY" = "true" ]; then');
	});

	it('sends the secret in a header, never in the address, and prints numbers and true/false only', () => {
		expect(workflow).toContain('-H "x-cron-secret: $CRON_SECRET"');
		expect(workflow).not.toContain('secret=$CRON_SECRET');
		expect(workflow).toContain('select(.value | type == "number" or type == "boolean")');
	});
});
