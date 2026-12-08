import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as faqEn from '@/i18n/faq/en';
import * as faqEs from '@/i18n/faq/es';
import * as faqFr from '@/i18n/faq/fr';

/**
 * What the documents say about the fees in a Kraken file: the Kraken export FAQ answer in each
 * language, and the changelog. They hold what the code does (src/lib/costs/): a fee is its own
 * record, the movement is left as the file wrote it, a fee with no price has no dollar value, and
 * a second upload of the same file adds the fees without storing anything twice.
 */

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

describe('the Kraken export FAQ answer', () => {
	const answers = { en: faqEn, es: faqEs, fr: faqFr } as Record<string, Record<string, unknown>>;
	const answer = (lang: string): string => {
		const found = JSON.stringify(Object.values(answers[lang])).split('faq-kraken-export')[1] ?? '';
		return found.split('"id":')[0].replace(/\\n\s*/g, ' ');
	};

	it.each([
		['en', 'keeps each fee as its own record', 'as the file wrote them', 'stores it with none', 'nothing is stored twice', 'Fee and Fee asset'],
		['es', 'guarda cada comisión como un registro propio', 'como los escribió el archivo', 'la guarda sin valor', 'nada se guarda dos veces', 'Comisión y Activo de la comisión'],
		['fr', 'garde chaque frais comme un enregistrement à part', 'tels que le fichier les a écrits', 'les enregistre sans valeur', "rien n'est enregistré deux fois", 'Frais et Actif des frais'],
	])('%s: a fee is its own record, the movement is unchanged, no price means no value, and a second upload adds the fees', (lang, own, unchanged, noValue, once, columns) => {
		const text = answer(lang);
		expect(text).toContain(own);
		expect(text).toContain(unchanged);
		expect(text).toContain(noValue);
		expect(text).toContain(once);
		expect(text).toContain(columns);
	});

	it('names the columns as the downloads name them', async () => {
		const { en, es, fr } = await import('@/i18n/historyExport');
		expect([en.file.columns.fee, en.file.columns.feeAsset]).toEqual(['Fee', 'Fee asset']);
		expect([es.file.columns.fee, es.file.columns.feeAsset]).toEqual(['Comisión', 'Activo de la comisión']);
		expect([fr.file.columns.fee, fr.file.columns.feeAsset]).toEqual(['Frais', 'Actif des frais']);
	});

	it('never says a fee is taken out of a movement', () => {
		for (const lang of ['en', 'es', 'fr']) {
			expect(answer(lang)).not.toMatch(/net of fee|after the fee|amount minus|menos la comisión|moins les frais/i);
		}
	});
});

describe('the changelog', () => {
	const entry = read('src/pages/changelog.astro').split('The Kraken import now keeps the fees in your file.')[1]?.split('</article>')[0] ?? '';

	it('says plainly what was wrong before and what a fee is now', () => {
		expect(entry).toContain('reading the fee column and dropping it');
		expect(entry).toContain('Each fee is now its own record');
		expect(entry).toContain('The movement itself keeps the amount and value the file gave');
		expect(entry).toContain('upload the same Kraken file again');
		expect(entry).toContain('nothing is stored twice');
		expect(entry).not.toContain('—');
	});

	it('says what is not done: a fee with no price in the file has no dollar value', () => {
		expect(entry).toContain('it is stored with none');
		expect(entry).toContain('Fill Missing Prices does not price fees yet');
	});

	it('does not claim stored files were updated for anyone', () => {
		expect(entry).not.toMatch(/have been added|were added automatically|we added/i);
	});
});
