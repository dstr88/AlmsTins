// Almstins Verify, page watching: the emails about a watched page, and the one about every change
// to its settings (EN · ES · FR). Sent by src/lib/pageWatching/server/mail.ts and
// src/lib/settingChanges/server/mail.ts.
//
// No email carries what was found on the page. Whoever changed the page wrote it, so it could be an
// address to copy by mistake or a link to press; the dashboard shows it as plain text instead.

import type { Lang } from '@/lib/i18n/locale';
import type { WatchNotice, WatchSwitch } from '@/lib/pageWatching/rules';
import type { LogLine } from '@/lib/settingChanges/server/store';
import type { WatchChange } from '@/lib/pageWatching/server/store';

export type { WatchChange };

export interface RenderedEmail { subject: string; text: string }

export interface WatchAlertArgs {
	notice: WatchNotice;
	/** The owner's label for the address or link, or its value. */
	name: string;
	url: string;
	appBase: string;
}

export interface WatchChangeArgs {
	lines: readonly Pick<LogLine<WatchChange>, 'change' | 'subject' | 'from' | 'to'>[];
	/** The sign-in that made the change; null when it isn't known. */
	by: string | null;
	/** Already written out, in UTC. */
	when: string;
	appBase: string;
}

/** How often, in words, from the stored minutes. */
export type EveryWords = Record<'15' | '60' | '360' | '1380', string>;

interface Words {
	alert: (a: WatchAlertArgs) => RenderedEmail;
	every: EveryWords;
	switchName: Record<WatchSwitch, string>;
	changeSubject: string;
	changeIntro: (by: string | null, when: string) => string;
	turned: (name: string, on: boolean) => string;
	watchOn: (name: string, page: string) => string;
	watchOff: (name: string, page: string) => string;
	page: (name: string, from: string, to: string) => string;
	everyChanged: (name: string, from: string, to: string) => string;
	changeOutro: (dashboard: string) => string;
}

const join = (...lines: string[]): string => lines.join('\n');
const SIGN = '— Almstins Verify';
const dash = (appBase: string) => `${appBase}/dashboard/verify`;

const en: Words = {
	alert: ({ notice, name, url, appBase }) => {
		const foot = ['', 'Open Verify:', dash(appBase), '', SIGN];
		if (notice.kind === 'right_again') {
			return {
				subject: `Your page shows the right address again: ${name}`,
				text: join(`The page you watch marks "${name}" again, and nothing that isn't on your list:`, url, '', 'This compares the marked address with your list. It says nothing else about the page.', ...foot),
			};
		}
		switch (notice.problem) {
			case 'changed': return {
				subject: `⚠️ The address on your page was changed: ${name}`,
				text: join(`The page you watch for "${name}" now marks an address or link that isn't on your list in Almstins:`, url, '',
					`We read the page twice before writing to you.`, '',
					`If you changed it yourself, add the new one to your list. If you didn't, somebody else may be able to edit your page. Take it down or fix it now, before a customer pays the wrong place, and then change the passwords to your website.`, '',
					`What we found is on your Verify dashboard. Don't copy it from the page.`, ...foot),
			};
			case 'missing': return {
				subject: `⚠️ Your address is no longer on your page: ${name}`,
				text: join(`We can't find "${name}" on the page you watch, or its mark is gone:`, url, '', `We looked again 15 minutes later and it still wasn't there.`, '',
					`If you changed the page, put the mark back with "Copy for my page", or stop watching. If you didn't, check who edited it.`, ...foot),
			};
			case 'unreachable': return {
				subject: `⚠️ We can't reach your page: ${name}`,
				text: join(`We haven't been able to open the page you watch for "${name}" for 24 hours:`, url, '', `While we can't read it, we can't tell whether the address on it is still yours.`, ...foot),
			};
			case 'too_large': return {
				subject: `⚠️ Your page is too long for us to read: ${name}`,
				text: join(`For 24 hours we could read only the start of the page you watch for "${name}", and the mark isn't in that part:`, url, '', `Move the marked address higher on the page, or watch a shorter page.`, ...foot),
			};
		}
	},
	every: { '15': 'every 15 minutes', '60': 'every hour', '360': 'every six hours', '1380': 'once a day' },
	switchName: { changed: 'The address was changed', missing: 'The address or its mark is gone', unreachable: 'The page can’t be reached' },
	changeSubject: 'Page watching was changed in your Verify account',
	changeIntro: (by, when) => `${by ? `The sign-in ${by}` : 'A sign-in we could not name'} changed page watching on ${when}:`,
	turned: (name, on) => `The email "${name}" was turned ${on ? 'on' : 'off'}.`,
	watchOn: (name, page) => `Watching was turned on for ${name}: ${page}`,
	watchOff: (name, page) => `Watching was turned off for ${name}: ${page}`,
	page: (name, from, to) => `The page watched for ${name} was changed from ${from} to ${to}`,
	everyChanged: (name, from, to) => `How often we read the page for ${name} was changed from ${from} to ${to}.`,
	changeOutro: (d) => join('If this was you, there is nothing to do. This email goes out for every change and can\'t be turned off.', '',
		"If it wasn't you, someone else can use your sign-in. Change the password of the email, Google or GitHub account you sign in with, then set page watching back:", d, '', 'Need help? Write to support@almstins.com.', '', SIGN),
};

const es: Words = {
	alert: ({ notice, name, url, appBase }) => {
		const foot = ['', 'Abre Verify:', dash(appBase), '', SIGN];
		if (notice.kind === 'right_again') {
			return {
				subject: `Tu página muestra otra vez la dirección correcta: ${name}`,
				text: join(`La página que vigilas vuelve a marcar "${name}", y nada que no esté en tu lista:`, url, '', 'Esto compara la dirección marcada con tu lista. No dice nada más sobre la página.', ...foot),
			};
		}
		switch (notice.problem) {
			case 'changed': return {
				subject: `⚠️ Cambiaron la dirección de tu página: ${name}`,
				text: join(`La página que vigilas para "${name}" ahora marca una dirección o un enlace que no está en tu lista de Almstins:`, url, '',
					`Leímos la página dos veces antes de escribirte.`, '',
					`Si lo cambiaste tú, agrega la nueva a tu lista. Si no fuiste tú, puede que otra persona pueda editar tu página. Quítala o corrígela ahora, antes de que un cliente pague al lugar equivocado, y después cambia las contraseñas de tu sitio web.`, '',
					`Lo que encontramos está en tu panel de Verify. No lo copies de la página.`, ...foot),
			};
			case 'missing': return {
				subject: `⚠️ Tu dirección ya no está en tu página: ${name}`,
				text: join(`No encontramos "${name}" en la página que vigilas, o falta su marca:`, url, '', `Volvimos a mirar 15 minutos después y seguía sin estar.`, '',
					`Si cambiaste la página, vuelve a poner la marca con "Copiar para mi página" o deja de vigilarla. Si no fuiste tú, averigua quién la editó.`, ...foot),
			};
			case 'unreachable': return {
				subject: `⚠️ No podemos abrir tu página: ${name}`,
				text: join(`Llevamos 24 horas sin poder abrir la página que vigilas para "${name}":`, url, '', `Mientras no podamos leerla, no sabemos si la dirección que muestra sigue siendo la tuya.`, ...foot),
			};
			case 'too_large': return {
				subject: `⚠️ Tu página es demasiado larga para leerla: ${name}`,
				text: join(`Durante 24 horas solo pudimos leer el principio de la página que vigilas para "${name}", y la marca no está en esa parte:`, url, '', `Pon la dirección marcada más arriba, o vigila una página más corta.`, ...foot),
			};
		}
	},
	every: { '15': 'cada 15 minutos', '60': 'cada hora', '360': 'cada seis horas', '1380': 'una vez al día' },
	switchName: { changed: 'Cambiaron la dirección', missing: 'Falta la dirección o su marca', unreachable: 'No se puede abrir la página' },
	changeSubject: 'Cambió la vigilancia de páginas en tu cuenta de Verify',
	changeIntro: (by, when) => `${by ? `La cuenta ${by}` : 'Una cuenta que no pudimos identificar'} cambió la vigilancia de páginas el ${when}:`,
	turned: (name, on) => `Se ${on ? 'activó' : 'desactivó'} el correo "${name}".`,
	watchOn: (name, page) => `Se activó la vigilancia de ${name}: ${page}`,
	watchOff: (name, page) => `Se desactivó la vigilancia de ${name}: ${page}`,
	page: (name, from, to) => `La página vigilada para ${name} cambió de ${from} a ${to}`,
	everyChanged: (name, from, to) => `La frecuencia con que leemos la página de ${name} cambió de ${from} a ${to}.`,
	changeOutro: (d) => join('Si fuiste tú, no hace falta hacer nada. Este correo se envía con cada cambio y no se puede desactivar.', '',
		'Si no fuiste tú, otra persona puede usar tu inicio de sesión. Cambia la contraseña del correo o de la cuenta de Google o GitHub con la que entras, y vuelve a dejar la vigilancia como estaba:', d, '', '¿Necesitas ayuda? Escribe a support@almstins.com.', '', SIGN),
};

const fr: Words = {
	alert: ({ notice, name, url, appBase }) => {
		const foot = ['', 'Ouvrir Verify :', dash(appBase), '', SIGN];
		if (notice.kind === 'right_again') {
			return {
				subject: `Votre page affiche de nouveau la bonne adresse : ${name}`,
				text: join(`La page que vous surveillez marque de nouveau « ${name} », et rien qui ne soit pas sur votre liste :`, url, '', 'Ceci compare l’adresse marquée à votre liste. Cela ne dit rien d’autre de la page.', ...foot),
			};
		}
		switch (notice.problem) {
			case 'changed': return {
				subject: `⚠️ L’adresse de votre page a été changée : ${name}`,
				text: join(`La page que vous surveillez pour « ${name} » marque maintenant une adresse ou un lien qui n’est pas sur votre liste dans Almstins :`, url, '',
					`Nous avons lu la page deux fois avant de vous écrire.`, '',
					`Si c’est vous, ajoutez la nouvelle à votre liste. Sinon, quelqu’un d’autre peut peut-être modifier votre page. Retirez-la ou corrigez-la maintenant, avant qu’un client ne paie au mauvais endroit, puis changez les mots de passe de votre site.`, '',
					`Ce que nous avons trouvé est sur votre tableau de bord Verify. Ne le copiez pas depuis la page.`, ...foot),
			};
			case 'missing': return {
				subject: `⚠️ Votre adresse n’est plus sur votre page : ${name}`,
				text: join(`Nous ne trouvons pas « ${name} » sur la page que vous surveillez, ou sa marque a disparu :`, url, '', `Nous avons regardé de nouveau 15 minutes plus tard et elle n’y était toujours pas.`, '',
					`Si vous avez modifié la page, remettez la marque avec « Copier pour ma page », ou arrêtez la surveillance. Sinon, voyez qui l’a modifiée.`, ...foot),
			};
			case 'unreachable': return {
				subject: `⚠️ Nous ne pouvons pas ouvrir votre page : ${name}`,
				text: join(`Depuis 24 heures, nous n’arrivons pas à ouvrir la page que vous surveillez pour « ${name} » :`, url, '', `Tant que nous ne pouvons pas la lire, nous ne savons pas si l’adresse qu’elle affiche est toujours la vôtre.`, ...foot),
			};
			case 'too_large': return {
				subject: `⚠️ Votre page est trop longue pour être lue : ${name}`,
				text: join(`Depuis 24 heures, nous ne pouvons lire que le début de la page que vous surveillez pour « ${name} », et la marque n’est pas dans cette partie :`, url, '', `Placez l’adresse marquée plus haut, ou surveillez une page plus courte.`, ...foot),
			};
		}
	},
	every: { '15': 'toutes les 15 minutes', '60': 'toutes les heures', '360': 'toutes les six heures', '1380': 'une fois par jour' },
	switchName: { changed: 'L’adresse a été changée', missing: 'L’adresse ou sa marque a disparu', unreachable: 'La page ne s’ouvre pas' },
	changeSubject: 'La surveillance de pages a été modifiée dans votre compte Verify',
	changeIntro: (by, when) => `${by ? `Le compte ${by}` : 'Un compte que nous n’avons pas pu nommer'} a modifié la surveillance de pages le ${when} :`,
	turned: (name, on) => `L’e-mail « ${name} » a été ${on ? 'activé' : 'désactivé'}.`,
	watchOn: (name, page) => `La surveillance a été activée pour ${name} : ${page}`,
	watchOff: (name, page) => `La surveillance a été désactivée pour ${name} : ${page}`,
	page: (name, from, to) => `La page surveillée pour ${name} est passée de ${from} à ${to}`,
	everyChanged: (name, from, to) => `La fréquence de lecture de la page de ${name} est passée de ${from} à ${to}.`,
	changeOutro: (d) => join('Si c’est vous, il n’y a rien à faire. Cet e-mail part à chaque changement et ne peut pas être désactivé.', '',
		'Sinon, quelqu’un d’autre peut utiliser votre connexion. Changez le mot de passe de l’e-mail ou du compte Google ou GitHub avec lequel vous vous connectez, puis rétablissez la surveillance :', d, '', 'Besoin d’aide ? Écrivez à support@almstins.com.', '', SIGN),
};

const MAP: Record<Lang, Words> = { en, es, fr };

/** Stored minutes in words; a value this list doesn't know is written as minutes. */
export const everyWords = (minutes: string | null, lang: Lang): string => MAP[lang].every[minutes as keyof EveryWords] ?? `${minutes ?? '?'} min`;
export const switchNames = (lang: Lang): Record<WatchSwitch, string> => MAP[lang].switchName;

/** One line of the record in words, for the email and for the dashboard. */
export function changeSentence(l: WatchChangeArgs['lines'][number], lang: Lang): string {
	const w = MAP[lang];
	const name = l.subject ?? '';
	switch (l.change) {
		case 'switch_changed': case 'switch_missing': case 'switch_unreachable':
			return w.turned(w.switchName[l.change.slice('switch_'.length) as WatchSwitch], l.to === 'on');
		case 'watch_on': return w.watchOn(name, l.to ?? '');
		case 'watch_off': return w.watchOff(name, l.from ?? '');
		case 'page': return w.page(name, l.from ?? '', l.to ?? '');
		case 'every': return w.everyChanged(name, everyWords(l.from, lang), everyWords(l.to, lang));
	}
}

export const renderWatchAlert = (a: WatchAlertArgs, lang: Lang): RenderedEmail => MAP[lang].alert(a);

export function renderWatchChange(a: WatchChangeArgs, lang: Lang): RenderedEmail {
	const w = MAP[lang];
	return { subject: w.changeSubject, text: join(w.changeIntro(a.by, a.when), '', ...a.lines.map((l) => `  • ${changeSentence(l, lang)}`), '', w.changeOutro(dash(a.appBase))) };
}

/** Moves with the wording (tests/messages/emailTemplateVersions.test.ts). */
export const VERIFY_WATCH_ALERT_TEMPLATE_VERSION = 'verify-watch-alert/1';
export const VERIFY_WATCH_CHANGE_TEMPLATE_VERSION = 'verify-watch-change/1';
