import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as policy from '../../src/i18n/privacyPolicy';
import * as terms from '../../src/i18n/termsOfService';

/**
 * Privacy Policy v1.18 (Dec 9, 2026), Section 3.1 and its cross-references in Sections 2, 3.3
 * and 4: someone who only holds a receivable's ID sees a public view, not the whole record.
 * The rule itself is src/lib/receivables/publicView.ts (tests/receivables/publicView.test.ts);
 * this file holds the policy to it in English, Spanish and French.
 */

const bodies = { en: policy.en.body, es: policy.es.body, fr: policy.fr.body } as const;
const source = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');

describe('Privacy Policy v1.18: the public view of a receivables record', () => {
	it('no language still says the whole record, or the payment instructions, go to anyone holding the ID', () => {
		expect(bodies.en).not.toContain('can view that record without an account, including names, amounts, payment instructions');
		expect(bodies.en).not.toContain('shown to anyone holding its ID');
		expect(bodies.en).not.toContain('show a receivables record to anyone holding its ID');
		expect(bodies.es).not.toContain('incluidos los nombres, los montos, las instrucciones de pago');
		expect(bodies.es).not.toContain('se muestra a cualquier persona que tenga su ID');
		expect(bodies.fr).not.toContain('y compris les noms, les montants, les instructions de paiement');
		expect(bodies.fr).not.toContain('montré à toute personne détenant son identifiant');
	});

	it('Section 3.1 says what the public view holds, what it leaves out, and who sees the rest', () => {
		expect(bodies.en).toContain("Anyone who has a receivable's ID can see a public view of that record without an account:");
		expect(bodies.en).toContain('The public view leaves out the payment instructions, the description of goods or services, the invoice and delivery dates, the payment terms, any fields you added, the attached files, and the name, role and initials of a person who answered a request link.');
		expect(bodies.en).toContain('The account that recorded the receivable, and an account with a claim on it, also see those details and names.');
		expect(bodies.en).toContain('An account that sent a request link also sees the name, role and initials on the answer to it.');
		expect(bodies.es).toContain('Una cuenta que envió un enlace de solicitud también ve el nombre, el cargo y las iniciales en la respuesta a ese enlace.');
		expect(bodies.fr).toContain('Un compte qui a envoyé un lien de demande voit aussi le nom, la fonction et les initiales figurant dans la réponse à ce lien.');
		expect(bodies.en).toContain('appear in the public view as typed.');
		expect(bodies.es).toContain('una vista pública de ese registro:');
		expect(bodies.es).toContain('La vista pública no incluye las instrucciones de pago,');
		expect(bodies.es).toContain('ni el nombre, el cargo y las iniciales de la persona que respondió a un enlace de solicitud.');
		expect(bodies.fr).toContain('une vue publique de cette fiche :');
		expect(bodies.fr).toContain('La vue publique ne comprend pas les instructions de paiement,');
		expect(bodies.fr).toContain("ni le nom, la fonction et les initiales de la personne qui a répondu à un lien de demande.");
	});

	it('the payment-instructions field (Section 3.3) names the only accounts that see it', () => {
		expect(bodies.en).toContain('is stored with that record and shown only to the account that recorded the receivable and to an account with a claim on it (Section 3.1).');
		expect(bodies.es).toContain('se muestra solo a la cuenta que registró la cuenta por cobrar y a una cuenta que tenga una reclamación sobre ella (Sección 3.1).');
		expect(bodies.fr).toContain('montré uniquement au compte qui a enregistré la créance et à un compte qui détient une revendication sur celle-ci (Section 3.1).');
	});

	it('Sections 2 and 4 speak of the public view', () => {
		expect(bodies.en).toContain("of which anyone holding a receivable's ID can see a public view (Section 3.1)");
		expect(bodies.en).toContain('show the public view of a receivables record to anyone holding its ID (Section 3.1).');
		expect(bodies.es).toContain('puede ver una vista pública (Sección 3.1)');
		expect(bodies.es).toContain('mostrar la vista pública de un registro de cuentas por cobrar');
		expect(bodies.fr).toContain('peut consulter une vue publique (Section 3.1)');
		expect(bodies.fr).toContain("montrer la vue publique d'une fiche de créance");
	});

	it('both documents are version 1.18, in effect December 9, 2026', () => {
		for (const doc of [policy, terms]) {
			expect(doc.en.body).toMatch(/December 9, 2026 &nbsp;(?:&middot;|·)&nbsp; <strong>Version:<\/strong> 1\.18/);
			expect(doc.es.body).toMatch(/9 de diciembre de 2026 &nbsp;(?:&middot;|·)&nbsp; <strong>Versión:<\/strong> 1\.18/);
			expect(doc.fr.body).toMatch(/9 décembre 2026 &nbsp;(?:&middot;|·)&nbsp; <strong>Version :<\/strong> 1\.18/);
		}
	});

	it('the site changelog says what changed', () => {
		const entry = source('src/pages/changelog.astro').split('Privacy Policy version 1.18 and User Agreement version 1.18 are in effect')[1]?.split('</article>')[0] ?? '';
		expect(entry).toContain('section 3.1');
		expect(entry).toContain('a public view');
		expect(entry).toContain("The User Agreement's wording is unchanged.");
	});

	it('the policy lists nothing the rule does not do: every left-out field is one the rule drops', () => {
		const rule = source('src/lib/receivables/publicView.ts');
		expect(rule).toContain("const KEPT_DETAILS = ['buyerRef', 'transportDoc'] as const;");
		expect(rule).toContain("if ('terms' in s) out.terms = null;");
		expect(rule).toContain('affirmedBy: null');
	});
});
