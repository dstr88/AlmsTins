// "Sync addresses now" on the Addresses page (EN · ES · FR): the button and what it says when done
// (src/lib/addressLabels/syncResult.ts puts the sentences together).
//
// `clean` is shown only when every wallet was read to the end and the look-alike check ran. No
// sentence calls an address or a wallet safe. No em dashes. ES/FR first-pass.

import type { Lang } from '@/lib/i18n/locale';

export interface SyncAddressesLocale {
	button: string;
	hint: string;
	syncing: string;
	/** The wallets are read and the cost basis is being worked out again. */
	records: string;
	/** Done, but a window is open on the page, so the page isn't loaded again under it. */
	closeWindow: string;

	clean: string;
	/** As `clean`, when the cost basis is not up to date. */
	noneNew: string;
	/** As `clean`, when some wallets were not read to the end. */
	noneSoFar: string;
	found: (n: number) => string;
	/** Look-alikes that may have been there before. */
	present: (n: number) => string;
	seeDanger: (n: number) => string;

	notChecked: string;
	tooLarge: string;
	failed: (n: number, networks: string | null) => string;
	unfinished: (n: number) => string;
	uncovered: (n: number, networks: string | null) => string;
	notRebuilt: string;

	nothingRead: string;
	nothingToRead: string;
	/** The request itself failed, so nothing is known about any wallet. */
	stopped: string;
	/** The result couldn't be carried over a reload. */
	reload: string;
}

const en: SyncAddressesLocale = {
	button: 'Sync addresses now',
	hint: 'Checks your wallets for new payments and look-alikes. It can take up to a minute.',
	syncing: 'Reading your wallets…',
	records: 'Updating your records…',
	closeWindow: 'Done. Close the open window to see the result.',

	clean: 'Up to date. No new look-alikes.',
	noneNew: 'No new look-alikes.',
	noneSoFar: 'No new look-alikes in what was read, but not everything was.',
	found: (n) => (n === 1 ? '1 new look-alike found.' : `${n} new look-alikes found.`),
	present: (n) => (n === 1 ? '1 look-alike is in the Danger zone.' : `${n} look-alikes are in the Danger zone.`),
	seeDanger: (n) => (n === 1 ? 'See it in the Danger zone' : 'See them in the Danger zone'),

	notChecked: 'Look-alikes couldn’t be checked this time. Reload the page to try again.',
	tooLarge: 'Your history is too long for this page to check it for look-alikes.',
	failed: (n, networks) => `${n === 1 ? '1 wallet' : `${n} wallets`} couldn’t be read${networks ? ` on ${networks}` : ''}. Try again in a few minutes.`,
	unfinished: (n) => `${n === 1 ? '1 wallet isn’t' : `${n} wallets aren’t`} finished yet. Press Sync addresses now again to go on.`,
	uncovered: (n, networks) =>
		networks
			? `This button doesn’t read ${networks}, so ${n === 1 ? '1 wallet wasn’t' : `${n} wallets weren’t`} fully checked.`
			: `${n === 1 ? '1 wallet is' : `${n} wallets are`} on a network this button doesn’t read.`,
	notRebuilt: 'Your cost basis couldn’t be updated. Press Sync now on the Bookkeeping page.',

	nothingRead: 'None of your wallets could be read.',
	nothingToRead: 'You have no wallet this button can read.',
	stopped: 'The sync didn’t finish, so new look-alikes may be missing here. Try again in a few minutes.',
	reload: 'Done. Reload the page to see what’s new.',
};

const es: SyncAddressesLocale = {
	button: 'Sincronizar direcciones ahora',
	hint: 'Busca pagos nuevos e imitaciones en tus billeteras. Puede tardar hasta un minuto.',
	syncing: 'Leyendo tus billeteras…',
	records: 'Poniendo al día tus registros…',
	closeWindow: 'Listo. Cierra la ventana abierta para ver el resultado.',

	clean: 'Todo al día. No hay imitaciones nuevas.',
	noneNew: 'No hay imitaciones nuevas.',
	noneSoFar: 'No hay imitaciones nuevas en lo que se leyó, pero no se leyó todo.',
	found: (n) => (n === 1 ? 'Se encontró 1 imitación nueva.' : `Se encontraron ${n} imitaciones nuevas.`),
	present: (n) => (n === 1 ? 'Hay 1 imitación en la Zona de peligro.' : `Hay ${n} imitaciones en la Zona de peligro.`),
	seeDanger: (n) => (n === 1 ? 'Verla en la Zona de peligro' : 'Verlas en la Zona de peligro'),

	notChecked: 'Esta vez no se pudieron buscar imitaciones. Recarga la página para intentarlo de nuevo.',
	tooLarge: 'Tu historial es demasiado largo para que esta página busque imitaciones en él.',
	failed: (n, networks) => `No se ${n === 1 ? 'pudo leer 1 billetera' : `pudieron leer ${n} billeteras`}${networks ? ` en ${networks}` : ''}. Inténtalo de nuevo en unos minutos.`,
	unfinished: (n) => `${n === 1 ? 'Falta terminar 1 billetera' : `Falta terminar ${n} billeteras`}. Pulsa Sincronizar direcciones ahora otra vez para seguir.`,
	uncovered: (n, networks) =>
		networks
			? `Este botón no lee ${networks}, así que ${n === 1 ? '1 billetera no se revisó' : `${n} billeteras no se revisaron`} por completo.`
			: `${n === 1 ? '1 billetera está' : `${n} billeteras están`} en una red que este botón no lee.`,
	notRebuilt: 'No se pudo actualizar tu base de costo. Pulsa Sincronizar ahora en la página Contabilidad.',

	nothingRead: 'No se pudo leer ninguna de tus billeteras.',
	nothingToRead: 'No tienes ninguna billetera que este botón pueda leer.',
	stopped: 'La sincronización no terminó, así que aquí pueden faltar imitaciones nuevas. Inténtalo de nuevo en unos minutos.',
	reload: 'Listo. Recarga la página para ver las novedades.',
};

const fr: SyncAddressesLocale = {
	button: 'Synchroniser les adresses maintenant',
	hint: 'Cherche les nouveaux paiements et les imitations dans vos portefeuilles. Cela peut prendre jusqu’à une minute.',
	syncing: 'Lecture de vos portefeuilles…',
	records: 'Mise à jour de vos registres…',
	closeWindow: 'Terminé. Fermez la fenêtre ouverte pour voir le résultat.',

	clean: 'À jour. Aucune nouvelle imitation.',
	noneNew: 'Aucune nouvelle imitation.',
	noneSoFar: 'Aucune nouvelle imitation dans ce qui a été lu, mais tout n’a pas été lu.',
	found: (n) => (n === 1 ? '1 nouvelle imitation trouvée.' : `${n} nouvelles imitations trouvées.`),
	present: (n) => (n === 1 ? '1 imitation est dans la Zone de danger.' : `${n} imitations sont dans la Zone de danger.`),
	seeDanger: (n) => (n === 1 ? 'La voir dans la Zone de danger' : 'Les voir dans la Zone de danger'),

	notChecked: 'Les imitations n’ont pas pu être recherchées cette fois. Actualisez la page pour réessayer.',
	tooLarge: 'Votre historique est trop long pour que cette page y cherche des imitations.',
	failed: (n, networks) => `${n === 1 ? '1 portefeuille n’a pas pu être lu' : `${n} portefeuilles n’ont pas pu être lus`}${networks ? ` sur ${networks}` : ''}. Réessayez dans quelques minutes.`,
	unfinished: (n) => `${n === 1 ? '1 portefeuille n’est pas terminé' : `${n} portefeuilles ne sont pas terminés`}. Appuyez de nouveau sur Synchroniser les adresses maintenant pour continuer.`,
	uncovered: (n, networks) =>
		networks
			? `Ce bouton ne lit pas ${networks} : ${n === 1 ? '1 portefeuille n’a pas été vérifié' : `${n} portefeuilles n’ont pas été vérifiés`} en entier.`
			: `${n === 1 ? '1 portefeuille est' : `${n} portefeuilles sont`} sur un réseau que ce bouton ne lit pas.`,
	notRebuilt: 'Votre coût de base n’a pas pu être mis à jour. Appuyez sur Synchroniser sur la page Comptabilité.',

	nothingRead: 'Aucun de vos portefeuilles n’a pu être lu.',
	nothingToRead: 'Vous n’avez aucun portefeuille que ce bouton puisse lire.',
	stopped: 'La synchronisation ne s’est pas terminée : de nouvelles imitations peuvent manquer ici. Réessayez dans quelques minutes.',
	reload: 'Terminé. Actualisez la page pour voir les nouveautés.',
};

const LOCALES: Record<Lang, SyncAddressesLocale> = { en, es, fr };

export function getSyncAddresses(lang: Lang): SyncAddressesLocale {
	return LOCALES[lang] ?? en;
}
