// Segwit address format warnings: user-facing strings (EN · ES · FR).
//
// What a bc1…/ltc1… address carries, read by src/lib/segwitAddress.ts: a checksum that catches
// typos, and the version and length of what it pays. One set of words for the wallet checker,
// Verify and adding a wallet (Donnie, Dec 13, 2026). The wording tells people what to do and
// never says Almstins blocks a send: Almstins never sends money.

import type { Lang } from '@/lib/i18n/locale';
import type { SegwitVerdict } from '@/lib/segwitAddress';

type Problem = Exclude<SegwitVerdict, 'ok'>;

export interface AddressFormatLocale {
	/** The warning's bold first line, per verdict. */
	title: Record<Problem, string>;
	/** What it means and what to do, per verdict. */
	body: Record<Problem, string>;
	/** Verify refusing to register the address: "This address can't be registered: …". */
	registerRefusal: (reason: string) => string;
	/** Adding a wallet: the sentence the form prints when the server refuses the address. */
	walletRefusal: Record<Problem, string>;
	/** Verify refusing an address filed under a network it isn't on. `names` are the networks it is on. */
	wrongNetwork: (names: readonly string[]) => string;
	/** The short reason inside registerRefusal, per verdict that Verify refuses. */
	reason: Record<'typo' | 'broken' | 'open', string>;
}

/** "A", "A or B", "A, B or C". */
function listOf(names: readonly string[], or: string): string {
	return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${or} ${names[names.length - 1]}`;
}

const en: AddressFormatLocale = {
	title: {
		open: 'Do not send to this address.',
		typo: 'This address has a typo.',
		broken: 'This isn’t a valid address.',
		'unused-version': 'Bitcoin doesn’t use this kind of address yet.',
	},
	body: {
		open: 'Its format is broken in a way that lets anyone take coins sent to it, without a key. Ask the person for the address again, copied from their wallet.',
		typo: 'One or more characters are wrong. Copy it again from the source instead of typing it.',
		broken: 'It starts like a Bitcoin or Litecoin address, but it isn’t one. Ask for it again.',
		'unused-version': 'Don’t send to it unless you know exactly why you are.',
	},
	registerRefusal: (reason) => `This address can’t be registered: ${reason}. Copy it again from your wallet and paste it here.`,
	wrongNetwork: (names) => names.length === 1
		? `This is a ${names[0]} address. Choose ${names[0]} and add it again.`
		: `This address is for ${listOf(names, 'or')}. Choose the one you’re paid on and add it again.`,
	reason: {
		open: 'its format lets anyone take coins sent to it',
		typo: 'it has a typo',
		broken: 'it isn’t a valid address',
	},
	walletRefusal: {
		open: 'This address can’t be added: its format lets anyone take coins sent to it, so it can’t be a wallet you control. Copy it again from your wallet.',
		typo: 'This address has a typo: one or more characters are wrong. Copy it again from your wallet instead of typing it.',
		broken: 'This isn’t a valid address, even though it starts like one. Copy it again from your wallet.',
		'unused-version': 'This address can’t be added: no wallet makes this kind of address yet. Copy it again from your wallet.',
	},
};

const es: AddressFormatLocale = {
	title: {
		open: 'No envíes a esta dirección.',
		typo: 'Esta dirección tiene un error de escritura.',
		broken: 'Esta no es una dirección válida.',
		'unused-version': 'Bitcoin todavía no usa este tipo de dirección.',
	},
	body: {
		open: 'Su formato está roto de una forma que permite a cualquiera tomar las monedas enviadas, sin clave. Pide la dirección otra vez, copiada desde su billetera.',
		typo: 'Uno o más caracteres están mal. Cópiala otra vez desde el origen en lugar de escribirla.',
		broken: 'Empieza como una dirección de Bitcoin o Litecoin, pero no lo es. Pídela otra vez.',
		'unused-version': 'No envíes a ella a menos que sepas exactamente por qué lo haces.',
	},
	registerRefusal: (reason) => `Esta dirección no se puede registrar: ${reason}. Cópiala otra vez desde tu billetera y pégala aquí.`,
	wrongNetwork: (names) => names.length === 1
		? `Esta es una dirección de ${names[0]}. Elige ${names[0]} y agrégala otra vez.`
		: `Esta dirección es de ${listOf(names, 'o')}. Elige la red en la que te pagan y agrégala otra vez.`,
	reason: {
		open: 'su formato permite a cualquiera tomar las monedas enviadas',
		typo: 'tiene un error de escritura',
		broken: 'no es una dirección válida',
	},
	walletRefusal: {
		open: 'Esta dirección no se puede agregar: su formato permite a cualquiera tomar las monedas enviadas, así que no puede ser una billetera que controles. Cópiala otra vez desde tu billetera.',
		typo: 'Esta dirección tiene un error de escritura: uno o más caracteres están mal. Cópiala otra vez desde tu billetera en lugar de escribirla.',
		broken: 'Esta no es una dirección válida, aunque empiece como una. Cópiala otra vez desde tu billetera.',
		'unused-version': 'Esta dirección no se puede agregar: ninguna billetera crea todavía este tipo de dirección. Cópiala otra vez desde tu billetera.',
	},
};

const fr: AddressFormatLocale = {
	title: {
		open: 'N’envoyez pas à cette adresse.',
		typo: 'Cette adresse contient une faute de frappe.',
		broken: 'Ce n’est pas une adresse valide.',
		'unused-version': 'Bitcoin n’utilise pas encore ce type d’adresse.',
	},
	body: {
		open: 'Son format est cassé d’une façon qui permet à n’importe qui de prendre les fonds envoyés, sans clé. Redemandez l’adresse, copiée depuis le portefeuille.',
		typo: 'Un ou plusieurs caractères sont faux. Copiez-la de nouveau depuis la source au lieu de la taper.',
		broken: 'Elle commence comme une adresse Bitcoin ou Litecoin, mais n’en est pas une. Redemandez-la.',
		'unused-version': 'N’y envoyez rien sauf si vous savez exactement pourquoi.',
	},
	registerRefusal: (reason) => `Cette adresse ne peut pas être enregistrée : ${reason}. Copiez-la de nouveau depuis votre portefeuille et collez-la ici.`,
	wrongNetwork: (names) => names.length === 1
		? `C’est une adresse ${names[0]}. Choisissez ${names[0]} et ajoutez-la de nouveau.`
		: `Cette adresse est pour ${listOf(names, 'ou')}. Choisissez le réseau sur lequel on vous paie et ajoutez-la de nouveau.`,
	reason: {
		open: 'son format permet à n’importe qui de prendre les fonds envoyés',
		typo: 'elle contient une faute de frappe',
		broken: 'ce n’est pas une adresse valide',
	},
	walletRefusal: {
		open: 'Cette adresse ne peut pas être ajoutée : son format permet à n’importe qui de prendre les fonds envoyés, elle ne peut donc pas être un portefeuille que vous contrôlez. Copiez-la de nouveau depuis votre portefeuille.',
		typo: 'Cette adresse contient une faute de frappe : un ou plusieurs caractères sont faux. Copiez-la de nouveau depuis votre portefeuille au lieu de la taper.',
		broken: 'Ce n’est pas une adresse valide, même si elle en a l’air. Copiez-la de nouveau depuis votre portefeuille.',
		'unused-version': 'Cette adresse ne peut pas être ajoutée : aucun portefeuille ne crée encore ce type d’adresse. Copiez-la de nouveau depuis votre portefeuille.',
	},
};

const MAP: Record<Lang, AddressFormatLocale> = { en, es, fr };

export function getAddressFormat(lang: Lang): AddressFormatLocale {
	return MAP[lang] ?? en;
}

/** Verify refusing an address, in full: "This address can't be registered: it has a typo. …" */
export function registerRefusalText(verdict: 'typo' | 'broken' | 'open', lang: Lang): string {
	const t = getAddressFormat(lang);
	return t.registerRefusal(t.reason[verdict]);
}

/** Verify refusing an address filed under the wrong network: "This is a Tron address. …" */
export function wrongNetworkText(names: readonly string[], lang: Lang): string {
	return getAddressFormat(lang).wrongNetwork(names);
}

/** Adding a wallet refusing an address: the sentence the add form prints. */
export function walletRefusalText(verdict: Problem, lang: Lang): string {
	return getAddressFormat(lang).walletRefusal[verdict];
}
