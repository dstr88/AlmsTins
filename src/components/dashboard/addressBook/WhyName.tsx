/** "Why label your addresses?", beside the addresses that have no name yet. */

import React from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getWallets } from '@/i18n/dashboard/wallets';

export function WhyName() {
	const t = getWallets(getClientLang());
	const reasons = [
		[t.bookkeepingLabel, t.bookkeepingText],
		[t.fewerNeedsAttentionLabel, t.fewerNeedsAttentionText],
		[t.scamDetectionLabel, t.scamDetectionText],
		[t.auditTrailLabel, t.auditTrailText],
	];
	return (
		<div className="ab-why">
			<p>{t.whyLabelBody1} (<em>Coinbase Deposit</em>, <em>Sis's Wallet</em>, <em>Aave V3 Pool</em>) {t.whyLabelBody2}</p>
			<ul>{reasons.map(([name, text]) => <li key={name}><strong>{name}:</strong> {text}</li>)}</ul>
			<p>{t.tip}</p>
		</div>
	);
}
