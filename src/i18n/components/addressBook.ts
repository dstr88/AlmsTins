// The address book on the Addresses page: user-facing strings (EN · ES · FR).
//
// The arrangement is src/lib/addressLabels/directory.ts. Names are the user's own text; callers
// render them as text, never as HTML. The wording says what the user's own records show. It never
// says who is behind an address, and never calls an address safe (tests/addressLabels/addressBookCopy.test.ts).

import type { Lang } from '@/lib/i18n/locale';

export interface AddressBookLocale {
	heading: string;
	description: string;
	searchLabel: string;
	searchPlaceholder: string;
	searchEmpty: string;

	/** Shown when the history could not be read, so there are no counts, dates or connections. */
	historyTooLarge: string;
	historyFailed: string;

	/** The user's own wallets. Never called safe. */
	yoursHeading: string;
	yoursIntro: string;
	yoursEmpty: string;
	addWallet: string;
	namedHeading: string;
	namedIntro: string;
	namedEmpty: string;
	unnamedHeading: string;
	unnamedIntro: string;
	unnamedLeftOut: (n: number) => string;
	exchangesHeading: string;
	exchangesIntro: string;
	appsHeading: string;
	appsIntro: string;
	dangerHeading: string;
	dangerIntro: string;

	/** On a wallet with a red security warning, in place of Copy and QR. */
	readWarning: string;
	qr: string;

	yours: string;
	noName: string;
	nullAddress: string;
	tokenContract: string;
	openEntry: (name: string) => string;
	showQr: (name: string) => string;
	addName: string;
	showMore: (n: number) => string;
	showLess: string;
	/** On an exchange's Show more: addresses waiting for a yes or no. */
	toConfirm: (n: number) => string;

	lastUsed: (date: string) => string;
	neverUsed: string;
	transfers: (n: number) => string;
	callsOnly: (n: number) => string;
	/** The user's own wallet. */
	sendsTo: (names: string) => string;
	paidFrom: (names: string) => string;
	/** Any other address. */
	youPayFrom: (names: string) => string;
	paysYou: (names: string) => string;
	andMore: (n: number) => string;

	lastRecord: (date: string) => string;
	noRecords: string;
	records: (n: number) => string;
	belongsTo: (exchange: string | null) => string;
	youSentHere: (exchange: string | null) => string;
	onlyPaidYou: string;
	noTransfersHere: (exchange: string | null) => string;
	noAddressFound: string;
	addAnAddress: string;
	selfCustody: (app: string) => string;
	guessTitle: (exchange: string) => string;
	guessSent: (amount: string, date: string, exchange: string) => string;
	guessReceived: (amount: string, date: string, exchange: string) => string;
	guessYes: string;
	guessNo: string;

	dustLink: (n: number) => string;
	openQuarantine: string;
	details: string;

	// The window
	ownOnPage: string;
	openDetails: string;
	walletDetails: string;
	qrAndAddress: string;
	contractWarning: string;
	exchangeNoQr: string;
	dangerNoQr: string;
	editBtn: string;
	saveBtn: string;
	savingBtn: string;
	cancelBtn: string;
	notesLabel: string;
	notesPlaceholder: string;
	nameRequired: string;
	actionFailed: string;
}

const en: AddressBookLocale = {
	heading: 'Addresses',
	description: 'Your wallets, the exchanges you use and everyone you have dealt with. A name you give an address here shows everywhere else in Almstins.',
	searchLabel: 'Search your address book',
	searchPlaceholder: 'Search by name, address or note',
	searchEmpty: 'Nothing in your address book matches that.',

	historyTooLarge: 'Your history is too long to read in one go, so the addresses you saved are listed without dates, transfer counts or connections, and addresses you haven’t named are left out.',
	historyFailed: 'Your history couldn’t be read right now, so dates, transfer counts and connections are missing. Reload the page to try again.',

	yoursHeading: 'Your wallets',
	yoursIntro: 'Your own wallets, the most used first. Details has each one’s approvals, history and settings.',
	yoursEmpty: 'No wallets yet. Add your first one.',
	addWallet: 'Add a wallet',
	namedHeading: 'People and wallets you’ve named',
	namedIntro: 'The people, businesses and other wallets you gave a name to.',
	namedEmpty: 'Nobody named yet. Add an address and give it a name.',
	unnamedHeading: 'Not named yet',
	unnamedIntro: 'Addresses you sent to or were paid from. Name the ones you know.',
	unnamedLeftOut: (n) => `${n} more addresses you used less often are not listed here. You can still name one from its transaction.`,
	exchangesHeading: 'Exchanges and imported accounts',
	exchangesIntro: 'An address with a red border belongs to the exchange. Coins sent to it are in the exchange’s hands.',
	appsHeading: 'Apps and contracts',
	appsIntro: 'Not for sending coins to directly. Use the app itself.',
	dangerHeading: 'Danger zone: do not send here',
	dangerIntro: 'Addresses made to look like ones you saved, addresses you quarantined, and addresses you marked Do not send.',

	readWarning: 'Read the warning in Details before you send anything here.',
	qr: 'QR',

	yours: 'Yours',
	noName: 'No name',
	nullAddress: 'Null address. Coins sent here are lost.',
	tokenContract: 'Token contract',
	openEntry: (name) => `Open ${name}`,
	showQr: (name) => `Show the QR code for ${name}`,
	addName: 'Add a name',
	showMore: (n) => `Show ${n} more`,
	showLess: 'Show less',
	toConfirm: (n) => `${n} to confirm`,

	lastUsed: (date) => `Last used ${date}`,
	neverUsed: 'Not in your history',
	transfers: (n) => (n === 1 ? '1 transfer' : `${n} transfers`),
	callsOnly: (n) => (n === 1 ? 'Used once, no coins sent' : `Used ${n} times, no coins sent`),
	sendsTo: (names) => `Sends to ${names}`,
	paidFrom: (names) => `Paid from ${names}`,
	youPayFrom: (names) => `You pay it from ${names}`,
	paysYou: (names) => `It pays ${names}`,
	andMore: (n) => `${n} more`,

	lastRecord: (date) => `Last record ${date}`,
	noRecords: 'No records imported',
	records: (n) => (n === 1 ? '1 record' : `${n} records`),
	belongsTo: (exchange) => (exchange ? `Belongs to ${exchange}, not you` : 'Belongs to the exchange, not you'),
	youSentHere: (exchange) => `You sent here. Exchanges change deposit addresses, so get the current one from ${exchange ?? 'the exchange'} before you send again.`,
	onlyPaidYou: 'This address only paid you. Never send here. Coins sent back may not reach your account.',
	noTransfersHere: (exchange) => `No transfers with it in your history. Get the current deposit address from ${exchange ?? 'the exchange'} before you send.`,
	noAddressFound: 'No address found in your records.',
	addAnAddress: 'Add an address',
	selfCustody: (app) => `You hold the coins in ${app} yourself. Add its addresses as wallets at the top of this page.`,
	guessTitle: (exchange) => `Is this your ${exchange} address?`,
	guessSent: (amount, date, exchange) => `You sent ${amount} here on ${date}, and ${exchange} recorded the same amount arriving around then.`,
	guessReceived: (amount, date, exchange) => `You received ${amount} from it on ${date}, and ${exchange} recorded the same amount leaving around then.`,
	guessYes: 'Yes, save it',
	guessNo: 'No',

	dustLink: (n) => (n === 1 ? '1 address that only sent you tiny amounts is in Quarantine' : `${n} addresses that only sent you tiny amounts are in Quarantine`),
	openQuarantine: 'Open Quarantine',
	details: 'Details',

	ownOnPage: 'This is one of your own wallets.',
	openDetails: 'Open its Details to rename or remove it',
	walletDetails: 'Wallet details',
	qrAndAddress: 'QR code and full address',
	contractWarning: 'This is an app or a contract. Coins sent straight to it can be lost, so use the app itself.',
	exchangeNoQr: 'No QR code is shown for an address that belongs to an exchange.',
	dangerNoQr: 'No QR code or copy button is shown for an address in the Danger zone or in quarantine.',
	editBtn: 'Edit name and notes',
	saveBtn: 'Save',
	savingBtn: 'Saving…',
	cancelBtn: 'Cancel',
	notesLabel: 'Notes (optional)',
	notesPlaceholder: 'Anything you want to remember about this address',
	nameRequired: 'Give it a name first.',
	actionFailed: 'That didn’t work. Try again.',
};

const es: AddressBookLocale = {
	heading: 'Direcciones',
	description: 'Tus billeteras, los exchanges que usas y todos con quienes has tratado. El nombre que le pongas aquí a una dirección aparece en el resto de Almstins.',
	searchLabel: 'Buscar en tu Address Book',
	searchPlaceholder: 'Busca por nombre, dirección o nota',
	searchEmpty: 'Nada en tu Address Book coincide con eso.',

	historyTooLarge: 'Tu historial es demasiado largo para leerlo de una vez, así que las direcciones que guardaste aparecen sin fechas, número de transferencias ni conexiones, y no se muestran las que no tienen nombre.',
	historyFailed: 'No se pudo leer tu historial ahora, así que faltan las fechas, el número de transferencias y las conexiones. Recarga la página para intentarlo de nuevo.',

	yoursHeading: 'Tus billeteras',
	yoursIntro: 'Tus propias billeteras, las más usadas primero. En Detalles están las aprobaciones, el historial y los ajustes de cada una.',
	yoursEmpty: 'Aún no hay billeteras. Añade la primera.',
	addWallet: 'Añadir una billetera',
	namedHeading: 'Personas y billeteras con nombre',
	namedIntro: 'Las personas, los negocios y las demás billeteras a las que pusiste nombre.',
	namedEmpty: 'Aún no hay nadie con nombre. Añade una dirección y ponle nombre.',
	unnamedHeading: 'Sin nombre todavía',
	unnamedIntro: 'Direcciones a las que enviaste o que te pagaron. Ponles nombre a las que conozcas.',
	unnamedLeftOut: (n) => `Hay ${n} direcciones más que usaste menos y no aparecen aquí. Puedes ponerles nombre desde su transacción.`,
	exchangesHeading: 'Exchanges y cuentas importadas',
	exchangesIntro: 'Una dirección con borde rojo pertenece al exchange. Lo que envíes allí queda en manos del exchange.',
	appsHeading: 'Aplicaciones y contratos',
	appsIntro: 'No son para enviarles monedas directamente. Usa la propia aplicación.',
	dangerHeading: 'Zona de peligro: no envíes aquí',
	dangerIntro: 'Direcciones hechas para parecerse a las que guardaste, las que pusiste en cuarentena y las que marcaste No enviar.',

	readWarning: 'Lee la advertencia en Detalles antes de enviar algo aquí.',
	qr: 'QR',

	yours: 'Tuya',
	noName: 'Sin nombre',
	nullAddress: 'Dirección nula. Lo que se envía aquí se pierde.',
	tokenContract: 'Contrato de token',
	openEntry: (name) => `Abrir ${name}`,
	showQr: (name) => `Mostrar el código QR de ${name}`,
	addName: 'Ponerle nombre',
	showMore: (n) => `Mostrar ${n} más`,
	showLess: 'Mostrar menos',
	toConfirm: (n) => `${n} por confirmar`,

	lastUsed: (date) => `Último uso: ${date}`,
	neverUsed: 'No está en tu historial',
	transfers: (n) => (n === 1 ? '1 transferencia' : `${n} transferencias`),
	callsOnly: (n) => (n === 1 ? 'Usada una vez, sin enviar monedas' : `Usada ${n} veces, sin enviar monedas`),
	sendsTo: (names) => `Envía a ${names}`,
	paidFrom: (names) => `Recibe de ${names}`,
	youPayFrom: (names) => `Le pagas desde ${names}`,
	paysYou: (names) => `Paga a ${names}`,
	andMore: (n) => `${n} más`,

	lastRecord: (date) => `Último registro: ${date}`,
	noRecords: 'Sin registros importados',
	records: (n) => (n === 1 ? '1 registro' : `${n} registros`),
	belongsTo: (exchange) => (exchange ? `Pertenece a ${exchange}, no a ti` : 'Pertenece al exchange, no a ti'),
	youSentHere: (exchange) => `Enviaste aquí. Los exchanges cambian las direcciones de depósito, así que pide la actual a ${exchange ?? 'tu exchange'} antes de volver a enviar.`,
	onlyPaidYou: 'Esta dirección solo te pagó. Nunca envíes aquí. Lo que devuelvas puede no llegar a tu cuenta.',
	noTransfersHere: (exchange) => `No hay transferencias con ella en tu historial. Pide la dirección de depósito actual a ${exchange ?? 'tu exchange'} antes de enviar.`,
	noAddressFound: 'No se encontró ninguna dirección en tus registros.',
	addAnAddress: 'Añadir una dirección',
	selfCustody: (app) => `Las monedas en ${app} las guardas tú. Añade sus direcciones como billeteras arriba en esta página.`,
	guessTitle: (exchange) => `¿Es esta tu dirección de ${exchange}?`,
	guessSent: (amount, date, exchange) => `Enviaste ${amount} aquí el ${date}, y ${exchange} registró la llegada de la misma cantidad por esas horas.`,
	guessReceived: (amount, date, exchange) => `Recibiste ${amount} desde ella el ${date}, y ${exchange} registró la salida de la misma cantidad por esas horas.`,
	guessYes: 'Sí, guardarla',
	guessNo: 'No',

	dustLink: (n) => (n === 1 ? '1 dirección que solo te envió cantidades mínimas está en Cuarentena' : `${n} direcciones que solo te enviaron cantidades mínimas están en Cuarentena`),
	openQuarantine: 'Abrir Cuarentena',
	details: 'Detalles',

	ownOnPage: 'Esta es una de tus propias billeteras.',
	openDetails: 'Abre sus Detalles para cambiarle el nombre o eliminarla',
	walletDetails: 'Detalles de la billetera',
	qrAndAddress: 'Código QR y dirección completa',
	contractWarning: 'Es una aplicación o un contrato. Lo que se envía directamente puede perderse, así que usa la propia aplicación.',
	exchangeNoQr: 'No se muestra código QR para una dirección que pertenece a un exchange.',
	dangerNoQr: 'No se muestra código QR ni botón de copiar para una dirección en la Zona de peligro o en cuarentena.',
	editBtn: 'Editar nombre y notas',
	saveBtn: 'Guardar',
	savingBtn: 'Guardando…',
	cancelBtn: 'Cancelar',
	notesLabel: 'Notas (opcional)',
	notesPlaceholder: 'Lo que quieras recordar sobre esta dirección',
	nameRequired: 'Primero ponle un nombre.',
	actionFailed: 'No funcionó. Inténtalo de nuevo.',
};

const fr: AddressBookLocale = {
	heading: 'Adresses',
	description: 'Vos portefeuilles, les exchanges que vous utilisez et tous ceux avec qui vous avez traité. Le nom que vous donnez ici à une adresse apparaît partout ailleurs dans Almstins.',
	searchLabel: 'Rechercher dans votre Address Book',
	searchPlaceholder: 'Rechercher par nom, adresse ou note',
	searchEmpty: 'Rien dans votre Address Book ne correspond.',

	historyTooLarge: 'Votre historique est trop long pour être lu en une fois. Les adresses enregistrées sont donc listées sans dates, nombre de transferts ni liens, et les adresses sans nom n’apparaissent pas.',
	historyFailed: 'Votre historique n’a pas pu être lu pour le moment : les dates, le nombre de transferts et les liens manquent. Rechargez la page pour réessayer.',

	yoursHeading: 'Vos portefeuilles',
	yoursIntro: 'Vos propres portefeuilles, les plus utilisés en premier. Détails réunit les autorisations, l’historique et les réglages de chacun.',
	yoursEmpty: 'Aucun portefeuille pour le moment. Ajoutez le premier.',
	addWallet: 'Ajouter un portefeuille',
	namedHeading: 'Personnes et portefeuilles nommés',
	namedIntro: 'Les personnes, les entreprises et les autres portefeuilles que vous avez nommés.',
	namedEmpty: 'Personne n’est encore nommé. Ajoutez une adresse et donnez-lui un nom.',
	unnamedHeading: 'Pas encore nommées',
	unnamedIntro: 'Des adresses que vous avez payées ou qui vous ont payé. Nommez celles que vous connaissez.',
	unnamedLeftOut: (n) => `${n} autres adresses, moins utilisées, ne sont pas listées ici. Vous pouvez les nommer depuis leur transaction.`,
	exchangesHeading: 'Exchanges et comptes importés',
	exchangesIntro: 'Une adresse bordée de rouge appartient à l’exchange. Ce que vous y envoyez est entre ses mains.',
	appsHeading: 'Applications et contrats',
	appsIntro: 'N’y envoyez pas de cryptos directement. Passez par l’application elle-même.',
	dangerHeading: 'Zone de danger : n’envoyez rien ici',
	dangerIntro: 'Des adresses faites pour ressembler à celles que vous avez enregistrées, celles que vous avez mises en quarantaine et celles que vous avez marquées Ne pas envoyer.',

	readWarning: 'Lisez l’avertissement dans Détails avant d’envoyer quoi que ce soit ici.',
	qr: 'QR',

	yours: 'À vous',
	noName: 'Sans nom',
	nullAddress: 'Adresse nulle. Ce qui y est envoyé est perdu.',
	tokenContract: 'Contrat de jeton',
	openEntry: (name) => `Ouvrir ${name}`,
	showQr: (name) => `Afficher le code QR de ${name}`,
	addName: 'Donner un nom',
	showMore: (n) => `Afficher ${n} de plus`,
	showLess: 'Afficher moins',
	toConfirm: (n) => `${n} à confirmer`,

	lastUsed: (date) => `Dernière utilisation : ${date}`,
	neverUsed: 'Absente de votre historique',
	transfers: (n) => (n === 1 ? '1 transfert' : `${n} transferts`),
	callsOnly: (n) => (n === 1 ? 'Utilisée une fois, sans envoi de cryptos' : `Utilisée ${n} fois, sans envoi de cryptos`),
	sendsTo: (names) => `Envoie à ${names}`,
	paidFrom: (names) => `Reçoit de ${names}`,
	youPayFrom: (names) => `Vous la payez depuis ${names}`,
	paysYou: (names) => `Elle paie ${names}`,
	andMore: (n) => `${n} de plus`,

	lastRecord: (date) => `Dernier enregistrement : ${date}`,
	noRecords: 'Aucun enregistrement importé',
	records: (n) => (n === 1 ? '1 enregistrement' : `${n} enregistrements`),
	belongsTo: (exchange) => (exchange ? `Appartient à ${exchange}, pas à vous` : 'Appartient à l’exchange, pas à vous'),
	youSentHere: (exchange) => `Vous avez envoyé ici. Les exchanges changent leurs adresses de dépôt : demandez l’adresse actuelle à ${exchange ?? 'votre exchange'} avant un nouvel envoi.`,
	onlyPaidYou: 'Cette adresse vous a seulement payé. N’envoyez jamais rien ici. Ce que vous renvoyez peut ne pas arriver sur votre compte.',
	noTransfersHere: (exchange) => `Aucun transfert avec elle dans votre historique. Demandez l’adresse de dépôt actuelle à ${exchange ?? 'votre exchange'} avant d’envoyer.`,
	noAddressFound: 'Aucune adresse trouvée dans vos enregistrements.',
	addAnAddress: 'Ajouter une adresse',
	selfCustody: (app) => `Vous détenez vous-même les cryptos dans ${app}. Ajoutez ses adresses comme portefeuilles en haut de cette page.`,
	guessTitle: (exchange) => `Est-ce votre adresse ${exchange} ?`,
	guessSent: (amount, date, exchange) => `Vous avez envoyé ${amount} ici le ${date}, et ${exchange} a enregistré l’arrivée du même montant à peu près au même moment.`,
	guessReceived: (amount, date, exchange) => `Vous en avez reçu ${amount} le ${date}, et ${exchange} a enregistré le départ du même montant à peu près au même moment.`,
	guessYes: 'Oui, l’enregistrer',
	guessNo: 'Non',

	dustLink: (n) => (n === 1 ? '1 adresse qui ne vous a envoyé que des montants infimes est en Quarantaine' : `${n} adresses qui ne vous ont envoyé que des montants infimes sont en Quarantaine`),
	openQuarantine: 'Ouvrir la Quarantaine',
	details: 'Détails',

	ownOnPage: 'C’est l’un de vos propres portefeuilles.',
	openDetails: 'Ouvrez ses Détails pour le renommer ou le supprimer',
	walletDetails: 'Détails du portefeuille',
	qrAndAddress: 'Code QR et adresse complète',
	contractWarning: 'C’est une application ou un contrat. Ce qui y est envoyé directement peut être perdu : passez par l’application elle-même.',
	exchangeNoQr: 'Aucun code QR n’est affiché pour une adresse qui appartient à un exchange.',
	dangerNoQr: 'Aucun code QR ni bouton de copie n’est affiché pour une adresse de la Zone de danger ou en quarantaine.',
	editBtn: 'Modifier le nom et les notes',
	saveBtn: 'Enregistrer',
	savingBtn: 'Enregistrement…',
	cancelBtn: 'Annuler',
	notesLabel: 'Notes (facultatif)',
	notesPlaceholder: 'Ce que vous voulez retenir sur cette adresse',
	nameRequired: 'Donnez-lui d’abord un nom.',
	actionFailed: 'Cela n’a pas fonctionné. Réessayez.',
};

const LOCALES: Record<Lang, AddressBookLocale> = { en, es, fr };

export function getAddressBook(lang: Lang): AddressBookLocale {
	return LOCALES[lang] ?? en;
}
