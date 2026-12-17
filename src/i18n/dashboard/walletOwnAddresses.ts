// "Find my other addresses" on the Addresses page (EN · ES · FR): the Other addresses section in each
// Bitcoin or Litecoin wallet's Details, its list in the shared Modal, the "How it works" tab, the popup
// at the plan's tin limit, and the Vault's notice (src/components/dashboard/WalletOwnAddresses.tsx,
// src/components/dashboard/OwnAddressNotice.tsx).
//
// Rules (plan of Dec 4, 2026): a found address is "sure" or "probable", never "verified" or "safe";
// nothing says Almstins knows an address is the user's, the user confirms. No em dashes. Crypto
// words (Bitcoin, Litecoin, CoinJoin, Exodus) stay English. ES/FR first-pass.

import { shortenAddress } from '@/lib/addressDisplay';
import type { Lang } from '@/lib/i18n/locale';
import type { OwnAddressRule, OwnAddressConfidence, WalkStop } from '@/lib/ownAddresses/types';

export interface HowItWorksItem {
	title: string;
	body: string;
}

export interface WalletOwnAddressesLocale {
	lang: Lang;
	sectionTitle: string;
	findButton: string;
	finding: string;
	findAgain: string;
	keepLooking: string;
	open: string;
	close: string;
	/** Before any search: what the button does. */
	notSearched: string;
	/** The card's line after a search: how many suggestions are still open. */
	summary: (n: number) => string;
	addedCount: (n: number) => string;
	tabList: string;
	tabDismissed: string;
	tabHowItWorks: string;
	lead: string;
	asOf: (when: string) => string;
	stillSearching: string;
	empty: string;
	emptyDismissed: string;
	ruleName: (rule: OwnAddressRule) => string;
	confidenceName: (c: OwnAddressConfidence) => string;
	/** The evidence line: "spent together with bc1q…4f2a in transaction 7c91… on March 3, 2025". */
	evidence: (rule: OwnAddressRule, through: string, txid: string, when: string | null) => string;
	balance: (amount: string) => string;
	balanceUnknown: string;
	firstSeen: (when: string) => string;
	add: string;
	adding: string;
	added: string;
	dismiss: string;
	undismiss: string;
	stopped: (stop: WalkStop) => string;
	explorerErrors: (n: number) => string;
	rateLimited: string;
	failed: string;
	demoReadOnly: string;
	/** The popup at the plan's tin limit. */
	limitTitle: string;
	limitBody: (nextCount: number, planLabel: string, limit: number) => string;
	limitUpgrade: string;
	limitClose: string;
	/** The Vault's notice. */
	notice: (count: number, planLabel: string, limit: number) => string;
	noticeUpgrade: string;
	noticeOpen: string;
	noticeClose: string;
	howItWorksTitle: string;
	howItWorks: HowItWorksItem[];
}

const short = shortenAddress;

export const en: WalletOwnAddressesLocale = {
	lang: 'en',
	sectionTitle: 'Other addresses',
	findButton: 'Find my other addresses',
	finding: 'Searching…',
	findAgain: 'Search again',
	keepLooking: 'Keep looking',
	open: 'Show addresses',
	close: 'Hide',
	notSearched: 'Looks for other addresses of this wallet in the transactions it signed: addresses spent together with it, and the change it sent to new addresses. Public chain data, no wallet connection. Nothing is added until you say an address is yours.',
	summary: (n) => (n === 1 ? '1 address looks like part of this wallet' : n === 0 ? 'No other addresses found' : `${n} addresses look like part of this wallet`),
	addedCount: (n) => (n === 1 ? '1 added' : `${n} added`),
	tabList: 'Found',
	tabDismissed: 'Dismissed',
	tabHowItWorks: 'How it works',
	lead: 'Each address below was found in a transaction this wallet signed. It is a guess until you add it. Check the transaction on an explorer if you are not sure.',
	asOf: (when) => `Searched ${when}.`,
	stillSearching: 'Still searching. The list fills in as addresses are read.',
	empty: 'No other addresses were found in the transactions this wallet signed.',
	emptyDismissed: 'Nothing dismissed.',
	ruleName: (rule) => (rule === 'spent_together' ? 'Spent together' : 'Looks like change'),
	confidenceName: (c) => (c === 'sure' ? 'sure' : 'probable'),
	evidence: (rule, through, txid, when) =>
		rule === 'spent_together'
			? `Spent together with ${short(through)} in transaction ${short(txid)}${when ? ` on ${when}` : ''}.`
			: `Received what looks like change from ${short(through)} in transaction ${short(txid)}${when ? ` on ${when}` : ''}: a new address of the same type, not the round amount.`,
	balance: (amount) => `Balance now: ${amount}`,
	balanceUnknown: 'Balance not read',
	firstSeen: (when) => `First seen ${when}`,
	add: 'Add as my wallet',
	adding: 'Adding…',
	added: 'Added',
	dismiss: 'Not mine',
	undismiss: 'Suggest again',
	stopped: (stop) =>
		stop === 'hops' ? 'The search followed this wallet four steps out and stopped there.'
		: stop === 'addresses' ? 'The search stopped at 60 addresses. Press Keep looking for the rest.'
		: stop === 'calls' ? 'The search used its budget of explorer calls. Press Keep looking for the rest.'
		: '',
	explorerErrors: (n) => (n === 1 ? 'One address could not be read from the explorer; the list may be short.' : `${n} addresses could not be read from the explorer; the list may be short.`),
	rateLimited: 'Too many searches in the last hour. Try again later.',
	failed: 'The search could not run. Try again in a few minutes.',
	demoReadOnly: 'The demo account can look but not add.',
	limitTitle: 'This address was not added',
	limitBody: (nextCount, planLabel, limit) => `Adding this address makes it your tin number ${nextCount}. The ${planLabel} plan has ${limit}. Upgrade to add it. The address stays in this list.`,
	limitUpgrade: 'See plans',
	limitClose: 'Not now',
	notice: (count, planLabel, limit) =>
		count === 1
			? `1 address found by Find my other addresses was not added: the ${planLabel} plan's ${limit} tins are in use.`
			: `${count} addresses found by Find my other addresses were not added: the ${planLabel} plan's ${limit} tins are in use.`,
	noticeUpgrade: 'Upgrade to add it',
	noticeOpen: 'Open the list',
	noticeClose: 'Close',
	howItWorksTitle: 'How it works',
	howItWorks: [
		{
			title: 'What it reads',
			body: 'Only the transactions this wallet signed, from the public explorer, by address. Almstins never connects to a wallet and never asks for a key. Each address it finds is read the same way, up to four steps out, 60 addresses and 150 explorer calls per search.',
		},
		{
			title: 'Spent together (sure)',
			body: 'When this wallet was one input of a transaction, the same keys signed every input, so the other input addresses are yours too. This is the oldest rule in the field. A CoinJoin, which mixes strangers on purpose, is skipped.',
		},
		{
			title: 'Looks like change (probable)',
			body: 'Most wallets send the change from a payment to a brand-new address. An output that had never been seen before, of the same address type as the inputs, and not the round amount, is probably that change. Wallets differ, so this stays a guess.',
		},
		{
			title: 'What it cannot find',
			body: 'A receiving address that has never spent and never received change. Those are added by hand. An exchange address stops the search, since an exchange\'s batched transaction would otherwise look like one huge wallet.',
		},
		{
			title: 'Why it matters',
			body: 'Without its change addresses, a wallet\'s history shows the change as money that left and later as money from nowhere. Adding them gives each coin its full history, which is what cost basis and the year\'s records need.',
		},
	],
};

export const es: WalletOwnAddressesLocale = {
	lang: 'es',
	sectionTitle: 'Otras direcciones',
	findButton: 'Buscar mis otras direcciones',
	finding: 'Buscando…',
	findAgain: 'Buscar de nuevo',
	keepLooking: 'Seguir buscando',
	open: 'Ver direcciones',
	close: 'Ocultar',
	notSearched: 'Busca otras direcciones de esta billetera en las transacciones que firmó: direcciones gastadas junto con ella y el cambio que envió a direcciones nuevas. Datos públicos de la cadena, sin conectar la billetera. No se agrega nada hasta que digas que una dirección es tuya.',
	summary: (n) => (n === 1 ? '1 dirección parece parte de esta billetera' : n === 0 ? 'No se encontraron otras direcciones' : `${n} direcciones parecen parte de esta billetera`),
	addedCount: (n) => (n === 1 ? '1 agregada' : `${n} agregadas`),
	tabList: 'Encontradas',
	tabDismissed: 'Descartadas',
	tabHowItWorks: 'Cómo funciona',
	lead: 'Cada dirección de abajo se encontró en una transacción que esta billetera firmó. Es una suposición hasta que la agregues. Revisa la transacción en un explorador si no estás seguro.',
	asOf: (when) => `Búsqueda del ${when}.`,
	stillSearching: 'Todavía buscando. La lista se completa a medida que se leen las direcciones.',
	empty: 'No se encontraron otras direcciones en las transacciones que esta billetera firmó.',
	emptyDismissed: 'Nada descartado.',
	ruleName: (rule) => (rule === 'spent_together' ? 'Gastadas juntas' : 'Parece cambio'),
	confidenceName: (c) => (c === 'sure' ? 'segura' : 'probable'),
	evidence: (rule, through, txid, when) =>
		rule === 'spent_together'
			? `Gastada junto con ${short(through)} en la transacción ${short(txid)}${when ? ` el ${when}` : ''}.`
			: `Recibió lo que parece cambio de ${short(through)} en la transacción ${short(txid)}${when ? ` el ${when}` : ''}: una dirección nueva del mismo tipo, no el monto redondo.`,
	balance: (amount) => `Saldo actual: ${amount}`,
	balanceUnknown: 'Saldo no leído',
	firstSeen: (when) => `Vista por primera vez el ${when}`,
	add: 'Agregar como mi billetera',
	adding: 'Agregando…',
	added: 'Agregada',
	dismiss: 'No es mía',
	undismiss: 'Sugerir de nuevo',
	stopped: (stop) =>
		stop === 'hops' ? 'La búsqueda siguió esta billetera cuatro pasos y se detuvo ahí.'
		: stop === 'addresses' ? 'La búsqueda se detuvo en 60 direcciones. Pulsa Seguir buscando para el resto.'
		: stop === 'calls' ? 'La búsqueda agotó su presupuesto de llamadas al explorador. Pulsa Seguir buscando para el resto.'
		: '',
	explorerErrors: (n) => (n === 1 ? 'Una dirección no pudo leerse del explorador; la lista puede estar incompleta.' : `${n} direcciones no pudieron leerse del explorador; la lista puede estar incompleta.`),
	rateLimited: 'Demasiadas búsquedas en la última hora. Inténtalo más tarde.',
	failed: 'La búsqueda no pudo ejecutarse. Inténtalo en unos minutos.',
	demoReadOnly: 'La cuenta demo puede mirar pero no agregar.',
	limitTitle: 'Esta dirección no se agregó',
	limitBody: (nextCount, planLabel, limit) => `Agregar esta dirección la haría tu tin número ${nextCount}. El plan ${planLabel} tiene ${limit}. Actualiza para agregarla. La dirección se queda en esta lista.`,
	limitUpgrade: 'Ver planes',
	limitClose: 'Ahora no',
	notice: (count, planLabel, limit) =>
		count === 1
			? `1 dirección encontrada por Buscar mis otras direcciones no se agregó: los ${limit} tins del plan ${planLabel} están en uso.`
			: `${count} direcciones encontradas por Buscar mis otras direcciones no se agregaron: los ${limit} tins del plan ${planLabel} están en uso.`,
	noticeUpgrade: 'Actualiza para agregarla',
	noticeOpen: 'Abrir la lista',
	noticeClose: 'Cerrar',
	howItWorksTitle: 'Cómo funciona',
	howItWorks: [
		{
			title: 'Qué lee',
			body: 'Solo las transacciones que esta billetera firmó, del explorador público, por dirección. Almstins nunca conecta una billetera ni pide una clave. Cada dirección que encuentra se lee de la misma forma, hasta cuatro pasos, 60 direcciones y 150 llamadas al explorador por búsqueda.',
		},
		{
			title: 'Gastadas juntas (segura)',
			body: 'Cuando esta billetera fue una entrada de una transacción, las mismas claves firmaron todas las entradas, así que las otras direcciones de entrada también son tuyas. Es la regla más antigua del campo. Un CoinJoin, que mezcla desconocidos a propósito, se omite.',
		},
		{
			title: 'Parece cambio (probable)',
			body: 'La mayoría de las billeteras envían el cambio de un pago a una dirección nueva. Una salida nunca vista antes, del mismo tipo de dirección que las entradas y que no es el monto redondo, probablemente es ese cambio. Las billeteras difieren, así que sigue siendo una suposición.',
		},
		{
			title: 'Qué no puede encontrar',
			body: 'Una dirección de recepción que nunca gastó ni recibió cambio. Esas se agregan a mano. Una dirección de exchange detiene la búsqueda, porque una transacción agrupada de un exchange parecería una billetera enorme.',
		},
		{
			title: 'Por qué importa',
			body: 'Sin sus direcciones de cambio, el historial de una billetera muestra el cambio como dinero que salió y después como dinero de la nada. Agregarlas le da a cada moneda su historial completo, que es lo que el costo base y los registros del año necesitan.',
		},
	],
};

export const fr: WalletOwnAddressesLocale = {
	lang: 'fr',
	sectionTitle: 'Autres adresses',
	findButton: 'Trouver mes autres adresses',
	finding: 'Recherche…',
	findAgain: 'Chercher à nouveau',
	keepLooking: 'Continuer la recherche',
	open: 'Voir les adresses',
	close: 'Masquer',
	notSearched: 'Cherche les autres adresses de ce portefeuille dans les transactions qu\'il a signées : les adresses dépensées avec lui et la monnaie qu\'il a envoyée à de nouvelles adresses. Données publiques de la chaîne, sans connexion de portefeuille. Rien n\'est ajouté tant que vous ne dites pas qu\'une adresse est la vôtre.',
	summary: (n) => (n === 1 ? '1 adresse semble faire partie de ce portefeuille' : n === 0 ? 'Aucune autre adresse trouvée' : `${n} adresses semblent faire partie de ce portefeuille`),
	addedCount: (n) => (n === 1 ? '1 ajoutée' : `${n} ajoutées`),
	tabList: 'Trouvées',
	tabDismissed: 'Écartées',
	tabHowItWorks: 'Comment ça marche',
	lead: 'Chaque adresse ci-dessous a été trouvée dans une transaction signée par ce portefeuille. C\'est une hypothèse tant que vous ne l\'ajoutez pas. Vérifiez la transaction sur un explorateur en cas de doute.',
	asOf: (when) => `Recherche du ${when}.`,
	stillSearching: 'Recherche en cours. La liste se remplit au fur et à mesure de la lecture des adresses.',
	empty: 'Aucune autre adresse trouvée dans les transactions signées par ce portefeuille.',
	emptyDismissed: 'Rien d\'écarté.',
	ruleName: (rule) => (rule === 'spent_together' ? 'Dépensées ensemble' : 'Ressemble à de la monnaie'),
	confidenceName: (c) => (c === 'sure' ? 'sûre' : 'probable'),
	evidence: (rule, through, txid, when) =>
		rule === 'spent_together'
			? `Dépensée avec ${short(through)} dans la transaction ${short(txid)}${when ? ` le ${when}` : ''}.`
			: `A reçu ce qui ressemble à la monnaie de ${short(through)} dans la transaction ${short(txid)}${when ? ` le ${when}` : ''} : une nouvelle adresse du même type, pas le montant rond.`,
	balance: (amount) => `Solde actuel : ${amount}`,
	balanceUnknown: 'Solde non lu',
	firstSeen: (when) => `Vue pour la première fois le ${when}`,
	add: 'Ajouter comme mon portefeuille',
	adding: 'Ajout…',
	added: 'Ajoutée',
	dismiss: 'Pas à moi',
	undismiss: 'Suggérer à nouveau',
	stopped: (stop) =>
		stop === 'hops' ? 'La recherche a suivi ce portefeuille sur quatre étapes et s\'est arrêtée là.'
		: stop === 'addresses' ? 'La recherche s\'est arrêtée à 60 adresses. Appuyez sur Continuer la recherche pour le reste.'
		: stop === 'calls' ? 'La recherche a épuisé son budget d\'appels à l\'explorateur. Appuyez sur Continuer la recherche pour le reste.'
		: '',
	explorerErrors: (n) => (n === 1 ? 'Une adresse n\'a pas pu être lue depuis l\'explorateur ; la liste peut être incomplète.' : `${n} adresses n\'ont pas pu être lues depuis l\'explorateur ; la liste peut être incomplète.`),
	rateLimited: 'Trop de recherches dans la dernière heure. Réessayez plus tard.',
	failed: 'La recherche n\'a pas pu s\'exécuter. Réessayez dans quelques minutes.',
	demoReadOnly: 'Le compte démo peut regarder mais pas ajouter.',
	limitTitle: 'Cette adresse n\'a pas été ajoutée',
	limitBody: (nextCount, planLabel, limit) => `Ajouter cette adresse en ferait votre tin numéro ${nextCount}. Le forfait ${planLabel} en compte ${limit}. Passez à un forfait supérieur pour l\'ajouter. L\'adresse reste dans cette liste.`,
	limitUpgrade: 'Voir les forfaits',
	limitClose: 'Pas maintenant',
	notice: (count, planLabel, limit) =>
		count === 1
			? `1 adresse trouvée par Trouver mes autres adresses n\'a pas été ajoutée : les ${limit} tins du forfait ${planLabel} sont utilisés.`
			: `${count} adresses trouvées par Trouver mes autres adresses n\'ont pas été ajoutées : les ${limit} tins du forfait ${planLabel} sont utilisés.`,
	noticeUpgrade: 'Passer à un forfait supérieur pour l\'ajouter',
	noticeOpen: 'Ouvrir la liste',
	noticeClose: 'Fermer',
	howItWorksTitle: 'Comment ça marche',
	howItWorks: [
		{
			title: 'Ce qui est lu',
			body: 'Seules les transactions signées par ce portefeuille, depuis l\'explorateur public, par adresse. Almstins ne connecte jamais de portefeuille et ne demande jamais de clé. Chaque adresse trouvée est lue de la même façon, jusqu\'à quatre étapes, 60 adresses et 150 appels à l\'explorateur par recherche.',
		},
		{
			title: 'Dépensées ensemble (sûre)',
			body: 'Quand ce portefeuille était une entrée d\'une transaction, les mêmes clés ont signé toutes les entrées, donc les autres adresses d\'entrée sont aussi les vôtres. C\'est la plus ancienne règle du domaine. Un CoinJoin, qui mélange des inconnus à dessein, est ignoré.',
		},
		{
			title: 'Ressemble à de la monnaie (probable)',
			body: 'La plupart des portefeuilles envoient la monnaie d\'un paiement à une toute nouvelle adresse. Une sortie jamais vue auparavant, du même type d\'adresse que les entrées, et qui n\'est pas le montant rond, est probablement cette monnaie. Les portefeuilles diffèrent, donc cela reste une hypothèse.',
		},
		{
			title: 'Ce qui ne peut pas être trouvé',
			body: 'Une adresse de réception qui n\'a jamais dépensé ni reçu de monnaie. Celles-là s\'ajoutent à la main. Une adresse d\'exchange arrête la recherche, car une transaction groupée d\'un exchange ressemblerait sinon à un portefeuille énorme.',
		},
		{
			title: 'Pourquoi c\'est important',
			body: 'Sans ses adresses de monnaie, l\'historique d\'un portefeuille montre la monnaie comme de l\'argent parti puis comme de l\'argent venu de nulle part. Les ajouter donne à chaque pièce son historique complet, ce dont le prix de revient et les registres de l\'année ont besoin.',
		},
	],
};

const MAP: Record<Lang, WalletOwnAddressesLocale> = { en, es, fr };

export function getWalletOwnAddresses(lang: Lang): WalletOwnAddressesLocale {
	return MAP[lang] ?? en;
}
