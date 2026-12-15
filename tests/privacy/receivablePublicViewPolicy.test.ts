import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as policy from '../../src/i18n/privacyPolicy';
import * as terms from '../../src/i18n/termsOfService';

/**
 * Privacy Policy v1.18 (Dec 9, 2026), Section 3.1 and its cross-references in Sections 2, 3.3
 * and 4: someone who only holds a receivable's ID sees a public view, not the whole record.
 * v1.19 (the same day) adds an accepted offer's charge and repayment wording to what the public
 * view leaves out, and the User Agreement's B.10.11 describes the public view.
 * The rule itself is src/lib/receivables/publicView.ts (tests/receivables/publicView.test.ts);
 * this file holds the policy to it in English, Spanish and French.
 */

const bodies = { en: policy.en.body, es: policy.es.body, fr: policy.fr.body } as const;
const source = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');

describe('Privacy Policy v1.18 and v1.19: the public view of a receivables record', () => {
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
		expect(bodies.en).toContain('The public view leaves out the payment instructions, the description of goods or services, the invoice and delivery dates, the payment terms, any fields you added, the charge and repayment wording of a financing offer the client accepted, the attached files, and the name, role and initials of a person who answered a request link.');
		// v1.25: a claimant no longer sees the payment instructions; only the account that recorded the receivable does.
		expect(bodies.en).toContain('The account that recorded the receivable also sees those details and names. An account with a claim on it sees them too, except the payment instructions, which only the account that recorded the receivable sees.');
		expect(bodies.en).toContain('An account that sent a request link also sees the whole answer to it, including the name, role and initials.');
		expect(bodies.es).toContain('Una cuenta que envió un enlace de solicitud también ve completa la respuesta a ese enlace, incluidos el nombre, el cargo y las iniciales.');
		expect(bodies.es).toContain('el cargo cobrado y la forma de reembolso de una oferta de financiación que el cliente aceptó,');
		expect(bodies.fr).toContain('Un compte qui a envoyé un lien de demande voit aussi la réponse entière à ce lien, y compris le nom, la fonction et les initiales.');
		expect(bodies.fr).toContain("les frais et les modalités de remboursement d'une offre de financement que le client a acceptée,");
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

	it('both documents are at the version in effect, 1.25 from December 15, 2026 (v1.25 changes who sees the payment instructions and how an ID is made)', () => {
		for (const doc of [policy, terms]) {
			expect(doc.en.body).toMatch(/December 15, 2026 &nbsp;(?:&middot;|·)&nbsp; <strong>Version:<\/strong> 1\.25/);
			expect(doc.es.body).toMatch(/15 de diciembre de 2026 &nbsp;(?:&middot;|·)&nbsp; <strong>Versión:<\/strong> 1\.25/);
			expect(doc.fr.body).toMatch(/15 décembre 2026 &nbsp;(?:&middot;|·)&nbsp; <strong>Version :<\/strong> 1\.25/);
		}
	});

	it('the site changelog says what changed', () => {
		const entry = source('src/pages/changelog.astro').split('Privacy Policy version 1.18 and User Agreement version 1.18 are in effect')[1]?.split('</article>')[0] ?? '';
		expect(entry).toContain('section 3.1');
		expect(entry).toContain('a public view');
		expect(entry).toContain("The User Agreement's wording is unchanged.");
	});

	it('User Agreement B.10.11 (v1.19) describes the public view and no longer says "nothing about who you or your client are"', () => {
		const t = { en: terms.en.body, es: terms.es.body, fr: terms.fr.body };
		expect(t.en).not.toContain('nothing about who you or your client are');
		expect(t.es).not.toContain('nada sobre quién es usted ni su cliente');
		expect(t.fr).not.toContain('rien sur qui vous êtes ni sur votre client');
		expect(t.en).toContain('Another financier who checks sees the public view of the record: the names on it as they were typed, what is claimed against the receivable and its remaining headroom. Almstins does not verify those names and never says who anyone is. The public view leaves out the payment instructions, other contract details, the charge of an accepted offer and the names of the people who answered; a financier with a claim on the receivable also sees those details, except the payment instructions, which only the account that recorded it sees; the Privacy Policy (Section 3.1) says what the public view holds and who sees the rest.');
		expect(t.es).toContain('Otro financiador que consulta ve la vista pública del registro: los nombres que figuran en él tal como se escribieron, lo reclamado contra la cuenta por cobrar y su margen restante. Almstins no verifica esos nombres y nunca dice quién es nadie. La vista pública no incluye las instrucciones de pago, otros datos del contrato, el cargo de una oferta aceptada ni los nombres de las personas que respondieron; un financiador con un reclamo sobre la cuenta por cobrar también ve esos datos, salvo las instrucciones de pago, que solo ve la cuenta que la registró; la Política de Privacidad (Sección 3.1) indica qué contiene la vista pública y quién ve el resto.');
		expect(t.fr).toContain("Un autre financeur qui consulte voit la vue publique du registre : les noms qui y figurent tels qu'ils ont été saisis, ce qui est revendiqué sur la créance et sa marge restante. Almstins ne vérifie pas ces noms et ne dit jamais qui est qui. La vue publique ne comprend pas les instructions de paiement, les autres détails du contrat, les frais d'une offre acceptée ni les noms des personnes qui ont répondu ; un financeur qui détient une revendication sur la créance voit aussi ces détails, sauf les instructions de paiement, que seul le compte qui l'a enregistrée voit ; la Politique de Confidentialité (Section 3.1) indique ce que contient la vue publique et qui voit le reste.");
		// The rest of B.10.11 is as it was.
		expect(t.en).toContain('<strong>B.10.11 Who can see a Record.</strong> A Receivable ID made from December 15, 2026 has a random part, so it cannot be worked out from the invoice details (an older one can, by someone who knows those details exactly), and holding it is the permission to look: anyone you give it to can check the receivable, without an account and without asking you. Another financier who checks sees the public view');
		expect(t.en).toContain('says what the public view holds and who sees the rest. Giving out a Receivable ID is your choice (P.4(c)). Any signed-in account that holds an ID can look the receivable up; there is no list of authorized financiers.');
	});

	it('the site changelog says what v1.19 changed in each document', () => {
		const entry = source('src/pages/changelog.astro').split('Privacy Policy version 1.19 and User Agreement version 1.19 are in effect')[1]?.split('</article>')[0] ?? '';
		expect(entry).toContain('section B.10.11');
		expect(entry).toContain('nothing about who you or your client are');
		expect(entry).toContain('section 3.1');
		expect(entry).toContain('charge and repayment wording');
	});

	it('the rule drops an accepted offer\'s charge and repayment wording, as the policy says', () => {
		const rule = source('src/lib/receivables/publicView.ts');
		expect(rule).toContain("statement.indexOf('. Charge: ') + 1, statement.indexOf(' Terms: '), statement.indexOf(' Repayment: ')");
	});

	it('the policy lists nothing the rule does not do: every left-out field is one the rule drops', () => {
		const rule = source('src/lib/receivables/publicView.ts');
		expect(rule).toContain("const KEPT_DETAILS = ['buyerRef', 'transportDoc'] as const;");
		expect(rule).toContain("if ('terms' in s) out.terms = null;");
		expect(rule).toContain('affirmedBy: null');
	});
});
