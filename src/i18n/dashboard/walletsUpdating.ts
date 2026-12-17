// The line shown while an account's wallets are brought up to date after time away (EN · ES · FR):
// src/components/dashboard/WalletsUpdating.tsx on the Vault, Addresses and Bookkeeping pages.
// "Finished" never says every wallet was read: one that couldn't be keeps its old date on its card.
// No em dashes. ES/FR first-pass.

import type { Lang } from '@/lib/i18n/locale';

export interface WalletsUpdatingLocale {
	/** "{done}" of "{total}" wallets finished so far. */
	updating: string;
	/** Every wallet is read and the cost basis is being worked out again. */
	books: string;
	finished: string;
	refresh: string;
}

const en: WalletsUpdatingLocale = {
	updating: 'Updating your wallets: {done} of {total} done. You can keep using Almstins; the figures here are from the last update.',
	books: 'Your wallets are read. Bringing your records up to date…',
	finished: 'Finished updating your wallets. Refresh the page to see the latest figures.',
	refresh: 'Refresh',
};

const es: WalletsUpdatingLocale = {
	updating: 'Actualizando tus carteras: {done} de {total} listas. Puedes seguir usando Almstins; las cifras que ves son de la última actualización.',
	books: 'Tus carteras ya están leídas. Poniendo al día tus registros…',
	finished: 'Terminó la actualización de tus carteras. Recarga la página para ver las cifras más recientes.',
	refresh: 'Recargar',
};

const fr: WalletsUpdatingLocale = {
	updating: 'Mise à jour de vos portefeuilles : {done} sur {total} terminés. Vous pouvez continuer à utiliser Almstins ; les chiffres affichés datent de la dernière mise à jour.',
	books: 'Vos portefeuilles sont lus. Mise à jour de vos registres…',
	finished: 'La mise à jour de vos portefeuilles est terminée. Actualisez la page pour voir les derniers chiffres.',
	refresh: 'Actualiser',
};

const LOCALES: Record<Lang, WalletsUpdatingLocale> = { en, es, fr };

export function getWalletsUpdating(lang: Lang): WalletsUpdatingLocale {
	return LOCALES[lang] ?? en;
}
