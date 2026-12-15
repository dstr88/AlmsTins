/**
 * User Agreement and Privacy Policy v1.26 (Dec 16, 2026): B.10.5 and Section 3.1 say what adding a
 * transport document number later does (receivablesRegistry.ts addTransportDocLater): once, by the
 * account that recorded the receivable, as a separate signed entry, with the comparison run again.
 * The website pages that describe it say the same, and nothing says it blocks or prevents anything.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as policy from '../../src/i18n/privacyPolicy';
import * as terms from '../../src/i18n/termsOfService';

const source = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');
const b105 = (body: string) => body.slice(body.indexOf('<strong>B.10.5 '), body.indexOf('<strong>B.10.6 '));

describe('v1.26: B.10.5, a transport document number added later', () => {
	it('says who adds it, that it happens once, that "none" is final and that the first record stays, in every language', () => {
		const want = {
			en: ['Only the account that recorded the receivable can add the number, and only once', 'The answer "none" is final', 'the record as first signed stays unchanged', 'how long it has been missing'],
			es: ['Solo la cuenta que registró la cuenta por cobrar puede añadir el número, y una sola vez', 'La respuesta "ninguno" es definitiva', 'tal como se firmó al principio no cambia', 'cuánto tiempo lleva faltando'],
			fr: ['Seul le compte qui a enregistré la créance peut ajouter le numéro, et une seule fois', 'La réponse « aucun » est définitive', "tel qu'il a été signé au départ ne change pas", 'depuis combien de temps il manque'],
		} as const;
		for (const lang of ['en', 'es', 'fr'] as const) for (const line of want[lang]) expect(b105(terms[lang].body), `${lang}: ${line}`).toContain(line);
	});
	it('the code does it: an owner-only add, and one row per receivable', () => {
		const registry = source('src/lib/receivablesRegistry.ts');
		expect(registry).toContain("if (!rcv || rcv.tenant_id !== tenantId) return refuse('not_found', TRANSPORT_DOC_ADD_NOT_FOUND);");
		expect(source('src/lib/receivables/schema.ts')).toContain('CREATE UNIQUE INDEX IF NOT EXISTS receivable_transport_doc_events_rcv ON receivable_transport_doc_events (receivable_id)');
	});
});

describe('v1.26: Section 3.1 says what the entry holds and who sees it', () => {
	it('in every language', () => {
		expect(policy.en.body).toContain('the account that recorded the receivable can add the number later, once. It is kept the same way, in a separate signed and dated entry, and anyone holding the ID sees that a number was added, its type, and the date.');
		expect(policy.es.body).toContain('cualquier persona que tenga el ID ve que se añadió un número, su tipo y la fecha.');
		expect(policy.fr.body).toContain("toute personne détenant l'identifiant voit qu'un numéro a été ajouté, son type et la date.");
	});
});

describe('the website pages that describe it', () => {
	it('the FAQ answers it for lenders and for clients', () => {
		const faq = source('src/pages/verify/faq.astro');
		const client = faq.slice(faq.indexOf('const CLIENT_FAQ'));
		expect(faq.slice(0, faq.indexOf('const FUNDER_FAQ'))).toContain('How do I add the number?');
		expect(client).toContain('I recorded an invoice before I had the shipping papers. Can I add the number?');
		expect(client).toContain('On a receivable your financier recorded, your financier adds the number.');
	});
	it('the guide, the run sheet, the glossary and the changelogs cover it', () => {
		for (const f of ['src/pages/verify/guide.astro', 'src/pages/verify/runsheet.astro', 'src/lib/verifyTerms.ts', 'src/pages/verify/changelog.astro', 'src/pages/changelog.astro']) {
			expect(source(f), f).toMatch(/transport document number|add the number/i);
			expect(source(f), f).toMatch(/not known yet/i);
		}
	});
});
