/**
 * The top of the Vault: wallets that hold coins now and have a security warning, with the name, the
 * amount, the risk and what to do. It stays until the risk is gone, so it has no close button. The
 * amber ones, which can wait, are folded into one line. Nothing is drawn when there is none.
 */

import React, { useEffect, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getWalletRisks } from '@/i18n/walletRisks';
import { shortenAddress } from '@/lib/addressDisplay';
import { addressBookLink } from '@/lib/addressLabels/addressLink';
import { formatUsd } from '@/lib/format';
import type { WalletRiskView } from '@/lib/walletRisks/rules';
import { fetchRisks } from './riskEvents';
import { RiskBoxes } from './WalletRiskNotice';

function One({ view, level }: { view: WalletRiskView; level: 'red' | 'amber' }) {
	const lang = getClientLang();
	const t = getWalletRisks(lang);
	return (
		<article className="wrisk-vault__wallet">
			<p className="wrisk-vault__name">
				<strong>{view.label || shortenAddress(view.address)}</strong>
				<span> · {view.fundsUsd ? t.vaultAmount(formatUsd(view.fundsUsd)) : t.vaultAmountUnknown}</span>
			</p>
			<RiskBoxes view={view} lang={lang} level={level} />
			<a className="wrisk__link" href={addressBookLink(view.address)}>{t.vaultOpen} →</a>
		</article>
	);
}

export function VaultWalletRisksView({ views }: { views: readonly WalletRiskView[] }) {
	const t = getWalletRisks(getClientLang());
	const held = views.filter((v) => v.hasFunds);
	const red = held.filter((v) => v.risks.some((r) => r.level === 'red'));
	const amber = held.filter((v) => !red.includes(v) && v.risks.length > 0);
	if (!red.length && !amber.length) return null;
	// The folded line names the wallets, by kind of warning.
	const amberLines = (['revoke_first', 'key_visible'] as const)
		.map((code) => ({ code, names: amber.filter((v) => v.risks.some((r) => r.code === code)).map((v) => v.label || shortenAddress(v.address)) }))
		.filter((g) => g.names.length > 0)
		.map((g) => t.vaultAmber(g.code, g.names));
	return (
		<section className="wrisk-vault" aria-label={red.length ? t.vaultTitle : amberLines.join('. ')}>
			{red.length > 0 && (
				<div className="wrisk-vault__red">
					<h2 className="wrisk-vault__title">{t.vaultTitle}</h2>
					{red.map((v) => <One key={v.walletId} view={v} level="red" />)}
				</div>
			)}
			{amber.length > 0 && (
				<details className="wrisk-vault__amber">
					<summary>
						<span aria-hidden="true">⚠ </span>
						{amberLines.map((line, n) => <span key={n} className="wrisk-vault__line">{line}</span>)}
					</summary>
					{amber.map((v) => <One key={v.walletId} view={v} level="amber" />)}
				</details>
			)}
		</section>
	);
}

export default function VaultWalletRisks() {
	const [views, setViews] = useState<WalletRiskView[] | null>(null);
	useEffect(() => {
		let live = true;
		void fetchRisks().then((v) => { if (live) setViews(v); });
		return () => { live = false; };
	}, []);
	return views ? <VaultWalletRisksView views={views} /> : null;
}
