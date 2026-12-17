/**
 * The Wallet & Site Checker, for a signed-in user: the address being checked is one of their own
 * wallets, so its security warnings show here too. The request names no address and the comparison
 * happens in the browser, as CheckerDoNotSend does, so the check itself still never says who asked.
 * Signed out, nothing is shown.
 */

import React, { useEffect, useState } from 'react';
import { getWalletRisks } from '@/i18n/walletRisks';
import { shortenAddress } from '@/lib/addressDisplay';
import { sameAddressKey } from '@/lib/addressPoisoning';
import type { Lang } from '@/lib/i18n/locale';
import type { WalletRiskView } from '@/lib/walletRisks/rules';
import { fetchRisks, useWalletRisks } from './riskEvents';
import { WalletRiskNotice } from './WalletRiskNotice';

export function CheckerWalletRisk({ address, lang }: { address: string; lang: Lang }) {
	const [loaded, setLoaded] = useState<WalletRiskView[] | null>(null);
	useEffect(() => {
		let live = true;
		void fetchRisks().then((v) => { if (live) setLoaded(v); });
		return () => { live = false; };
	}, []);
	const views = useWalletRisks(null) ?? loaded;
	const key = sameAddressKey(address.trim());
	const view = key ? views?.find((v) => sameAddressKey(v.address) === key) : undefined;
	if (!view) return null;
	return (
		<section className="wrisk-checker" aria-label={getWalletRisks(lang).checkerTitle(view.label || shortenAddress(view.address))}>
			<p className="wrisk-checker__title">{getWalletRisks(lang).checkerTitle(view.label || shortenAddress(view.address))}</p>
			<WalletRiskNotice view={view} lang={lang} />
		</section>
	);
}
