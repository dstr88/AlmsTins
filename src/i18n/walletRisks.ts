// Security warnings on the user's own wallets (EN · ES · FR): the address book window, the wallet
// card, the Wallet & Site Checker, the Vault, and the risk sentences of the warning email
// (src/i18n/emails/walletRisk.ts). Rules: src/lib/walletRisks/rules.ts.
//
// Never calls a wallet safe, secure or protected, in any language (tests/walletRisks/copy.test.ts):
// no warning is "not an all-clear", and a check that couldn't finish says so. No em dashes. ES and FR
// are first-pass; crypto words (wallet, revoke.cash, network names) stay as the other pages have them.

import type { Lang } from '@/lib/i18n/locale';
import { CHAINS } from '@/lib/chains';
import type { WalletRisk } from '@/lib/walletRisks/rules';

export interface RiskText {
	what: string;
	fix: string;
}

export interface WalletRisksLocale {
	lang: Lang;
	redTitle: string;
	amberTitle: string;
	/** What the risk is and what to do. Contract names come from the chain, so the email leaves them out. */
	risk: (r: WalletRisk, names?: boolean) => RiskText;
	revokeLink: (chain: string) => string;
	contractLink: string;
	// The window
	showAnyway: string;
	qrHidden: string;
	cantStop: string;
	// What the last check says when there is no warning
	noWarning: (date: string) => string;
	notChecked: string;
	unfinished: (chains: string) => string;
	noChecksHere: string;
	unavailable: string;
	// The question about old Bitcoin and Litecoin wallets
	question: string;
	questionWhy: string;
	yes: string;
	no: string;
	answeredNo: string;
	answeredYes: string;
	changeAnswer: string;
	saveFailed: string;
	// The Addresses page
	pill: string;
	// The checker
	checkerTitle: (name: string) => string;
	// The Vault
	vaultTitle: string;
	vaultAmount: (usd: string) => string;
	vaultAmountUnknown: string;
	vaultOpen: string;
	vaultAmber: (n: number) => string;
	// The switch on the Alerts page
	alertHeading: string;
	alertText: string;
	alertLabel: string;
	alertFailed: string;
}

export const riskChainName = (chain: string): string => CHAINS[chain as keyof typeof CHAINS]?.name ?? chain;

const list = (lang: Lang, items: readonly string[]): string => new Intl.ListFormat(lang, { type: 'conjunction' }).format(items);

export const en: WalletRisksLocale = {
	lang: 'en',
	redTitle: "Don't send coins to this wallet yet",
	amberTitle: 'Something to fix on this wallet',
	risk: (r, names = true) => {
		switch (r.code) {
			case 'delegation':
				return {
					what: `On ${riskChainName(r.chain)} this wallet runs the code of a contract that security sources flag${names && r.name ? ` (${r.name})` : ''}. Coins you send there could be taken as they arrive.`,
					fix: 'Clear the delegation in your own wallet app first, or use another wallet.',
				};
			case 'approval':
				return {
					what: `On ${riskChainName(r.chain)} a contract that security sources flag${names && r.name ? ` (${r.name})` : ''} can still take ${names ? list('en', r.tokens) : 'tokens'} from this wallet.`,
					fix: 'Cancel that approval on revoke.cash before you send anything more.',
				};
			case 'browser':
				return {
					what: 'You said this wallet was made on a website or in a browser. Some of that software, before 2016, made keys that can be guessed.',
					fix: 'Make a new wallet and move the coins there.',
				};
			case 'revoke_first':
				return {
					what: `${r.count === 1 ? '1 approval' : `${r.count} approvals`} on ${list('en', r.chains.map(riskChainName))} should be canceled first: each one is unlimited, covers a whole collection, or is for a contract nobody has used in a year.`,
					fix: "Cancel them on revoke.cash. The Approvals section in the wallet's Details on the Addresses page lists each one.",
				};
			case 'key_visible':
				return {
					what: "This address's public key is already on the chain, and coins are still there. No computer can use that today. A future quantum computer might.",
					fix: 'Move the coins to a new address when it suits you.',
				};
		}
	},
	revokeLink: (c) => `Open revoke.cash for ${c}`,
	contractLink: 'See the contract',
	showAnyway: 'Show it anyway',
	qrHidden: 'The QR code and the copy button are hidden because of this warning.',
	cantStop: "Almstins only warns you. It can't stop a transfer.",
	noWarning: (d) => `No warning came up in the last check, ${d}. That is not an all-clear.`,
	notChecked: "Almstins hasn't checked this wallet for security risks yet.",
	unfinished: (c) => `The last check couldn't read everything on ${c}, so a risk there may be missing.`,
	noChecksHere: 'Almstins has no security check for this network.',
	unavailable: "The security warnings couldn't be loaded, so one may be missing here.",
	question: 'Was this wallet made on a website or in a browser?',
	questionWhy: "It was first used before 2016, when some of that software made weak keys. The address doesn't show how it was made, so nobody has checked this until you answer.",
	yes: 'Yes',
	no: 'No',
	answeredNo: "You said this wallet wasn't made on a website or in a browser.",
	answeredYes: 'You said this wallet was made on a website or in a browser.',
	changeAnswer: 'Change the answer',
	saveFailed: "Your answer couldn't be saved. Try again.",
	pill: 'Security warning',
	checkerTitle: (name) => `This is your own wallet, ${name}`,
	vaultTitle: 'You have coins in a wallet with a security risk',
	vaultAmount: (usd) => `about ${usd} at the last balance read`,
	vaultAmountUnknown: 'coins there now',
	vaultOpen: 'Open this wallet',
	vaultAmber: (n) => (n === 1 ? '1 wallet has something to fix when it suits you' : `${n} wallets have something to fix when it suits you`),
	alertHeading: 'Wallet security warnings',
	alertText: 'One email for each serious risk Almstins finds on a wallet of yours that holds funds, such as an approval for a flagged contract. The same warning shows at the top of the Vault, with or without the email.',
	alertLabel: 'Email me when one of my wallets gets a red warning',
	alertFailed: "The change couldn't be saved. Try again.",
};

export const es: WalletRisksLocale = {
	lang: 'es',
	redTitle: 'No envíes monedas a esta wallet todavía',
	amberTitle: 'Hay algo que corregir en esta wallet',
	risk: (r, names = true) => {
		switch (r.code) {
			case 'delegation':
				return {
					what: `En ${riskChainName(r.chain)} esta wallet ejecuta el código de un contrato que las fuentes de seguridad marcan${names && r.name ? ` (${r.name})` : ''}. Las monedas que envíes ahí podrían ser tomadas al llegar.`,
					fix: 'Primero quita la delegación en tu propia app de wallet, o usa otra wallet.',
				};
			case 'approval':
				return {
					what: `En ${riskChainName(r.chain)} un contrato que las fuentes de seguridad marcan${names && r.name ? ` (${r.name})` : ''} todavía puede tomar ${names ? list('es', r.tokens) : 'tokens'} de esta wallet.`,
					fix: 'Cancela esa aprobación en revoke.cash antes de enviar nada más.',
				};
			case 'browser':
				return {
					what: 'Dijiste que esta wallet se creó en un sitio web o en un navegador. Parte de ese software, antes de 2016, creaba claves que se pueden adivinar.',
					fix: 'Crea una wallet nueva y mueve las monedas allí.',
				};
			case 'revoke_first':
				return {
					what: `${r.count === 1 ? '1 aprobación' : `${r.count} aprobaciones`} en ${list('es', r.chains.map(riskChainName))} conviene cancelar primero: cada una es ilimitada, cubre una colección entera o es para un contrato que nadie ha usado en un año.`,
					fix: 'Cancélalas en revoke.cash. La sección Aprobaciones, en los Detalles de la wallet en la página Direcciones, muestra cada una.',
				};
			case 'key_visible':
				return {
					what: 'La clave pública de esta dirección ya está en la cadena y todavía hay monedas ahí. Hoy ningún ordenador puede aprovecharla. Un futuro ordenador cuántico quizá sí.',
					fix: 'Mueve las monedas a una dirección nueva cuando te convenga.',
				};
		}
	},
	revokeLink: (c) => `Abrir revoke.cash para ${c}`,
	contractLink: 'Ver el contrato',
	showAnyway: 'Mostrar de todos modos',
	qrHidden: 'El código QR y el botón de copiar están ocultos por este aviso.',
	cantStop: 'Almstins solo te avisa. No puede detener una transferencia.',
	noWarning: (d) => `La última revisión, ${d}, no encontró ningún aviso. Eso no significa que no haya riesgos.`,
	notChecked: 'Almstins todavía no ha revisado los riesgos de seguridad de esta wallet.',
	unfinished: (c) => `La última revisión no pudo leer todo en ${c}, así que puede faltar un riesgo ahí.`,
	noChecksHere: 'Almstins no tiene una revisión de seguridad para esta red.',
	unavailable: 'No se pudieron cargar los avisos de seguridad, así que puede faltar alguno aquí.',
	question: '¿Esta wallet se creó en un sitio web o en un navegador?',
	questionWhy: 'Se usó por primera vez antes de 2016, cuando parte de ese software creaba claves débiles. La dirección no muestra cómo se creó, así que nadie lo ha comprobado hasta que respondas.',
	yes: 'Sí',
	no: 'No',
	answeredNo: 'Dijiste que esta wallet no se creó en un sitio web ni en un navegador.',
	answeredYes: 'Dijiste que esta wallet se creó en un sitio web o en un navegador.',
	changeAnswer: 'Cambiar la respuesta',
	saveFailed: 'No se pudo guardar tu respuesta. Inténtalo de nuevo.',
	pill: 'Aviso de seguridad',
	checkerTitle: (name) => `Esta es tu propia wallet, ${name}`,
	vaultTitle: 'Tienes monedas en una wallet con un riesgo de seguridad',
	vaultAmount: (usd) => `unos ${usd} en la última lectura del saldo`,
	vaultAmountUnknown: 'hay monedas ahí ahora',
	vaultOpen: 'Abrir esta wallet',
	vaultAmber: (n) => (n === 1 ? '1 wallet tiene algo que corregir cuando te convenga' : `${n} wallets tienen algo que corregir cuando te convenga`),
	alertHeading: 'Avisos de seguridad de tus wallets',
	alertText: 'Un correo por cada riesgo grave que Almstins encuentre en una wallet tuya con fondos, como una aprobación para un contrato marcado. El mismo aviso aparece arriba en el Vault, con o sin el correo.',
	alertLabel: 'Envíame un correo cuando una de mis wallets tenga un aviso rojo',
	alertFailed: 'No se pudo guardar el cambio. Inténtalo de nuevo.',
};

export const fr: WalletRisksLocale = {
	lang: 'fr',
	redTitle: "N'envoyez pas encore de fonds vers ce portefeuille",
	amberTitle: 'Un point à corriger sur ce portefeuille',
	risk: (r, names = true) => {
		switch (r.code) {
			case 'delegation':
				return {
					what: `Sur ${riskChainName(r.chain)}, ce portefeuille exécute le code d'un contrat signalé par des sources de sécurité${names && r.name ? ` (${r.name})` : ''}. Les fonds que vous y envoyez pourraient être pris dès leur arrivée.`,
					fix: "Retirez d'abord la délégation dans votre propre application de portefeuille, ou utilisez un autre portefeuille.",
				};
			case 'approval':
				return {
					what: `Sur ${riskChainName(r.chain)}, un contrat signalé par des sources de sécurité${names && r.name ? ` (${r.name})` : ''} peut encore prendre ${names ? list('fr', r.tokens) : 'des jetons'} dans ce portefeuille.`,
					fix: "Annulez cette autorisation sur revoke.cash avant d'envoyer quoi que ce soit d'autre.",
				};
			case 'browser':
				return {
					what: "Vous avez indiqué que ce portefeuille a été créé sur un site web ou dans un navigateur. Avant 2016, une partie de ces logiciels créait des clés qu'on peut deviner.",
					fix: 'Créez un nouveau portefeuille et transférez-y les fonds.',
				};
			case 'revoke_first':
				return {
					what: `${r.count === 1 ? '1 autorisation' : `${r.count} autorisations`} sur ${list('fr', r.chains.map(riskChainName))} à annuler en premier : chacune est illimitée, couvre une collection entière ou concerne un contrat que personne n'a utilisé depuis un an.`,
					fix: 'Annulez-les sur revoke.cash. La section Autorisations, dans les Détails du portefeuille sur la page Adresses, les liste une par une.',
				};
			case 'key_visible':
				return {
					what: "La clé publique de cette adresse est déjà sur la chaîne, et des fonds s'y trouvent encore. Aucun ordinateur ne peut s'en servir aujourd'hui. Un futur ordinateur quantique le pourrait peut-être.",
					fix: 'Transférez les fonds vers une nouvelle adresse quand cela vous convient.',
				};
		}
	},
	revokeLink: (c) => `Ouvrir revoke.cash pour ${c}`,
	contractLink: 'Voir le contrat',
	showAnyway: 'Afficher quand même',
	qrHidden: 'Le code QR et le bouton de copie sont masqués à cause de cet avertissement.',
	cantStop: 'Almstins vous avertit seulement. Il ne peut pas arrêter un transfert.',
	noWarning: (d) => `La dernière vérification, ${d}, n'a donné aucun avertissement. Cela ne veut pas dire qu'il n'y a aucun risque.`,
	notChecked: "Almstins n'a pas encore vérifié les risques de sécurité de ce portefeuille.",
	unfinished: (c) => `La dernière vérification n'a pas pu tout lire sur ${c}, un risque peut donc y manquer.`,
	noChecksHere: "Almstins n'a pas de vérification de sécurité pour ce réseau.",
	unavailable: "Les avertissements de sécurité n'ont pas pu être chargés, il peut donc en manquer un ici.",
	question: 'Ce portefeuille a-t-il été créé sur un site web ou dans un navigateur ?',
	questionWhy: "Il a été utilisé pour la première fois avant 2016, quand une partie de ces logiciels créait des clés faibles. L'adresse ne montre pas comment il a été créé, donc personne ne l'a vérifié tant que vous n'avez pas répondu.",
	yes: 'Oui',
	no: 'Non',
	answeredNo: "Vous avez indiqué que ce portefeuille n'a pas été créé sur un site web ni dans un navigateur.",
	answeredYes: 'Vous avez indiqué que ce portefeuille a été créé sur un site web ou dans un navigateur.',
	changeAnswer: 'Changer la réponse',
	saveFailed: "Votre réponse n'a pas pu être enregistrée. Réessayez.",
	pill: 'Avertissement de sécurité',
	checkerTitle: (name) => `C'est votre propre portefeuille, ${name}`,
	vaultTitle: 'Vous avez des fonds dans un portefeuille qui présente un risque de sécurité',
	vaultAmount: (usd) => `environ ${usd} à la dernière lecture du solde`,
	vaultAmountUnknown: "des fonds s'y trouvent en ce moment",
	vaultOpen: 'Ouvrir ce portefeuille',
	vaultAmber: (n) => (n === 1 ? '1 portefeuille a un point à corriger quand cela vous convient' : `${n} portefeuilles ont un point à corriger quand cela vous convient`),
	alertHeading: 'Avertissements de sécurité sur vos portefeuilles',
	alertText: "Un e-mail pour chaque risque grave qu'Almstins trouve sur un de vos portefeuilles qui contient des fonds, comme une autorisation donnée à un contrat signalé. Le même avertissement s'affiche en haut du Vault, avec ou sans l'e-mail.",
	alertLabel: "M'envoyer un e-mail quand un de mes portefeuilles reçoit un avertissement rouge",
	alertFailed: "Le changement n'a pas pu être enregistré. Réessayez.",
};

const MAP: Record<Lang, WalletRisksLocale> = { en, es, fr };
export const getWalletRisks = (lang: Lang): WalletRisksLocale => MAP[lang] ?? en;
