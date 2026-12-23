// The Verify dashboard's one form for adding payment addresses and links (EN · ES · FR).
// Component: src/components/verify/PaymentAddressForm.tsx. What was pasted is read by
// src/lib/paymentAddressInput.ts.

import type { Lang } from '@/lib/i18n/locale';
import type { PaymentProblemReason } from '@/lib/paymentAddressInput';

export interface VerifyPaymentFormLocale {
	title: string;
	hint: string;
	boxLabel: string;
	boxPlaceholder: string;
	/** Above the list of what was read. */
	readTitle: string;
	kindLink: string;
	kindCode: string;
	/** The select, when the address fits more than one network. */
	chooseNetwork: string;
	networkLabel: (address: string) => string;
	nameLabel: (address: string) => string;
	namePlaceholder: string;
	/** An address with no check of its own against a typing mistake. */
	compare: string;
	add: (n: number) => string;
	adding: string;
	/** Beside the button while a network is still to be chosen. */
	stillToChoose: (n: number) => string;
	/** Above the text that could not be read. It stays in the box. */
	problemsTitle: string;
	problem: Record<Exclude<PaymentProblemReason, 'network'>, string>;
	problemNetwork: (names: string) => string;
	added: (n: number) => string;
	/** After adding: what is left to do. */
	addedNext: string;
}

const en: VerifyPaymentFormLocale = {
	title: 'Add payment addresses',
	hint: 'Paste a wallet address or a payment link. For several, put each one on its own line. A name beside it is kept as your label.',
	boxLabel: 'Wallet addresses and payment links',
	boxPlaceholder: 'Paste here',
	readTitle: 'What Almstins read',
	kindLink: 'Payment link',
	kindCode: 'Payment QR',
	chooseNetwork: 'Choose a network',
	networkLabel: (a) => `Network for ${a}`,
	nameLabel: (a) => `Label for ${a}`,
	namePlaceholder: 'Label (optional)',
	compare: 'This kind of address can’t show a typing mistake. Compare it with your wallet, letter by letter.',
	add: (n) => (n === 1 ? 'Add this one' : `Add these ${n}`),
	adding: 'Adding…',
	stillToChoose: (n) => (n === 1 ? 'Choose a network for one address first.' : `Choose a network for ${n} addresses first.`),
	problemsTitle: 'Not added. These stay in the box.',
	problem: {
		nothing: 'There is no address or link here.',
		typo: 'One or more characters are wrong. Copy it again from your wallet.',
		broken: 'This isn’t a whole address. Copy it again from your wallet.',
		open: 'Its format lets anyone take coins sent to it. Copy it again from your wallet.',
		twice: 'It’s in the box twice, so it’s listed once.',
	},
	problemNetwork: (names) => `The mark names a network this address isn’t on. It is on ${names}.`,
	added: (n) => (n === 1 ? '1 added.' : `${n} added.`),
	addedNext: 'Adding doesn’t prove an address is yours. Use Prove beside each one below.',
};

const es: VerifyPaymentFormLocale = {
	title: 'Agregar direcciones de cobro',
	hint: 'Pega una dirección de billetera o un enlace de pago. Si son varios, pon cada uno en su propia línea. Un nombre al lado se guarda como tu etiqueta.',
	boxLabel: 'Direcciones de billetera y enlaces de pago',
	boxPlaceholder: 'Pega aquí',
	readTitle: 'Lo que leyó Almstins',
	kindLink: 'Enlace de pago',
	kindCode: 'QR de pago',
	chooseNetwork: 'Elige una red',
	networkLabel: (a) => `Red de ${a}`,
	nameLabel: (a) => `Etiqueta de ${a}`,
	namePlaceholder: 'Etiqueta (opcional)',
	compare: 'Este tipo de dirección no permite detectar un error de escritura. Compárala con tu billetera, letra por letra.',
	add: (n) => (n === 1 ? 'Agregar esta' : `Agregar estas ${n}`),
	adding: 'Agregando…',
	stillToChoose: (n) => (n === 1 ? 'Primero elige la red de una dirección.' : `Primero elige la red de ${n} direcciones.`),
	problemsTitle: 'No se agregaron. Se quedan en el cuadro.',
	problem: {
		nothing: 'Aquí no hay ninguna dirección ni enlace.',
		typo: 'Uno o más caracteres están mal. Cópiala otra vez desde tu billetera.',
		broken: 'No es una dirección completa. Cópiala otra vez desde tu billetera.',
		open: 'Su formato permite a cualquiera tomar las monedas enviadas. Cópiala otra vez desde tu billetera.',
		twice: 'Está dos veces en el cuadro, así que aparece una sola vez.',
	},
	problemNetwork: (names) => `La marca nombra una red en la que esta dirección no está. Está en ${names}.`,
	added: (n) => (n === 1 ? '1 agregada.' : `${n} agregadas.`),
	addedNext: 'Agregar una dirección no demuestra que sea tuya. Usa Probar junto a cada una, más abajo.',
};

const fr: VerifyPaymentFormLocale = {
	title: 'Ajouter des adresses de paiement',
	hint: 'Collez une adresse de portefeuille ou un lien de paiement. S’il y en a plusieurs, mettez chacun sur sa propre ligne. Un nom à côté est gardé comme libellé.',
	boxLabel: 'Adresses de portefeuille et liens de paiement',
	boxPlaceholder: 'Collez ici',
	readTitle: 'Ce qu’Almstins a lu',
	kindLink: 'Lien de paiement',
	kindCode: 'QR de paiement',
	chooseNetwork: 'Choisissez un réseau',
	networkLabel: (a) => `Réseau de ${a}`,
	nameLabel: (a) => `Libellé de ${a}`,
	namePlaceholder: 'Libellé (facultatif)',
	compare: 'Ce type d’adresse ne permet pas de voir une faute de frappe. Comparez-la avec votre portefeuille, lettre par lettre.',
	add: (n) => (n === 1 ? 'Ajouter celle-ci' : `Ajouter ces ${n}`),
	adding: 'Ajout…',
	stillToChoose: (n) => (n === 1 ? 'Choisissez d’abord le réseau d’une adresse.' : `Choisissez d’abord le réseau de ${n} adresses.`),
	problemsTitle: 'Non ajoutés. Ils restent dans le cadre.',
	problem: {
		nothing: 'Il n’y a ni adresse ni lien ici.',
		typo: 'Un ou plusieurs caractères sont faux. Copiez-la de nouveau depuis votre portefeuille.',
		broken: 'Ce n’est pas une adresse entière. Copiez-la de nouveau depuis votre portefeuille.',
		open: 'Son format permet à n’importe qui de prendre les fonds envoyés. Copiez-la de nouveau depuis votre portefeuille.',
		twice: 'Elle est deux fois dans le cadre, elle n’apparaît donc qu’une fois.',
	},
	problemNetwork: (names) => `La marque nomme un réseau sur lequel cette adresse n’est pas. Elle est sur ${names}.`,
	added: (n) => (n === 1 ? '1 ajoutée.' : `${n} ajoutées.`),
	addedNext: 'Ajouter une adresse ne prouve pas qu’elle est à vous. Utilisez Prouver à côté de chacune, plus bas.',
};

const MAP: Record<Lang, VerifyPaymentFormLocale> = { en, es, fr };
export const getVerifyPaymentForm = (lang: Lang): VerifyPaymentFormLocale => MAP[lang] ?? en;
