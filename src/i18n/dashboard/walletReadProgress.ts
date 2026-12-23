// The read line in each wallet's Details (EN · ES · FR): how far the wallet's history has been read and,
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
	/** After a Tron TRX gap: what is not read yet that could explain it. */
	tronUnread: string;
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
	tronUnread: "TRX sent to the wallet by a smart contract, and claimed staking rewards, aren't read yet.",
	investigate: 'Memory Lane →',
};

const es: WalletReadProgressLocale = {
	readThrough: 'Leída hasta el {date}',
	behind: '{behind} de retraso',
	notRead: 'Aún no se ha leído. Pulsa Sincronizar ahora en Contabilidad.',
	balancesMatch: 'El historial coincide con el saldo',
	unaccounted: '{amount} {symbol} sin explicar',
	overCounted: 'El historial muestra {amount} {symbol} más que el saldo',
	tronUnread: 'Aún no se lee el TRX que un contrato inteligente envía a la billetera ni las recompensas de staking reclamadas.',
	investigate: 'Memory Lane →',
};

const fr: WalletReadProgressLocale = {
	readThrough: 'Lu jusqu\'au {date}',
	behind: '{behind} de retard',
	notRead: 'Pas encore lu. Appuyez sur Synchroniser dans Comptabilité.',
	balancesMatch: 'L\'historique correspond au solde',
	unaccounted: '{amount} {symbol} non expliqués',
	overCounted: 'L\'historique indique {amount} {symbol} de plus que le solde',
	tronUnread: 'Le TRX envoyé au portefeuille par un contrat intelligent et les récompenses de staking réclamées ne sont pas encore lus.',
	investigate: 'Memory Lane →',
};

const LOCALES: Record<Lang, WalletReadProgressLocale> = { en, es, fr };

export function getWalletReadProgress(lang: Lang): WalletReadProgressLocale {
	return LOCALES[lang] ?? en;
}
