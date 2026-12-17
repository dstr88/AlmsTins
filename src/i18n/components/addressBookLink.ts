// Words of a link from an address to its entry in the Address Book. EN · ES · FR.
// NOT translated: "Address Book", addresses, explorer names.

import type { Lang } from '@/lib/i18n/locale';

export interface AddressBookLinkLocale {
	/** The link's hover text and the Research panel's button. */
	open: string;
	/** The same, for a screen reader that should hear which address. */
	openAddress: (short: string) => string;
	/** The small arrow beside it, to the chain's block explorer. */
	explorer: (short: string) => string;
}

const en: AddressBookLinkLocale = {
	open: 'Open in your Address Book',
	openAddress: (short) => `${short}, open in your Address Book`,
	explorer: (short) => `See ${short} on the block explorer`,
};
const es: AddressBookLinkLocale = {
	open: 'Abrir en tu Address Book',
	openAddress: (short) => `${short}, abrir en tu Address Book`,
	explorer: (short) => `Ver ${short} en el explorador de bloques`,
};
const fr: AddressBookLinkLocale = {
	open: 'Ouvrir dans votre Address Book',
	openAddress: (short) => `${short}, ouvrir dans votre Address Book`,
	explorer: (short) => `Voir ${short} sur l'explorateur de blocs`,
};

const locales: Record<Lang, AddressBookLinkLocale> = { en, es, fr };

export function getAddressBookLink(lang: Lang): AddressBookLinkLocale {
	return locales[lang];
}
