/**
 * User Agreement and Privacy Policy v1.30 (Dec 19, 2026): B.5.7 and B.8.4 say who keeps a website, what
 * controls it and how it moves (src/lib/websiteGuard); Sections 4, 5 and 11 say what is emailed and
 * what is kept. The English is the wording the owner approved, word for word. The numbers it states
 * are the ones the code uses.
 */
import { describe, it, expect } from 'vitest';
import * as policy from '../../src/i18n/privacyPolicy';
import * as terms from '../../src/i18n/termsOfService';
import { MOVE_DAYS } from '../../src/lib/websiteGuard/rules';

const LANGS = ['en', 'es', 'fr'] as const;
const between = (body: string, from: string, to: string) => {
	const start = body.indexOf(from);
	const end = body.indexOf(to, start);
	expect(start, from).toBeGreaterThan(-1);
	expect(end, to).toBeGreaterThan(start);
	return body.slice(start, end);
};
const expectAll = (text: string, lines: readonly string[]) => { for (const line of lines) expect(text).toContain(line); };

describe('v1.30: the User Agreement on one account per website', () => {
	it.each(LANGS)('%s: B.5.7 says who keeps a website, what controls it, and how it moves', (lang) => {
		const want = {
			en: [
				'Only one account at a time can prove a website, and that covers the names under it, such as pay.shop.com once shop.com is proven. To prove a website you name a control wallet, pass the satoshi test from it, and give two email addresses at a different domain.',
				'You may add a second control wallet at any time by proving control over both; both are then needed for any change.',
				'To move a website to another account, you must show ownership of its control wallet, or of both if you named two, by sending a small amount of crypto from the wallet to yourself. You must also confirm from one of those email addresses or show that you control the website. The move takes 14 days, and you can cancel it by showing ownership of the control wallet again.',
				"Keep that wallet's recovery phrase safe: we cannot replace it.",
				'If you delete your account, the website stays locked until its control wallet releases it. We make no exceptions, including for a death, a sale, a merger or a bankruptcy.',
				'We tell neither account who the other is.',
			],
			es: [
				'Solo una cuenta a la vez puede demostrar un sitio web', 'nombra una billetera de control, supera la prueba del satoshi desde ella y da dos direcciones de correo en un dominio distinto',
				'El traslado tarda 14 días', 'También debe confirmarlo desde una de esas direcciones de correo o demostrar que controla el sitio web',
				'Si elimina su cuenta, el sitio web queda bloqueado hasta que su billetera de control lo libere. No hacemos excepciones',
			],
			fr: [
				'Un seul compte à la fois peut prouver un site web', "vous désignez un portefeuille de contrôle, réussissez le test du satoshi depuis celui-ci et donnez deux adresses e-mail d'un autre domaine",
				'Le transfert prend 14 jours', "Vous devez aussi confirmer depuis l'une de ces adresses e-mail ou démontrer que vous contrôlez le site web",
				"Si vous supprimez votre compte, le site web reste verrouillé jusqu'à ce que son portefeuille de contrôle le libère. Nous ne faisons aucune exception",
			],
		} as const;
		const section = between(terms[lang].body, '<strong>B.5.7 ', '<strong>B.5.8 ');
		expectAll(section, want[lang]);
		// Every wait it states is the one the code keeps.
		expect([...section.matchAll(/(\d+) (?:days|días|jours)/g)].map((m) => m[1])).toEqual([String(MOVE_DAYS), String(MOVE_DAYS)]);
	});
	it.each(LANGS)('%s: B.8.4 says the same rule covers an Entity', (lang) => {
		expect(between(terms[lang].body, '<strong>B.8.4 ', '<strong>B.8.5 ')).toContain('B.5.7');
	});
	it.each(LANGS)('%s: nothing is left of the earlier draft', (lang) => {
		for (const text of [
			between(terms[lang].body, '<strong>B.5.7 ', '<strong>B.5.8 '), between(terms[lang].body, '<strong>B.8.4 ', '<strong>B.8.5 '),
			between(policy[lang].body, '<h2>4. ', '<h2>6. '), between(policy[lang].body, '<h2>11. ', '<h2>12. '),
		]) {
			expect(text).not.toMatch(/on hold|en espera|mise en attente|seven days|siete días|sept jours/);
		}
	});
});

describe('v1.30: the Privacy Policy on the emails and what is kept', () => {
	it.each(LANGS)('%s: both documents say the second email address can stop its emails', (lang) => {
		const want = {
			en: 'The one exception is the second email address: whoever reads it can stop them with the link in any of these emails. We then remove that address from the website and email you, so you can name another.',
			es: 'La única excepción es la segunda dirección de correo: quien la lea puede detenerlos con el enlace que lleva cada uno de estos correos.',
			fr: 'La seule exception est la seconde adresse e-mail : la personne qui la lit peut les arrêter avec le lien présent dans chacun de ces e-mails.',
		} as const;
		expect(between(policy[lang].body, '<h2>4. ', '<h2>5. ')).toContain(want[lang]);
		expect(terms[lang].body).toContain(want[lang]);
	});
	it.each(LANGS)('%s: Section 4 names the emails and says they cannot be turned off', (lang) => {
		const want = {
			en: ['Email you about websites you prove in Almstins Verify: when another account tries to prove one, when a move or a change of control wallet or email address is asked for, finished or canceled, and when your code is missing. These emails cannot be turned off.'],
			es: ['Enviarle correos sobre los sitios web que usted demuestra en Almstins Verify', 'Estos correos no se pueden desactivar.'],
			fr: ['Vous envoyer des e-mails au sujet des sites web que vous prouvez dans Almstins Verify', 'Ces e-mails ne peuvent pas être désactivés.'],
		} as const;
		expectAll(between(policy[lang].body, '<h2>4. ', '<h2>5. '), want[lang]);
	});
	it.each([['5', '6'], ['11', '12']])('Section %s says what is kept, also after the account is deleted', (from, to) => {
		const want = {
			en: [
				'For a website you prove, we keep its control wallet address and a second email address. We do not show the control wallet publicly, and we use the second email address only for emails about that website. If it belongs to someone else, we ask them first, and they can ask us to stop at any time.',
				"If you delete your account, we delete the second email address and keep only the website's name and a one-way fingerprint of the control wallet address, so nobody else can prove the website. We keep them until the control wallet releases it.",
			],
			es: ['conservamos la dirección de su billetera de control y una segunda dirección de correo', 'Si elimina su cuenta, borramos la segunda dirección de correo'],
			fr: ["nous conservons l'adresse de son portefeuille de contrôle et une seconde adresse e-mail", 'Si vous supprimez votre compte, nous supprimons la seconde adresse e-mail'],
		} as const;
		for (const lang of LANGS) expectAll(between(policy[lang].body, `<h2>${from}. `, `<h2>${to}. `), want[lang]);
	});
});
