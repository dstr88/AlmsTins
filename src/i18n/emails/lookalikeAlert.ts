// The email about look-alike addresses that turned up in a wallet's history, and the one about its
// switch. For the address book in EN · ES · FR; for Agentics in English, like all its emails.
// Sent by src/lib/lookalikeAlerts/server/mail.ts.
//
// The look-alike's address is never in it: an email is a place people copy from. Nothing is called
// safe, and the Agentics email names no contact, like its other emails.

import type { Lang } from '@/lib/i18n/locale';
import type { LookalikeAbout, LookalikeScope } from '@/lib/lookalikeAlerts/rules';
import type { LogLine } from '@/lib/settingChanges/server/store';

export interface RenderedEmail { subject: string; text: string }

const join = (...lines: string[]): string => lines.join('\n');
const utc = (iso: string): string => `${iso.slice(0, 16).replace('T', ' ')} UTC`;
/** The most look-alikes an email lists one by one. */
const LISTED = 10;

interface Words {
	subjectSent: string;
	subjectOne: (contact: string | null) => string;
	subjectMany: (n: number) => string;
	sent: (n: number) => string;
	intro: (n: number) => string;
	line: (contact: string | null, place: string, when: string) => string;
	lineSent: string;
	more: (n: number) => string;
	what: string;
	todo: string;
	where: string;
	off: string;
	changeSubject: string;
	changeIntro: (by: string | null, when: string) => string;
	turned: (on: boolean) => string;
	changeOutro: (page: string) => string;
}

const en: Words = {
	subjectSent: '⚠️ Money was sent to a look-alike address',
	subjectOne: (c) => (c ? `⚠️ A look-alike of "${c}" is in your history` : '⚠️ A look-alike of an address you paid is in your history'),
	subjectMany: (n) => `⚠️ ${n} look-alike addresses are in your history`,
	sent: (n) => `${n === 1 ? 'You sent money to an address that only looks like one you know.' : `You sent money to ${n} addresses that only look like ones you know.`} The first and last characters match, and the ones in the middle don't. Open the Danger zone and compare them before you send anything else.`,
	intro: (n) => (n === 1 ? 'An address made to look like one you use turned up in your wallet:' : `${n} addresses made to look like ones you use turned up in your wallets:`),
	line: (c, place, when) => `  • ${c ? `It looks like "${c}"` : 'It looks like an address you sent money to'}. In ${place}, ${when}.`,
	lineSent: ' You sent money to it.',
	more: (n) => `  • and ${n} more`,
	what: 'Someone sends you a tiny or fake transfer from such an address, hoping you copy it from your history the next time you pay.',
	todo: 'Copy addresses from your address book, not from your history, and compare the whole address with the one you were given.',
	where: 'The address itself is not in this email, so nobody can copy it from here. You can see it in the Danger zone, beside the one it imitates:',
	off: 'You can turn these emails off on the Alerts page:',
	changeSubject: 'The look-alike address email was changed',
	changeIntro: (by, when) => `${by ? `The sign-in ${by}` : 'A sign-in we could not name'} made this change on ${when}:`,
	turned: (on) => `The email about look-alike addresses was turned ${on ? 'on' : 'off'}.`,
	changeOutro: (page) => join('If this was you, there is nothing to do. This email goes out for every change and can\'t be turned off.', '',
		"If it wasn't you, someone else can use your sign-in. Change the password of the email, Google or GitHub account you sign in with, then set it back here:", page, '', 'Need help? Write to support@almstins.com.'),
};

const es: Words = {
	subjectSent: '⚠️ Se envió dinero a una dirección parecida',
	subjectOne: (c) => (c ? `⚠️ Hay una imitación de "${c}" en tu historial` : '⚠️ Hay una imitación de una dirección a la que pagaste en tu historial'),
	subjectMany: (n) => `⚠️ Hay ${n} direcciones parecidas en tu historial`,
	sent: (n) => `${n === 1 ? 'Enviaste dinero a una dirección que solo se parece a una que conoces.' : `Enviaste dinero a ${n} direcciones que solo se parecen a otras que conoces.`} Coinciden los primeros y los últimos caracteres, y los del medio no. Abre la Zona de peligro y compáralas antes de enviar nada más.`,
	intro: (n) => (n === 1 ? 'Una dirección hecha para parecerse a una que usas apareció en tu billetera:' : `${n} direcciones hechas para parecerse a otras que usas aparecieron en tus billeteras:`),
	line: (c, place, when) => `  • ${c ? `Se parece a "${c}"` : 'Se parece a una dirección a la que enviaste dinero'}. En ${place}, ${when}.`,
	lineSent: ' Le enviaste dinero.',
	more: (n) => `  • y ${n} más`,
	what: 'Alguien te envía una transferencia mínima o falsa desde una dirección así, con la esperanza de que la copies de tu historial la próxima vez que pagues.',
	todo: 'Copia las direcciones de tu Address Book, no de tu historial, y compara la dirección completa con la que te dieron.',
	where: 'La dirección no está en este correo, para que nadie la copie de aquí. Puedes verla en la Zona de peligro, junto a la que imita:',
	off: 'Puedes desactivar estos correos en la página Alertas:',
	changeSubject: 'Cambió el correo sobre direcciones parecidas',
	changeIntro: (by, when) => `${by ? `La cuenta ${by}` : 'Una cuenta que no pudimos identificar'} hizo este cambio el ${when}:`,
	turned: (on) => `Se ${on ? 'activó' : 'desactivó'} el correo sobre direcciones parecidas.`,
	changeOutro: (page) => join('Si fuiste tú, no hace falta hacer nada. Este correo se envía con cada cambio y no se puede desactivar.', '',
		'Si no fuiste tú, otra persona puede usar tu inicio de sesión. Cambia la contraseña del correo o de la cuenta de Google o GitHub con la que entras, y vuelve a ponerlo como estaba aquí:', page, '', '¿Necesitas ayuda? Escribe a support@almstins.com.'),
};

const fr: Words = {
	subjectSent: '⚠️ De l’argent a été envoyé à une adresse ressemblante',
	subjectOne: (c) => (c ? `⚠️ Une imitation de « ${c} » est dans votre historique` : '⚠️ Une imitation d’une adresse que vous avez payée est dans votre historique'),
	subjectMany: (n) => `⚠️ ${n} adresses ressemblantes sont dans votre historique`,
	sent: (n) => `${n === 1 ? 'Vous avez envoyé de l’argent à une adresse qui ressemble seulement à une que vous connaissez.' : `Vous avez envoyé de l’argent à ${n} adresses qui ressemblent seulement à d’autres que vous connaissez.`} Les premiers et les derniers caractères sont les mêmes, pas ceux du milieu. Ouvrez la Zone de danger et comparez-les avant tout autre envoi.`,
	intro: (n) => (n === 1 ? 'Une adresse faite pour ressembler à une que vous utilisez est apparue dans votre portefeuille :' : `${n} adresses faites pour ressembler à d’autres que vous utilisez sont apparues dans vos portefeuilles :`),
	line: (c, place, when) => `  • ${c ? `Elle ressemble à « ${c} »` : 'Elle ressemble à une adresse à laquelle vous avez envoyé de l’argent'}. Dans ${place}, ${when}.`,
	lineSent: ' Vous lui avez envoyé de l’argent.',
	more: (n) => `  • et ${n} de plus`,
	what: 'Quelqu’un vous envoie un transfert infime ou faux depuis une telle adresse, en espérant que vous la copiiez depuis votre historique au prochain paiement.',
	todo: 'Copiez les adresses depuis votre Address Book, pas depuis votre historique, et comparez l’adresse entière avec celle qu’on vous a donnée.',
	where: 'L’adresse n’est pas dans cet e-mail, pour que personne ne la copie d’ici. Vous la verrez dans la Zone de danger, à côté de celle qu’elle imite :',
	off: 'Vous pouvez désactiver ces e-mails sur la page Alertes :',
	changeSubject: 'L’e-mail sur les adresses ressemblantes a été modifié',
	changeIntro: (by, when) => `${by ? `Le compte ${by}` : 'Un compte que nous n’avons pas pu nommer'} a fait cette modification le ${when} :`,
	turned: (on) => `L’e-mail sur les adresses ressemblantes a été ${on ? 'activé' : 'désactivé'}.`,
	changeOutro: (page) => join('Si c’est vous, il n’y a rien à faire. Cet e-mail part à chaque modification et ne peut pas être désactivé.', '',
		'Sinon, quelqu’un d’autre peut utiliser votre connexion. Changez le mot de passe de l’e-mail ou du compte Google ou GitHub avec lequel vous vous connectez, puis rétablissez-le ici :', page, '', 'Besoin d’aide ? Écrivez à support@almstins.com.'),
};

const MAP: Record<Lang, Words> = { en, es, fr };

/** The switch's own page, for each scope. */
const switchPage = (scope: LookalikeScope, appBase: string): string => (scope === 'book' ? `${appBase}/dashboard/alerts#lookalike-emails` : `${appBase}/dashboard/agentics/reports`);

/** The address book's email: which contact each look-alike imitates, in which wallet, and when it came. */
export function renderBookLookalikes(about: readonly LookalikeAbout[], appBase: string, lang: Lang): RenderedEmail {
	const t = MAP[lang];
	const sent = about.filter((a) => a.moneySent);
	// The ones money went to come first, also in the list.
	const all = [...sent, ...about.filter((a) => !a.moneySent)];
	return {
		subject: sent.length ? t.subjectSent : all.length === 1 ? t.subjectOne(all[0].contact) : t.subjectMany(all.length),
		text: join(
			...(sent.length ? [t.sent(sent.length), ''] : []),
			t.intro(all.length),
			...all.slice(0, LISTED).map((a) => t.line(a.contact, a.place, utc(a.arrivedAt)) + (a.moneySent ? t.lineSent : '')),
			...(all.length > LISTED ? [t.more(all.length - LISTED)] : []),
			'', t.what, '', t.todo, '', t.where, `${appBase}/dashboard/wallets#ab-danger-title`, '', t.off, switchPage('book', appBase), '', '— Almstins',
		),
	};
}

/** The Agentics email: how many, and the agents' pages. No contact, no address and no agent's name. */
export function renderAgentLookalikes(about: readonly LookalikeAbout[], appBase: string): RenderedEmail {
	const n = about.length;
	const agents = [...new Set(about.map((a) => a.placeId))];
	const last = about.map((a) => a.arrivedAt).sort().at(-1)!;
	return {
		subject: `Almstins Agentics: ${n === 1 ? 'a look-alike address' : `${n} look-alike addresses`} turned up in an agent's wallet`,
		text: join(
			`${n === 1 ? 'An address that looks like one your agents know, and is a different one,' : `${n} addresses that look like ones your agents know, and are different ones,`} turned up in ${agents.length === 1 ? "an agent's wallet" : `the wallets of ${agents.length} agents`}. ${n === 1 ? 'It arrived' : 'The latest arrived'} ${utc(last)}.`, '',
			'This is how address poisoning starts: a tiny or fake transfer from a look-alike, so that the next payment copies the wrong address from the history. Your agent has not paid it.', '',
			'Make sure the agent takes addresses from its list, never from its history. A check of a look-alike is answered flagged.', '',
			`The address is not in this email. See the transfer on ${agents.length === 1 ? "the agent's page" : "each agent's page"}:`,
			...agents.slice(0, LISTED).map((id) => `${appBase}/dashboard/agentics/tins/${encodeURIComponent(id)}`), '',
			'You can turn this email off in the report email settings:', switchPage('agents', appBase), '', '— Almstins Agentics',
		),
	};
}

/** A switch's change in words, for the email and for the list under the switch. */
export const lookalikeChangeSentence = (l: Pick<LogLine, 'to'>, lang: Lang): string => MAP[lang].turned(l.to === 'on');

export function renderLookalikeChange(scope: LookalikeScope, a: { lines: readonly Pick<LogLine, 'to'>[]; by: string | null; when: string; appBase: string }, lang: Lang): RenderedEmail {
	const t = MAP[scope === 'agents' ? 'en' : lang];
	const name = scope === 'agents' ? 'Almstins Agentics' : 'Almstins';
	return {
		subject: scope === 'agents' ? `${name}: ${t.changeSubject.charAt(0).toLowerCase()}${t.changeSubject.slice(1)}` : t.changeSubject,
		text: join(t.changeIntro(a.by, a.when), '', ...a.lines.map((l) => `  • ${t.turned(l.to === 'on')}`), '', t.changeOutro(switchPage(scope, a.appBase)), '', `— ${name}`),
	};
}

/** Move with the wording (tests/messages/emailTemplateVersions.test.ts). */
export const LOOKALIKE_ALERT_TEMPLATE_VERSION = 'lookalike-alert/1';
export const AGENT_LOOKALIKE_ALERT_TEMPLATE_VERSION = 'agent-lookalike-alert/1';
export const LOOKALIKE_CHANGE_TEMPLATE_VERSION = 'lookalike-change/1';
