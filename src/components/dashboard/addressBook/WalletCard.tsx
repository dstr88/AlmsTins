/**
 * One of the user's own wallets in "Your wallets": its name, its address, when it was last used, and
 * Copy, QR and Details. The name opens Details too. A wallet with a red security warning offers only
 * Details, where the warning is the first thing shown (owner decision, Dec 17, 2026), so nobody
 * copies its address in passing. `id` is where a link to #wallet-… leaves the page.
 */

import React from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook } from '@/i18n/components/addressBook';
import { getWalletRisks } from '@/i18n/walletRisks';
import { AmberPill } from '@/components/walletRisks/ToCancel';
import type { DirectoryEntry } from '@/lib/addressLabels/directory';
import type { WalletRiskView } from '@/lib/walletRisks/rules';
import { NETWORK_NAME, walletNetwork } from '@/lib/walletNetwork';
import { VerifyLabelBadge } from '@/components/verify/labels/VerifyLabelBadge';
import { EntryFacts, entryName, shownAddress } from './EntryCard';
import { CopyPill, QrPill } from './Pills';

export function WalletCard({ entry, chains, risk, onDetails, onQr }: {
	entry: DirectoryEntry;
	chains?: string[];
	/** Its security warnings, when there are any to know of. */
	risk?: WalletRiskView;
	onDetails: () => void;
	onQr: () => void;
}) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const name = entryName(entry);
	const address = shownAddress(entry.address);
	const network = walletNetwork(entry.address, chains);
	const red = !!risk?.risks.some((r) => r.level === 'red');
	const amber = !red && !!risk?.risks.length;
	const rT = getWalletRisks(lang);
	return (
		<li className={`ab-card ab-wallet${red ? ' ab-wallet--red' : ''}`} id={entry.walletId ? `wallet-${entry.walletId}` : undefined} data-li-address={entry.walletId ? entry.address : undefined}>
			<div className="ab-card__head">
				<button type="button" className="ab-card__name" onClick={onDetails} aria-label={t.openEntry(name)}>
					{entry.name || <span className="ab-card__unnamed">{t.noName}</span>}
				</button>
				{red && <span className="ab-pill ab-pill--red">⚠ {rT.pill}</span>}
				{amber && risk && <AmberPill risks={risk.risks} walletId={risk.walletId} lang={lang} onOpen={onDetails} />}
				{network && <span className="ab-pill">{NETWORK_NAME[network]}</span>}
				{entry.badge && <VerifyLabelBadge label={entry.badge} lang={lang} />}
			</div>
			{address && <code className="ab-wallet__address">{address}</code>}
			<EntryFacts entry={entry} t={t} lang={lang} />
			{red && <p className="ab-wallet__warning">{t.readWarning}</p>}
			{/* Shown (owner only) while this wallet has no lot identification: LotIdentificationPrompt fills and reveals it. */}
			{entry.walletId && <a className="ab-inline-link" data-li-link href="/dashboard/yearEnd/identifications" hidden />}
			<div className="ab-acts">
				{!red && address && <CopyPill address={entry.address} />}
				{!red && entry.network && <QrPill name={name} onClick={onQr} />}
				<button type="button" className="ab-act" onClick={onDetails} aria-label={`${t.details}: ${name}`}>{t.details}</button>
			</div>
		</li>
	);
}
