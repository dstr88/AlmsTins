// The look-alike email's switch on the Alerts page (EN · ES · FR). Component:
// src/components/lookalikeAlerts/LookalikeAlertSwitch.tsx.
import type { Lang } from '@/lib/i18n/locale';

export interface LookalikeAlertsLocale { heading: string; text: string; label: string; failed: string; logTitle: string }

const MAP: Record<Lang, LookalikeAlertsLocale> = {
	en: {
		heading: 'Look-alike addresses',
		text: 'An email when an address made to look like one of your contacts, or like one you have sent money to, turns up in a wallet’s history. It says which contact and which wallet, never the address itself. Wallets are read about once a day, so it can take that long.',
		label: 'Email me about new look-alike addresses',
		failed: 'That was not saved. Try again in a moment.',
		logTitle: 'Changes to this email',
	},
	es: {
		heading: 'Direcciones parecidas',
		text: 'Un correo cuando aparece en el historial de una billetera una dirección hecha para parecerse a uno de tus contactos, o a una a la que enviaste dinero. Dice qué contacto y qué billetera, nunca la dirección. Las billeteras se leen una vez al día más o menos, así que puede tardar eso.',
		label: 'Avísame por correo de nuevas direcciones parecidas',
		failed: 'No se guardó. Inténtalo de nuevo en un momento.',
		logTitle: 'Cambios en este correo',
	},
	fr: {
		heading: 'Adresses ressemblantes',
		text: 'Un e-mail quand une adresse faite pour ressembler à l’un de vos contacts, ou à une adresse à laquelle vous avez envoyé de l’argent, apparaît dans l’historique d’un portefeuille. Il dit quel contact et quel portefeuille, jamais l’adresse. Les portefeuilles sont lus environ une fois par jour, cela peut donc prendre ce temps.',
		label: 'M’écrire au sujet des nouvelles adresses ressemblantes',
		failed: 'Ce n’est pas enregistré. Réessayez dans un instant.',
		logTitle: 'Modifications de cet e-mail',
	},
};
export const getLookalikeAlerts = (lang: Lang): LookalikeAlertsLocale => MAP[lang] ?? MAP.en;
