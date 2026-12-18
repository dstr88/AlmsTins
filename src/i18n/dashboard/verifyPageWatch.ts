// Page watching on the Verify dashboard (EN · ES · FR). Components: src/components/verify/watch/.
// The record's lines and the names of the switches are the emails' own words
// (src/i18n/emails/verifyWatch.ts), so the two always say the same.

import type { Lang } from '@/lib/i18n/locale';
import type { WatchProblem, WatchSwitch } from '@/lib/pageWatching/rules';
import type { SaveRefusal } from '@/lib/pageWatching/server/check';

export type WatchError = SaveRefusal | 'too_many' | 'paid_plan' | 'not_proven' | 'not_open' | 'failed';

export interface VerifyPageWatchLocale {
	copyMark: string;
	copied: string;
	copyFailed: string;
	copyMarkFor: (name: string) => string;
	watchBtn: string;
	watchingBtn: string;
	problemBtn: string;
	// The panel
	stepMark: string;
	stepPage: string;
	urlLabel: string;
	urlPlaceholder: string;
	everyLabel: string;
	every: Record<'15' | '60' | '360' | '1380', string>;
	paidOnly: string;
	start: string;
	save: string;
	reading: string;
	checkNow: string;
	stop: string;
	stopAsk: string;
	stopYes: string;
	keep: string;
	/** "{time}" is a date and time in UTC. */
	right: (time: string) => string;
	problem: Record<WatchProblem, (time: string) => string>;
	/** Under a problem still waiting for its second read. */
	reading2: string;
	foundTitle: string;
	error: Record<WatchError, string>;
	limitsTitle: string;
	limits: string[];
	linkNote: string;
	// The settings
	title: string;
	intro: string;
	copyAll: string;
	copyAllHint: string;
	emailsTitle: string;
	switchHelp: Record<WatchSwitch, string>;
	emailsNote: string;
	offAsk: string;
	offYes: string;
	offNo: string;
	logTitle: string;
	logEmpty: string;
	logBy: (by: string | null, time: string) => string;
}

const en: VerifyPageWatchLocale = {
	copyMark: 'Copy for my page',
	copied: 'Copied',
	copyFailed: 'Copy failed',
	copyMarkFor: (n) => `Copy the mark for ${n}`,
	watchBtn: 'Watch page',
	watchingBtn: 'Watching',
	problemBtn: 'Problem on your page',
	stepMark: 'First put the mark on your page: press "Copy for my page" and paste it where the address is shown. It looks the same to your customers.',
	stepPage: 'Then give us the page. We read it right away, and start watching only if the mark is there.',
	urlLabel: 'Web address of the page',
	urlPlaceholder: 'https://yourshop.com/pay',
	everyLabel: 'How often we read it',
	every: { '15': 'Every 15 minutes', '60': 'Every hour', '360': 'Every six hours', '1380': 'Once a day' },
	paidOnly: 'Every 15 minutes comes with Business and Pro.',
	start: 'Start watching',
	save: 'Save',
	reading: 'Reading the page…',
	checkNow: 'Check now',
	stop: 'Stop watching',
	stopAsk: 'Stop watching this page? You won’t get an email if its address is changed.',
	stopYes: 'Yes, stop',
	keep: 'Keep watching',
	right: (time) => `Last read ${time}. The marked address is the one on your list.`,
	problem: {
		changed: (time) => `The page marks an address or link that isn’t on your list. First seen ${time}.`,
		missing: (time) => `Your address or its mark isn’t on the page. First seen ${time}.`,
		unreachable: (time) => `We can’t open the page. Since ${time}.`,
		too_large: (time) => `The page is too long to read in full, and the mark isn’t in the part we read. Since ${time}.`,
	},
	reading2: 'We read it again before we email you.',
	foundTitle: 'What the page marks now. Don’t pay it, and don’t copy it:',
	error: {
		invalid_url: 'Use the full https:// address of a public page.',
		unreachable: 'We couldn’t open that page. Check the address, and that it opens without signing in.',
		redirects: 'That page sends visitors on more than three times. Use the address it ends at.',
		too_large: 'That page is too long for us to read in full, and the mark isn’t in the part we read. Put it higher up, or use a shorter page.',
		no_mark: 'We read the page and found no mark. Paste it in with "Copy for my page", publish the page, and try again. A mark that a script fills in later can’t be read.',
		not_this_one: 'The page has marks, but not one for this address or link. Add it with "Copy for my page".',
		foreign: 'The page also marks something that isn’t on your list. Add it to your list, or take its mark off the page:',
		too_many: 'That’s the most pages we read for one account in an hour. Try again later. Scheduled checks go on.',
		paid_plan: 'Every 15 minutes comes with Business and Pro.',
		not_proven: 'Prove this address or link first.',
		not_open: 'Page watching isn’t open yet.',
		failed: 'That didn’t work. Try again in a moment.',
	},
	limitsTitle: 'What this can’t catch',
	limits: [
		'a change made and undone between two reads;',
		'a QR picture that was swapped while the address beside it stayed the same;',
		'another address shown next to the marked one, when the mark is left alone;',
		'a page that shows us something different from what your customers see.',
	],
	linkNote: 'While a payment link is watched, customers see it as Verified only if its page was read and found right in the last 24 hours. After that it shows as Claimed until the page is right again. A link that isn’t watched isn’t affected.',
	title: 'Page watching',
	intro: 'We compare the address marked on your page with your list here, and email you when they don’t match. Open "Watch page" beside an address or link to start.',
	copyAll: 'Copy all marks',
	copyAllHint: 'One line for each address and link, for a page that shows several.',
	emailsTitle: 'Emails',
	switchHelp: {
		changed: 'The page marks something that isn’t on your list. We read it twice, a minute apart, before we write.',
		missing: 'We looked again 15 minutes later and still couldn’t find it.',
		unreachable: 'It hasn’t opened for 24 hours, or it’s too long to read.',
	},
	emailsNote: 'These cover every page you watch. Each problem gets one email, and one more when the page is right again. Turning an email off doesn’t stop the checks.',
	offAsk: 'You won’t get an email if the address on your page is changed. Turn it off?',
	offYes: 'Turn it off',
	offNo: 'Keep it on',
	logTitle: 'Changes to page watching',
	logEmpty: 'No changes yet.',
	logBy: (by, time) => `${time}, by ${by ?? 'a sign-in we could not name'}`,
};

const es: VerifyPageWatchLocale = {
	copyMark: 'Copiar para mi página',
	copied: 'Copiado',
	copyFailed: 'No se pudo copiar',
	copyMarkFor: (n) => `Copiar la marca de ${n}`,
	watchBtn: 'Vigilar página',
	watchingBtn: 'Vigilando',
	problemBtn: 'Problema en tu página',
	stepMark: 'Primero pon la marca en tu página: pulsa "Copiar para mi página" y pégala donde se muestra la dirección. Tus clientes la ven igual.',
	stepPage: 'Después danos la página. La leemos en el momento y empezamos a vigilarla solo si la marca está ahí.',
	urlLabel: 'Dirección web de la página',
	urlPlaceholder: 'https://tutienda.com/pagar',
	everyLabel: 'Cada cuánto la leemos',
	every: { '15': 'Cada 15 minutos', '60': 'Cada hora', '360': 'Cada seis horas', '1380': 'Una vez al día' },
	paidOnly: 'Cada 15 minutos viene con Business y Pro.',
	start: 'Empezar a vigilar',
	save: 'Guardar',
	reading: 'Leyendo la página…',
	checkNow: 'Revisar ahora',
	stop: 'Dejar de vigilar',
	stopAsk: '¿Dejar de vigilar esta página? No recibirás un correo si cambian su dirección.',
	stopYes: 'Sí, dejar',
	keep: 'Seguir vigilando',
	right: (time) => `Última lectura: ${time}. La dirección marcada es la de tu lista.`,
	problem: {
		changed: (time) => `La página marca una dirección o un enlace que no está en tu lista. Visto por primera vez: ${time}.`,
		missing: (time) => `Tu dirección o su marca no está en la página. Visto por primera vez: ${time}.`,
		unreachable: (time) => `No podemos abrir la página. Desde ${time}.`,
		too_large: (time) => `La página es demasiado larga para leerla entera, y la marca no está en la parte que leímos. Desde ${time}.`,
	},
	reading2: 'La leemos otra vez antes de escribirte.',
	foundTitle: 'Lo que marca la página ahora. No lo pagues ni lo copies:',
	error: {
		invalid_url: 'Usa la dirección https:// completa de una página pública.',
		unreachable: 'No pudimos abrir esa página. Revisa la dirección y que se abra sin iniciar sesión.',
		redirects: 'Esa página redirige más de tres veces. Usa la dirección en la que termina.',
		too_large: 'Esa página es demasiado larga para leerla entera, y la marca no está en la parte que leímos. Ponla más arriba o usa una página más corta.',
		no_mark: 'Leímos la página y no encontramos ninguna marca. Pégala con "Copiar para mi página", publica la página e inténtalo de nuevo. Una marca que un script rellena después no se puede leer.',
		not_this_one: 'La página tiene marcas, pero ninguna de esta dirección o enlace. Agrégala con "Copiar para mi página".',
		foreign: 'La página también marca algo que no está en tu lista. Agrégalo a tu lista o quita su marca de la página:',
		too_many: 'Es el máximo de páginas que leemos para una cuenta en una hora. Inténtalo más tarde. Las revisiones programadas siguen.',
		paid_plan: 'Cada 15 minutos viene con Business y Pro.',
		not_proven: 'Primero demuestra esta dirección o este enlace.',
		not_open: 'La vigilancia de páginas todavía no está abierta.',
		failed: 'No funcionó. Inténtalo de nuevo en un momento.',
	},
	limitsTitle: 'Lo que esto no detecta',
	limits: [
		'un cambio hecho y deshecho entre dos lecturas;',
		'una imagen de QR cambiada mientras la dirección de al lado sigue igual;',
		'otra dirección puesta junto a la marcada, si no tocan la marca;',
		'una página que nos muestra algo distinto de lo que ven tus clientes.',
	],
	linkNote: 'Mientras vigilas un enlace de pago, tus clientes lo ven como Verificado solo si su página se leyó y estaba bien en las últimas 24 horas. Después aparece como Reclamado hasta que la página vuelva a estar bien. Un enlace que no se vigila no cambia.',
	title: 'Vigilancia de páginas',
	intro: 'Comparamos la dirección marcada en tu página con tu lista de aquí, y te escribimos cuando no coinciden. Pulsa "Vigilar página" junto a una dirección o un enlace para empezar.',
	copyAll: 'Copiar todas las marcas',
	copyAllHint: 'Una línea por cada dirección y enlace, para una página que muestra varios.',
	emailsTitle: 'Correos',
	switchHelp: {
		changed: 'La página marca algo que no está en tu lista. La leemos dos veces, con un minuto de diferencia, antes de escribirte.',
		missing: 'Volvimos a mirar 15 minutos después y seguía sin aparecer.',
		unreachable: 'No se abre desde hace 24 horas, o es demasiado larga para leerla.',
	},
	emailsNote: 'Valen para todas las páginas que vigilas. Cada problema recibe un correo, y otro cuando la página vuelve a estar bien. Desactivar un correo no detiene las revisiones.',
	offAsk: 'No recibirás un correo si cambian la dirección de tu página. ¿Desactivarlo?',
	offYes: 'Desactivarlo',
	offNo: 'Dejarlo activado',
	logTitle: 'Cambios en la vigilancia de páginas',
	logEmpty: 'Todavía no hay cambios.',
	logBy: (by, time) => `${time}, por ${by ?? 'una cuenta que no pudimos identificar'}`,
};

const fr: VerifyPageWatchLocale = {
	copyMark: 'Copier pour ma page',
	copied: 'Copié',
	copyFailed: 'Échec de la copie',
	copyMarkFor: (n) => `Copier la marque de ${n}`,
	watchBtn: 'Surveiller la page',
	watchingBtn: 'Surveillée',
	problemBtn: 'Problème sur votre page',
	stepMark: 'Mettez d’abord la marque sur votre page : appuyez sur « Copier pour ma page » et collez-la là où l’adresse est affichée. Vos clients ne voient aucune différence.',
	stepPage: 'Donnez-nous ensuite la page. Nous la lisons tout de suite et ne commençons à la surveiller que si la marque y est.',
	urlLabel: 'Adresse web de la page',
	urlPlaceholder: 'https://votreboutique.com/payer',
	everyLabel: 'Fréquence de lecture',
	every: { '15': 'Toutes les 15 minutes', '60': 'Toutes les heures', '360': 'Toutes les six heures', '1380': 'Une fois par jour' },
	paidOnly: 'Toutes les 15 minutes : avec Business et Pro.',
	start: 'Commencer la surveillance',
	save: 'Enregistrer',
	reading: 'Lecture de la page…',
	checkNow: 'Vérifier maintenant',
	stop: 'Arrêter la surveillance',
	stopAsk: 'Arrêter de surveiller cette page ? Vous ne recevrez pas d’e-mail si son adresse est changée.',
	stopYes: 'Oui, arrêter',
	keep: 'Continuer',
	right: (time) => `Dernière lecture : ${time}. L’adresse marquée est celle de votre liste.`,
	problem: {
		changed: (time) => `La page marque une adresse ou un lien qui n’est pas sur votre liste. Vu pour la première fois : ${time}.`,
		missing: (time) => `Votre adresse ou sa marque n’est pas sur la page. Vu pour la première fois : ${time}.`,
		unreachable: (time) => `Nous ne pouvons pas ouvrir la page. Depuis : ${time}.`,
		too_large: (time) => `La page est trop longue pour être lue en entier, et la marque n’est pas dans la partie lue. Depuis : ${time}.`,
	},
	reading2: 'Nous la relisons avant de vous écrire.',
	foundTitle: 'Ce que la page marque maintenant. Ne le payez pas et ne le copiez pas :',
	error: {
		invalid_url: 'Utilisez l’adresse https:// complète d’une page publique.',
		unreachable: 'Nous n’avons pas pu ouvrir cette page. Vérifiez l’adresse, et qu’elle s’ouvre sans connexion.',
		redirects: 'Cette page redirige plus de trois fois. Utilisez l’adresse finale.',
		too_large: 'Cette page est trop longue pour être lue en entier, et la marque n’est pas dans la partie lue. Placez-la plus haut ou utilisez une page plus courte.',
		no_mark: 'Nous avons lu la page et n’avons trouvé aucune marque. Collez-la avec « Copier pour ma page », publiez la page et réessayez. Une marque remplie plus tard par un script ne peut pas être lue.',
		not_this_one: 'La page a des marques, mais aucune pour cette adresse ou ce lien. Ajoutez-la avec « Copier pour ma page ».',
		foreign: 'La page marque aussi quelque chose qui n’est pas sur votre liste. Ajoutez-le à votre liste, ou retirez sa marque de la page :',
		too_many: 'C’est le nombre maximum de pages lues pour un compte en une heure. Réessayez plus tard. Les vérifications prévues continuent.',
		paid_plan: 'Toutes les 15 minutes : avec Business et Pro.',
		not_proven: 'Prouvez d’abord cette adresse ou ce lien.',
		not_open: 'La surveillance de pages n’est pas encore ouverte.',
		failed: 'Cela n’a pas marché. Réessayez dans un instant.',
	},
	limitsTitle: 'Ce que cela ne voit pas',
	limits: [
		'un changement fait puis annulé entre deux lectures ;',
		'une image de QR remplacée alors que l’adresse à côté reste la même ;',
		'une autre adresse affichée à côté de celle qui est marquée, si la marque n’est pas touchée ;',
		'une page qui nous montre autre chose que ce que voient vos clients.',
	],
	linkNote: 'Tant qu’un lien de paiement est surveillé, vos clients ne le voient comme Vérifié que si sa page a été lue et trouvée correcte dans les dernières 24 heures. Ensuite il apparaît comme Revendiqué jusqu’à ce que la page soit de nouveau correcte. Un lien non surveillé n’est pas concerné.',
	title: 'Surveillance de pages',
	intro: 'Nous comparons l’adresse marquée sur votre page à votre liste ici, et vous écrivons quand elles ne correspondent pas. Appuyez sur « Surveiller la page » à côté d’une adresse ou d’un lien pour commencer.',
	copyAll: 'Copier toutes les marques',
	copyAllHint: 'Une ligne par adresse et par lien, pour une page qui en affiche plusieurs.',
	emailsTitle: 'E-mails',
	switchHelp: {
		changed: 'La page marque quelque chose qui n’est pas sur votre liste. Nous la lisons deux fois, à une minute d’intervalle, avant de vous écrire.',
		missing: 'Nous avons regardé de nouveau 15 minutes plus tard sans la trouver.',
		unreachable: 'Elle ne s’ouvre plus depuis 24 heures, ou elle est trop longue à lire.',
	},
	emailsNote: 'Ils valent pour toutes les pages surveillées. Chaque problème donne un e-mail, puis un autre quand la page est de nouveau correcte. Désactiver un e-mail n’arrête pas les vérifications.',
	offAsk: 'Vous ne recevrez pas d’e-mail si l’adresse de votre page est changée. Le désactiver ?',
	offYes: 'Le désactiver',
	offNo: 'Le garder',
	logTitle: 'Modifications de la surveillance',
	logEmpty: 'Aucune modification pour le moment.',
	logBy: (by, time) => `${time}, par ${by ?? 'un compte que nous n’avons pas pu nommer'}`,
};

const MAP: Record<Lang, VerifyPageWatchLocale> = { en, es, fr };
export const getVerifyPageWatch = (lang: Lang): VerifyPageWatchLocale => MAP[lang] ?? en;
