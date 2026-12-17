/** The off switch for the wallet warning email, on the Alerts page. On unless the user turns it off. */

import React, { useEffect, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getWalletRisks } from '@/i18n/walletRisks';
import './walletRisks.css';

const URL = '/api/account/wallet-risk-alert';

export default function WalletRiskAlertSwitch() {
	const t = getWalletRisks(getClientLang());
	const [on, setOn] = useState<boolean | null>(null);
	const [failed, setFailed] = useState(false);
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		fetch(URL).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.ok) setOn(d.enabled); }).catch(() => {});
	}, []);

	async function change(enabled: boolean) {
		setBusy(true);
		const ok = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }) })
			.then((r) => r.ok).catch(() => false);
		setFailed(!ok);
		if (ok) setOn(enabled);
		setBusy(false);
	}

	return (
		<section className="wrisk-switch" id="wallet-warnings" aria-labelledby="wallet-warnings-title">
			<h2 id="wallet-warnings-title" className="alerts__section-heading">{t.alertHeading}</h2>
			<p>{t.alertText}</p>
			<label>
				<input type="checkbox" checked={on ?? false} disabled={on === null || busy} onChange={(e) => change(e.target.checked)} />
				<span>{t.alertLabel}</span>
			</label>
			{failed && <p role="alert" className="wrisk-switch__failed">{t.alertFailed}</p>}
		</section>
	);
}
