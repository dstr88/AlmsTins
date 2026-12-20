// Tether's freeze list in the public wallet checker: user-facing strings (EN · ES · FR).
//
// Shown for a Tron address only: the notice above the result (src/components/CheckerTetherFreeze.tsx)
// and the row in the Safety tab (src/components/WalletChecker.tsx). Read by src/lib/tron/tetherFreeze.ts.
//
// It says what a freeze means and never why it happened, because Tether's contract gives no reason.
// "Not frozen" is never an all-clear, and a list that could not be read is said so. Nothing here
// calls an address safe (tests/walletChecker/checkerTetherFreeze.test.ts). No em dashes.
// Tether and USDT stay as they are. ES/FR first-pass.

import type { Lang } from '@/lib/i18n/locale';

export interface CheckerTetherFreezeLocale {
	/** The notice's headline when the address is frozen, and the row's name. */
	frozen: string;
	/** What it means for someone about to send. */
	frozenBody: string;
	/** No reason is given, and none is implied. */
	frozenWhy: string;
	/** Beside the score, when the freeze is the only finding. */
	frozenScore: string;
	/** The notice when the list could not be read. */
	unreadTitle: string;
	unreadBody: string;
	/** The Safety tab's row: frozen, or not. */
	yes: string;
	no: string;
	/** Under the rows when the address is not frozen. */
	notFrozenNote: string;
}

const en: CheckerTetherFreezeLocale = {
	frozen: 'Frozen by Tether',
	frozenBody: 'Tether, the company behind USDT, has frozen this address. USDT here can’t move, and that would include any USDT you send.',
	frozenWhy: 'We read this from Tether’s own USDT contract on Tron. The contract doesn’t say why an address was frozen, so we can’t tell you.',
	frozenScore: '🚨 High risk: frozen by Tether',
	unreadTitle: 'We couldn’t read Tether’s freeze list just now',
	unreadBody: 'So we can’t tell you whether Tether has frozen this address. Try again in a minute or two before you send.',
	yes: '🚨 Yes',
	no: 'No',
	notFrozenNote: 'Tether hasn’t frozen this address, and that’s all the answer means. Tether’s list only has addresses it has already acted on, so a new scam address won’t be there yet.',
};

const es: CheckerTetherFreezeLocale = {
	frozen: 'Congelada por Tether',
	frozenBody: 'Tether, la empresa que emite USDT, congeló esta dirección. Los USDT que hay aquí no se pueden mover, y eso incluiría cualquier USDT que envíes.',
	frozenWhy: 'Lo leemos del propio contrato de USDT de Tether en Tron. El contrato no dice por qué se congeló una dirección, así que no podemos decírtelo.',
	frozenScore: '🚨 Alto riesgo: congelada por Tether',
	unreadTitle: 'No pudimos leer la lista de direcciones congeladas de Tether en este momento',
	unreadBody: 'Por eso no podemos decirte si Tether congeló esta dirección. Vuelve a intentarlo en uno o dos minutos antes de enviar.',
	yes: '🚨 Sí',
	no: 'No',
	notFrozenNote: 'Tether no ha congelado esta dirección, y eso es todo lo que significa la respuesta. Su lista solo tiene direcciones sobre las que ya actuó, así que una dirección de estafa nueva todavía no estará ahí.',
};

const fr: CheckerTetherFreezeLocale = {
	frozen: 'Gelée par Tether',
	frozenBody: 'Tether, la société qui émet l’USDT, a gelé cette adresse. Les USDT qui s’y trouvent ne peuvent plus bouger, et cela inclurait tout USDT que vous enverriez.',
	frozenWhy: 'Nous le lisons dans le contrat USDT de Tether sur Tron. Ce contrat ne dit pas pourquoi une adresse a été gelée ; nous ne pouvons donc pas vous le dire.',
	frozenScore: '🚨 Risque élevé : gelée par Tether',
	unreadTitle: 'Nous n’avons pas pu lire la liste des adresses gelées par Tether pour le moment',
	unreadBody: 'Nous ne pouvons donc pas vous dire si Tether a gelé cette adresse. Réessayez dans une minute ou deux avant d’envoyer.',
	yes: '🚨 Oui',
	no: 'Non',
	notFrozenNote: 'Tether n’a pas gelé cette adresse, et la réponse ne dit rien de plus. Sa liste ne contient que les adresses sur lesquelles il a déjà agi : une nouvelle adresse d’arnaque n’y sera pas encore.',
};

const MAP: Record<Lang, CheckerTetherFreezeLocale> = { en, es, fr };

export function getCheckerTetherFreeze(lang: Lang): CheckerTetherFreezeLocale {
	return MAP[lang] ?? en;
}

export const checkerTetherFreezeLocales = { en, es, fr };
