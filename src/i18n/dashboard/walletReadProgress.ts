// The read line on each wallet card (EN · ES · FR): how far the wallet's history has been read and,
// for Bitcoin, Litecoin, Tron and XPR wallets, whether the history adds up to the balance
// (src/components/dashboard/WalletReadProgress.tsx).
//
// Rules (plan of Dec 7, 2026): the balance check confirms the read, it never says a wallet is
// "safe" or "verified". No em dashes. ES/FR first-pass.

import type { Lang } from '@/lib/i18n/locale';

export interface WalletReadProgressLocale {
	/** "Read through {date}" */
	readThrough: string;
	/** "{behind} behind" ({behind} is "6 months") */
	behind: string;
	/** Never read yet. */
	notRead: string;
	/** History and balance agree. */
	balancesMatch: string;
	/** "{amount} {symbol} unaccounted for" */
	unaccounted: string;
	/** "{amount} {symbol} more in the history than on chain" */
	overCounted: string;
	/** After a Tron TRX gap: why it is there. */
	tronFees: string;
	/** Link to Memory Lane for the asset. */
	investigate: string;
}

const en: WalletReadProgressLocale = {
	readThrough: 'Read through {date}',
	behind: '{behind} behind',
	notRead: 'Not read yet. Press Sync now on Bookkeeping.',
	balancesMatch: 'History matches the balance',
	unaccounted: '{amount} {symbol} unaccounted for',
	overCounted: 'History shows {amount} {symbol} more than the balance',
	tronFees: "Tron network fees aren't read yet, so TRX won't match until they are.",
	investigate: 'Memory Lane →',
};

const es: WalletReadProgressLocale = {
	readThrough: 'Leída hasta el {date}',
	behind: '{behind} de retraso',
	notRead: 'Aún no se ha leído. Pulsa Sincronizar ahora en Contabilidad.',
	balancesMatch: 'El historial coincide con el saldo',
	unaccounted: '{amount} {symbol} sin explicar',
	overCounted: 'El historial muestra {amount} {symbol} más que el saldo',
	tronFees: 'Las comisiones de red de Tron aún no se leen, así que el TRX no coincidirá hasta que se lean.',
	investigate: 'Memory Lane →',
};

const fr: WalletReadProgressLocale = {
	readThrough: 'Lu jusqu\'au {date}',
	behind: '{behind} de retard',
	notRead: 'Pas encore lu. Appuyez sur Synchroniser dans Comptabilité.',
	balancesMatch: 'L\'historique correspond au solde',
	unaccounted: '{amount} {symbol} non expliqués',
	overCounted: 'L\'historique indique {amount} {symbol} de plus que le solde',
	tronFees: 'Les frais de réseau Tron ne sont pas encore lus : le TRX ne correspondra pas avant.',
	investigate: 'Memory Lane →',
};

const LOCALES: Record<Lang, WalletReadProgressLocale> = { en, es, fr };

export function getWalletReadProgress(lang: Lang): WalletReadProgressLocale {
	return LOCALES[lang] ?? en;
}
