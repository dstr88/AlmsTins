/**
 * The Details window of one of the user's own wallets, opened by its name or its Details button, or
 * by a link to #wallet-… (the warning email, the address's own window). Everything there is to know
 * or change about the wallet is here: whose account it is, its security warnings first, its address,
 * how far its history has been read, approvals, other addresses, quarantine, rename and delete.
 */

import React, { useId, useRef, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook } from '@/i18n/components/addressBook';
import { getAddressLabels } from '@/i18n/components/addressLabels';
import { getOwnerLabel } from '@/i18n/components/ownerLabel';
import { getWalletOverview } from '@/i18n/components/walletOverview';
import { getWalletRisks } from '@/i18n/walletRisks';
import { shortenAddress } from '@/lib/addressDisplay';
import type { DirectoryEntry } from '@/lib/addressLabels/directory';
import type { QuarantineEntry } from '@/lib/quarantineEntry';
import { NETWORK_NAME, walletNetwork } from '@/lib/walletNetwork';
import type { WalletRiskView } from '@/lib/walletRisks/rules';
import { QuarantineButton } from '@/components/poisoning/QuarantineButton';
import { Modal } from '@/components/ui/Modal';
import { WalletRiskNotice } from '@/components/walletRisks/WalletRiskNotice';
import { WalletApprovals } from '../WalletApprovals';
import { WalletOwnAddresses } from '../WalletOwnAddresses';
import { WalletReadProgress } from '../WalletReadProgress';
import { EntryFacts, shownAddress } from './EntryCard';
import { CopyPill, QrPill } from './Pills';
import { OWNER_LABEL_MAX, type OwnWallet, type WalletsState } from './useWallets';

type Status = { text: string; tone: 'plain' | 'good' | 'bad' } | null;

function Editor({ wallet, rename, onDone }: { wallet: OwnWallet; rename: WalletsState['rename']; onDone: (saved: boolean) => void }) {
	const lang = getClientLang();
	const t = getWalletOverview(lang);
	const ot = getOwnerLabel(lang);
	const lT = getAddressLabels(lang);
	const [label, setLabel] = useState(wallet.label ?? '');
	const [owner, setOwner] = useState(wallet.ownerLabel ?? '');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function save() {
		if (!label.trim()) return setError(t.statusLabelRequired);
		if ([...owner.trim()].length > OWNER_LABEL_MAX) return setError(ot.tooLong);
		setBusy(true);
		setError(null);
		const done = await rename(wallet, label.trim(), owner.trim());
		setBusy(false);
		if (done === 'ok') onDone(true);
		else setError(done === 'owner_too_long' ? ot.tooLong : t.statusSaveError);
	}

	return (
		<form className="ab-edit" onSubmit={(e) => { e.preventDefault(); void save(); }}>
			<label className="ab-edit__field">
				<span>{lT.details.fieldLabel}</span>
				<input className="ab-input" value={label} autoFocus onChange={(e) => setLabel(e.target.value)} />
			</label>
			<label className="ab-edit__field">
				<span>{ot.fieldLabel}</span>
				<input className="ab-input" value={owner} maxLength={OWNER_LABEL_MAX} placeholder={ot.placeholder} title={ot.hint} autoComplete="off" onChange={(e) => setOwner(e.target.value)} />
			</label>
			{error && <p className="ab-status ab-status--bad" role="alert">{error}</p>}
			<div className="ab-actions">
				<button type="submit" className="ab-btn ab-btn--accent" disabled={busy}>{busy ? t.statusSaving : t.btnSave}</button>
				<button type="button" className="ab-btn" disabled={busy} onClick={() => onDone(false)}>{t.btnCancel}</button>
			</div>
		</form>
	);
}

export function WalletDetails({ wallet, entry, risk, quarantine, rename, remove, onQr, onDeleted, onClose }: {
	wallet: OwnWallet;
	/** Its entry in the book, for when it was last used and what it deals with. */
	entry: DirectoryEntry | null;
	/** Its security warnings. Null when there is no check for its network, 'failed' when they couldn't be read. */
	risk: WalletRiskView | null | 'failed';
	quarantine: QuarantineEntry[];
	rename: WalletsState['rename'];
	remove: WalletsState['remove'];
	/** Opens the address's window: the QR code and the full address. */
	onQr: () => void;
	onDeleted: () => void;
	onClose: () => void;
}) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const wT = getWalletOverview(lang);
	const ot = getOwnerLabel(lang);
	const rT = getWalletRisks(lang);
	const titleId = useId();
	const closeRef = useRef<HTMLButtonElement>(null);
	const [editing, setEditing] = useState(false);
	const [status, setStatus] = useState<Status>(null);

	const network = walletNetwork(wallet.address, wallet.chains);
	const address = shownAddress(wallet.address);
	const name = wallet.label || address || t.noName;
	const red = risk !== null && risk !== 'failed' && risk.risks.some((r) => r.level === 'red');

	async function del() {
		if (!window.confirm(wT.confirmDelete(wallet.label || wallet.address))) return;
		setStatus({ text: wT.statusDeleting, tone: 'plain' });
		if (await remove(wallet)) onDeleted();
		else setStatus({ text: wT.statusDeleteError, tone: 'bad' });
	}

	return (
		<Modal onClose={onClose} labelledBy={titleId} initialFocus={closeRef} maxWidth="760px">
			<div className="ab-window" data-li-address={wallet.address}>
				<header className="ab-window__head">
					<div className="ab-window__names">
						<p className="ab-eyebrow">{t.walletDetails}{network && ` · ${NETWORK_NAME[network]}`}</p>
						<h2 id={titleId} className="ab-window__title">{name}</h2>
						<p className="ab-window__owner">
							{ot.fieldLabel} {wallet.ownerLabel ? <strong>{wallet.ownerLabel}</strong> : <em>{ot.notSet}</em>}
						</p>
					</div>
					<button ref={closeRef} type="button" className="ab-btn" onClick={onClose}>{getAddressLabels(lang).details.close}</button>
				</header>

				{/* Security warnings, above the address anyone would copy. */}
				{risk === 'failed' ? <p className="ab-facts">{rT.unavailable}</p> : risk ? <WalletRiskNotice view={risk} lang={lang} /> : network && <p className="ab-facts">{rT.noChecksHere}</p>}

				{address && (
					<div className="ab-window__address-row">
						<code className="ab-window__address">{red ? address : wallet.address}</code>
						<div className="ab-acts">
							{!red && <CopyPill address={wallet.address} />}
							{/* With a red warning the window it opens still asks before it shows the code. */}
							{entry?.network && (red ? <button type="button" className="ab-act" onClick={onQr}>{t.qrAndAddress}</button> : <QrPill name={name} onClick={onQr} />)}
						</div>
					</div>
				)}
				{entry && <EntryFacts entry={entry} t={t} lang={lang} />}

				{editing ? (
					<Editor wallet={wallet} rename={rename} onDone={(saved) => { setEditing(false); setStatus(saved ? { text: wT.statusSaved, tone: 'good' } : null); }} />
				) : (
					<div className="ab-actions">
						<button type="button" className="ab-btn ab-btn--accent" onClick={() => { setStatus(null); setEditing(true); }}>{wT.btnEdit}</button>
						<QuarantineButton walletId={wallet.id} walletName={wallet.label || shortenAddress(wallet.address)} all={quarantine} />
						<button type="button" className="ab-btn ab-btn--danger" onClick={() => void del()}>{wT.btnDelete}</button>
						{status && <p className={`ab-status ab-status--${status.tone}`} role="status">{status.text}</p>}
					</div>
				)}
				{/* Shown (owner only) while this wallet has no lot identification: LotIdentificationPrompt fills and reveals it. */}
				<a className="ab-inline-link" data-li-link href="/dashboard/yearEnd/identifications" hidden />

				{/* How far the history has been read, and the balance check (WalletReadProgress.tsx). */}
				<WalletReadProgress walletId={wallet.id} />
				{/* Standing approvals: Ethereum, Polygon, Avalanche and Arbitrum, read by address (WalletApprovals.tsx). */}
				{network === 'evm' && <WalletApprovals walletId={wallet.id} walletName={name} />}
				{/* Find my other addresses: from the transactions the wallet signed (WalletOwnAddresses.tsx). */}
				{(network === 'btc' || network === 'ltc') && <WalletOwnAddresses walletId={wallet.id} walletName={name} />}
			</div>
		</Modal>
	);
}
