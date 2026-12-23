// Quarantine: user-facing strings (EN · ES · FR).
//
// Phase 4 of the poisoning-warnings plan (src/lib/quarantine.ts). Named by Donnie, Nov 17, 2026.
// The wording says what a pattern suggests, never that a crime happened. `label` and wallet names
// are the user's own text; callers render them as text, never as HTML.

import type { Lang } from '@/lib/i18n/locale';
import type { QuarantineReason } from '@/lib/quarantineReasons';

export interface QuarantineLocale {
	button: string;
	buttonCount: (n: number) => string;
	buttonTitle: string;
	modalTitle: (wallet: string) => string;
	pageTitle: string;
	eyebrow: string;
	heading: string;
	description: string;
	close: string;
	/** Under a look-alike's address, whose copied characters are in red. */
	copiedFrom: (label: string) => string;
	/** The same three for an address the user never named but sent money to. */
	copiedFromSentTo: string;
	sentTo: string;
	sentToCaption: string;
	emptyWallet: string;
	emptyAll: string;
	seeAll: string;
	link: (n: number) => string;
	reasonDustOnly: string;
	reasonLookalike: (label: string) => string;
	reasonBoth: (label: string) => string;
	reasonByUser: string;
	firstSeen: (date: string) => string;
	sentIn: (usd: string, n: number) => string;
	releaseBtn: string;
	toQuarantineBtn: string;
	toQuarantineTitle: string;
	releasedBadge: string;
	confirmTitle: string;
	confirmLookalike: (label: string) => string;
	confirmDustOnly: string;
	confirmByUser: string;
	thisAddress: string;
	savedAs: (label: string) => string;
	nameLabel: string;
	namePlaceholder: string;
	keep: string;
	release: string;
	releasing: string;
	releaseFailed: string;
	quarantineFailed: string;
	backToAddresses: string;
	/** Needs Attention: items with quarantined addresses, set aside behind "Show". */
	needsAttentionHidden: (n: number) => string;
	show: string;
	hiddenReason: (signal: string) => string;
	/** The prompt that asks why, before an address goes to quarantine. */
	promptTitle: string;
	promptOptional: string;
	promptKept: string;
	/** The choices, in the user's own voice: a claim the user makes, never one Almstins makes. */
	reasons: Record<QuarantineReason, string>;
	noteLabel: string;
	notePlaceholder: string;
	move: string;
	moving: string;
	cancel: string;
	ownWallet: string;
	notAnAddress: string;
	/** What the list shows of the user's own quarantine. */
	reasonGiven: (reason: string) => string;
	quarantinedOn: (date: string) => string;
	wasSavedAs: (label: string) => string;
	yourNote: string;
	savedNotes: string;
	comesBack: (what: { notes: boolean; mark: boolean }) => string;
}

const en: QuarantineLocale = {
	button: 'Quarantine',
	buttonCount: (n) => `Quarantine · ${n}`,
	buttonTitle: 'Addresses kept apart for this wallet: look-alikes of addresses you saved or sent money to, senders of tiny amounts, and any you quarantined',
	modalTitle: (wallet) => `Quarantine · ${wallet}`,
	pageTitle: 'Quarantine | Almstins',
	eyebrow: 'Kept apart',
	heading: 'Quarantine',
	description:
		"Addresses that have only ever sent you tiny amounts, or that look like one in your address book or one you have sent money to but aren't, a common setup for address poisoning, and addresses you quarantined yourself (☠). They are kept apart from your address book. Nothing is deleted, and the transactions stay in your history.",
	close: 'Close',
	copiedFrom: (label) => `In red: the characters that match ${label}.`,
	copiedFromSentTo: 'In red: the characters that match an address you have sent money to.',
	sentTo: 'an address you have sent money to',
	sentToCaption: 'You have sent money to',
	emptyWallet: 'Nothing in quarantine for this wallet.',
	emptyAll: 'Nothing in quarantine.',
	seeAll: 'See all wallets',
	link: (n) => (n === 1 ? '1 address in quarantine' : `${n} addresses in quarantine`),
	reasonDustOnly: 'Has only ever sent you tiny amounts',
	reasonLookalike: (label) => `Looks like ${label}, but is a different address`,
	reasonBoth: (label) => `Looks like ${label}, and has only ever sent you tiny amounts`,
	reasonByUser: 'You quarantined it',
	firstSeen: (date) => `First seen ${date}`,
	sentIn: (usd, n) => `${n} ${n === 1 ? 'transfer' : 'transfers'}, ${usd} in`,
	releaseBtn: 'Release to address book',
	toQuarantineBtn: 'To quarantine',
	toQuarantineTitle: 'Move this address to quarantine',
	releasedBadge: 'released from quarantine',
	confirmTitle: 'Are you sure?',
	confirmLookalike: (label) =>
		`This address looks like ${label} but is different in the highlighted characters. Addresses like this are often used in address poisoning. Release it to your address book anyway?`,
	confirmDustOnly:
		'This address has only ever sent you tiny amounts, a common setup for address poisoning. Release it to your address book anyway?',
	confirmByUser: 'You quarantined this address yourself. Release it to your address book?',
	thisAddress: 'This address',
	savedAs: (label) => `Saved as ${label}`,
	nameLabel: 'Give it a name',
	namePlaceholder: 'e.g. Venmo deposit',
	keep: 'Keep it in quarantine',
	release: 'Release it',
	releasing: 'Releasing…',
	releaseFailed: 'Could not release the address. Try again.',
	quarantineFailed: 'Could not quarantine the address. Try again.',
	backToAddresses: 'Back to Addresses',
	needsAttentionHidden: (n) => (n === 1 ? '1 item with a quarantined address is hidden' : `${n} items with quarantined addresses are hidden`),
	show: 'Show',
	hiddenReason: (signal) => (signal === 'quarantined' ? '☠ You quarantined this address' : signal === 'dust-only' ? '⚠ Address only ever sent you tiny amounts' : '⚠ Address looks like one you saved or sent money to'),
	promptTitle: 'Why are you quarantining this address?',
	promptOptional: 'You can skip this. Your answer stays in your account.',
	promptKept: 'If it is in your address book, its name and notes are kept and come back if you release it.',
	reasons: {
		lookalike: 'Looks like an address I use',
		unexpected: "Sent me something I didn't expect",
		scam: 'Scam or suspicious',
		other: 'Other',
	},
	noteLabel: 'Note (optional)',
	notePlaceholder: 'e.g. arrived the day after I paid my exchange',
	move: 'Move to quarantine',
	moving: 'Moving…',
	cancel: 'Cancel',
	ownWallet: "This is one of your own wallets, so it can't go to quarantine.",
	notAnAddress: "This isn't a blockchain address, so it can't go to quarantine.",
	reasonGiven: (reason) => `You quarantined it: ${reason}`,
	quarantinedOn: (date) => `Quarantined ${date}`,
	wasSavedAs: (label) => `Was saved as ${label}`,
	yourNote: 'Your note',
	savedNotes: 'Address book notes',
	comesBack: ({ notes, mark }) =>
		notes && mark ? 'Its notes and "Do not send" mark come back with it.' : mark ? 'Its "Do not send" mark comes back with it.' : 'Its notes come back with it.',
};

const es: QuarantineLocale = {
	button: 'Cuarentena',
	buttonCount: (n) => `Cuarentena · ${n}`,
	buttonTitle: 'Direcciones apartadas para esta billetera: imitaciones de direcciones que guardaste o a las que enviaste dinero, remitentes de cantidades mínimas y las que pusiste en cuarentena',
	modalTitle: (wallet) => `Cuarentena · ${wallet}`,
	pageTitle: 'Cuarentena | Almstins',
	eyebrow: 'Aparte',
	heading: 'Cuarentena',
	description:
		'Direcciones que solo te han enviado cantidades mínimas, o que se parecen a una de tu Address Book o a una a la que has enviado dinero sin serlo, una preparación habitual del envenenamiento de direcciones, y las que pusiste tú en cuarentena (☠). Se guardan aparte de tu Address Book. No se borra nada, y las transacciones siguen en tu historial.',
	close: 'Cerrar',
	copiedFrom: (label) => `En rojo: los caracteres que coinciden con ${label}.`,
	copiedFromSentTo: 'En rojo: los caracteres que coinciden con una dirección a la que has enviado dinero.',
	sentTo: 'una dirección a la que has enviado dinero',
	sentToCaption: 'Has enviado dinero a',
	emptyWallet: 'No hay nada en cuarentena para esta billetera.',
	emptyAll: 'No hay nada en cuarentena.',
	seeAll: 'Ver todas las billeteras',
	link: (n) => (n === 1 ? '1 dirección en cuarentena' : `${n} direcciones en cuarentena`),
	reasonDustOnly: 'Solo te ha enviado cantidades mínimas',
	reasonLookalike: (label) => `Se parece a ${label}, pero es una dirección distinta`,
	reasonBoth: (label) => `Se parece a ${label} y solo te ha enviado cantidades mínimas`,
	reasonByUser: 'La pusiste tú en cuarentena',
	firstSeen: (date) => `Vista por primera vez el ${date}`,
	sentIn: (usd, n) => `${n} ${n === 1 ? 'transferencia' : 'transferencias'}, ${usd} recibidos`,
	releaseBtn: 'Devolver al Address Book',
	toQuarantineBtn: 'A cuarentena',
	toQuarantineTitle: 'Poner esta dirección en cuarentena',
	releasedBadge: 'salida de cuarentena',
	confirmTitle: '¿Estás seguro?',
	confirmLookalike: (label) =>
		`Esta dirección se parece a ${label}, pero es distinta en los caracteres resaltados. Direcciones así se usan a menudo en el envenenamiento de direcciones. ¿La devuelves a tu Address Book de todos modos?`,
	confirmDustOnly:
		'Esta dirección solo te ha enviado cantidades mínimas, una preparación habitual del envenenamiento de direcciones. ¿La devuelves a tu Address Book de todos modos?',
	confirmByUser: 'Pusiste tú esta dirección en cuarentena. ¿La devuelves a tu Address Book?',
	thisAddress: 'Esta dirección',
	savedAs: (label) => `Guardada como ${label}`,
	nameLabel: 'Ponle un nombre',
	namePlaceholder: 'p. ej. depósito de Venmo',
	keep: 'Dejarla en cuarentena',
	release: 'Devolverla',
	releasing: 'Devolviendo…',
	releaseFailed: 'No se pudo devolver la dirección. Inténtalo de nuevo.',
	quarantineFailed: 'No se pudo poner la dirección en cuarentena. Inténtalo de nuevo.',
	backToAddresses: 'Volver a Direcciones',
	needsAttentionHidden: (n) => (n === 1 ? '1 elemento con una dirección en cuarentena está oculto' : `${n} elementos con direcciones en cuarentena están ocultos`),
	show: 'Mostrar',
	hiddenReason: (signal) => (signal === 'quarantined' ? '☠ Pusiste esta dirección en cuarentena' : signal === 'dust-only' ? '⚠ La dirección solo te ha enviado cantidades mínimas' : '⚠ La dirección se parece a una que guardaste o a la que enviaste dinero'),
	promptTitle: '¿Por qué pones esta dirección en cuarentena?',
	promptOptional: 'Puedes saltarte esto. Tu respuesta se queda en tu cuenta.',
	promptKept: 'Si está en tu Address Book, su nombre y sus notas se guardan y vuelven si la devuelves.',
	reasons: {
		lookalike: 'Se parece a una dirección que uso',
		unexpected: 'Me envió algo que no esperaba',
		scam: 'Estafa o sospechosa',
		other: 'Otro motivo',
	},
	noteLabel: 'Nota (opcional)',
	notePlaceholder: 'p. ej. llegó al día siguiente de pagar a mi exchange',
	move: 'Poner en cuarentena',
	moving: 'Moviendo…',
	cancel: 'Cancelar',
	ownWallet: 'Esta es una de tus propias billeteras, así que no puede ir a cuarentena.',
	notAnAddress: 'Esto no es una dirección de blockchain, así que no puede ir a cuarentena.',
	reasonGiven: (reason) => `La pusiste tú en cuarentena: ${reason}`,
	quarantinedOn: (date) => `En cuarentena desde el ${date}`,
	wasSavedAs: (label) => `Estaba guardada como ${label}`,
	yourNote: 'Tu nota',
	savedNotes: 'Notas del Address Book',
	comesBack: ({ notes, mark }) =>
		notes && mark ? 'Sus notas y la marca «No enviar» vuelven con ella.' : mark ? 'La marca «No enviar» vuelve con ella.' : 'Sus notas vuelven con ella.',
};

const fr: QuarantineLocale = {
	button: 'Quarantaine',
	buttonCount: (n) => `Quarantaine · ${n}`,
	buttonTitle: 'Adresses tenues à l’écart pour ce portefeuille : imitations d’adresses enregistrées ou auxquelles vous avez envoyé de l’argent, expéditeurs de montants infimes, et celles que vous avez mises en quarantaine',
	modalTitle: (wallet) => `Quarantaine · ${wallet}`,
	pageTitle: 'Quarantaine | Almstins',
	eyebrow: 'À l’écart',
	heading: 'Quarantaine',
	description:
		'Les adresses qui ne vous ont jamais envoyé que des montants infimes, ou qui ressemblent à une adresse de votre Address Book ou à une adresse à laquelle vous avez envoyé de l’argent sans l’être, une préparation courante de l’empoisonnement d’adresse, et celles que vous avez mises en quarantaine vous-même (☠). Elles sont tenues à l’écart de votre Address Book. Rien n’est supprimé, et les transactions restent dans votre historique.',
	close: 'Fermer',
	copiedFrom: (label) => `En rouge : les caractères identiques à ceux de ${label}.`,
	copiedFromSentTo: 'En rouge : les caractères identiques à ceux d’une adresse à laquelle vous avez envoyé de l’argent.',
	sentTo: 'une adresse à laquelle vous avez envoyé de l’argent',
	sentToCaption: 'Vous avez envoyé de l’argent à',
	emptyWallet: 'Rien en quarantaine pour ce portefeuille.',
	emptyAll: 'Rien en quarantaine.',
	seeAll: 'Voir tous les portefeuilles',
	link: (n) => (n === 1 ? '1 adresse en quarantaine' : `${n} adresses en quarantaine`),
	reasonDustOnly: 'Ne vous a jamais envoyé que des montants infimes',
	reasonLookalike: (label) => `Ressemble à ${label}, mais c’est une autre adresse`,
	reasonBoth: (label) => `Ressemble à ${label} et ne vous a jamais envoyé que des montants infimes`,
	reasonByUser: 'Vous l’avez mise en quarantaine',
	firstSeen: (date) => `Vue pour la première fois le ${date}`,
	sentIn: (usd, n) => `${n} ${n === 1 ? 'transfert' : 'transferts'}, ${usd} reçus`,
	releaseBtn: 'Remettre dans l’Address Book',
	toQuarantineBtn: 'En quarantaine',
	toQuarantineTitle: 'Mettre cette adresse en quarantaine',
	releasedBadge: 'sortie de quarantaine',
	confirmTitle: 'Êtes-vous sûr ?',
	confirmLookalike: (label) =>
		`Cette adresse ressemble à ${label} mais diffère par les caractères surlignés. Des adresses de ce type servent souvent à l’empoisonnement d’adresse. La remettre quand même dans votre Address Book ?`,
	confirmDustOnly:
		'Cette adresse ne vous a jamais envoyé que des montants infimes, une préparation courante de l’empoisonnement d’adresse. La remettre quand même dans votre Address Book ?',
	confirmByUser: 'Vous avez mis cette adresse en quarantaine vous-même. La remettre dans votre Address Book ?',
	thisAddress: 'Cette adresse',
	savedAs: (label) => `Enregistrée sous ${label}`,
	nameLabel: 'Donnez-lui un nom',
	namePlaceholder: 'ex. dépôt Venmo',
	keep: 'La laisser en quarantaine',
	release: 'La remettre',
	releasing: 'En cours…',
	releaseFailed: 'Impossible de remettre l’adresse. Réessayez.',
	quarantineFailed: 'Impossible de mettre l’adresse en quarantaine. Réessayez.',
	backToAddresses: 'Retour aux Adresses',
	needsAttentionHidden: (n) => (n === 1 ? '1 élément avec une adresse en quarantaine est masqué' : `${n} éléments avec des adresses en quarantaine sont masqués`),
	show: 'Afficher',
	hiddenReason: (signal) => (signal === 'quarantined' ? '☠ Vous avez mis cette adresse en quarantaine' : signal === 'dust-only' ? '⚠ L’adresse ne vous a jamais envoyé que des montants infimes' : '⚠ L’adresse ressemble à une adresse enregistrée ou à laquelle vous avez envoyé de l’argent'),
	promptTitle: 'Pourquoi mettez-vous cette adresse en quarantaine ?',
	promptOptional: 'Vous pouvez passer cette question. Votre réponse reste dans votre compte.',
	promptKept: 'Si elle est dans votre Address Book, son nom et ses notes sont conservés et reviennent si vous la remettez.',
	reasons: {
		lookalike: 'Ressemble à une adresse que j’utilise',
		unexpected: 'M’a envoyé quelque chose que je n’attendais pas',
		scam: 'Arnaque ou suspecte',
		other: 'Autre raison',
	},
	noteLabel: 'Note (facultatif)',
	notePlaceholder: 'ex. arrivée le lendemain d’un paiement à mon exchange',
	move: 'Mettre en quarantaine',
	moving: 'En cours…',
	cancel: 'Annuler',
	ownWallet: 'C’est l’un de vos propres portefeuilles, il ne peut donc pas aller en quarantaine.',
	notAnAddress: 'Ce n’est pas une adresse de blockchain, elle ne peut donc pas aller en quarantaine.',
	reasonGiven: (reason) => `Vous l’avez mise en quarantaine : ${reason}`,
	quarantinedOn: (date) => `En quarantaine depuis le ${date}`,
	wasSavedAs: (label) => `Était enregistrée sous ${label}`,
	yourNote: 'Votre note',
	savedNotes: 'Notes de l’Address Book',
	comesBack: ({ notes, mark }) =>
		notes && mark ? 'Ses notes et la marque « Ne pas envoyer » reviennent avec elle.' : mark ? 'La marque « Ne pas envoyer » revient avec elle.' : 'Ses notes reviennent avec elle.',
};

const MAP: Record<Lang, QuarantineLocale> = { en, es, fr };

export function getQuarantine(lang: Lang): QuarantineLocale {
	return MAP[lang] ?? en;
}
