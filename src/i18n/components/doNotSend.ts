// "Do not send" mark: user-facing strings (EN · ES · FR).
//
// A mark the user puts on a saved address so they remember not to send money to it (Donnie,
// Dec 4, 2026). Logic in src/lib/addressLabels/doNotSend.ts. The wording never says Almstins
// blocks or protects anything: Almstins never sends money, so the mark is a reminder only.
// `label` is the user's own text; callers render it as text, never as HTML.

import type { Lang } from '@/lib/i18n/locale';

export interface DoNotSendLocale {
	checkboxLabel: string;
	checkboxHint: string;
	pill: string;
	markBtn: string;
	unmarkBtn: string;
	markTitle: string;
	toggleFailed: string;
	bannerTitle: string;
	bannerBody: string;
	qrHidden: string;
	checkerTitle: (label: string) => string;
	checkerNote: string;
}

const en: DoNotSendLocale = {
	checkboxLabel: 'Do not send here',
	checkboxHint: 'Shows this address in red so you remember not to send money to it.',
	pill: 'Do not send',
	markBtn: 'Mark do not send',
	unmarkBtn: 'Remove mark',
	markTitle: 'Show this address in red so you remember not to send money to it',
	toggleFailed: 'Could not change the mark. Try again.',
	bannerTitle: 'Do not send to this address',
	bannerBody: 'You marked this address so you don’t send money to it by mistake. Almstins never sends money, so the mark can’t stop a send from your wallet or exchange. Check the address there before you send.',
	qrHidden: 'No QR code is shown for an address marked Do not send.',
	checkerTitle: (label) => `You marked this address Do not send in your address book (${label}).`,
	checkerNote: 'Only you see this. Almstins never sends money and can’t stop a send from your wallet or exchange.',
};

const es: DoNotSendLocale = {
	checkboxLabel: 'No enviar aquí',
	checkboxHint: 'Muestra esta dirección en rojo para que recuerdes no enviarle dinero.',
	pill: 'No enviar',
	markBtn: 'Marcar no enviar',
	unmarkBtn: 'Quitar marca',
	markTitle: 'Mostrar esta dirección en rojo para recordar no enviarle dinero',
	toggleFailed: 'No se pudo cambiar la marca. Inténtalo de nuevo.',
	bannerTitle: 'No envíes a esta dirección',
	bannerBody: 'Marcaste esta dirección para no enviarle dinero por error. Almstins nunca envía dinero, así que la marca no puede detener un envío desde tu billetera o exchange. Revisa la dirección allí antes de enviar.',
	qrHidden: 'No se muestra código QR para una dirección marcada No enviar.',
	checkerTitle: (label) => `Marcaste esta dirección como No enviar en tu libreta de direcciones (${label}).`,
	checkerNote: 'Solo tú ves esto. Almstins nunca envía dinero y no puede detener un envío desde tu billetera o exchange.',
};

const fr: DoNotSendLocale = {
	checkboxLabel: 'Ne pas envoyer ici',
	checkboxHint: 'Affiche cette adresse en rouge pour vous rappeler de ne pas y envoyer d’argent.',
	pill: 'Ne pas envoyer',
	markBtn: 'Marquer ne pas envoyer',
	unmarkBtn: 'Retirer la marque',
	markTitle: 'Afficher cette adresse en rouge pour vous rappeler de ne pas y envoyer d’argent',
	toggleFailed: 'Impossible de changer la marque. Réessayez.',
	bannerTitle: 'N’envoyez pas à cette adresse',
	bannerBody: 'Vous avez marqué cette adresse pour ne pas y envoyer d’argent par erreur. Almstins n’envoie jamais d’argent : la marque ne peut donc pas arrêter un envoi depuis votre portefeuille ou votre plateforme d’échange. Vérifiez l’adresse là-bas avant d’envoyer.',
	qrHidden: 'Aucun code QR n’est affiché pour une adresse marquée Ne pas envoyer.',
	checkerTitle: (label) => `Vous avez marqué cette adresse Ne pas envoyer dans votre carnet d’adresses (${label}).`,
	checkerNote: 'Vous seul voyez ceci. Almstins n’envoie jamais d’argent et ne peut pas arrêter un envoi depuis votre portefeuille ou votre plateforme d’échange.',
};

const MAP: Record<Lang, DoNotSendLocale> = { en, es, fr };

export function getDoNotSend(lang: Lang): DoNotSendLocale {
	return MAP[lang] ?? en;
}
