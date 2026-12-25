/** "Add a wallet": the window that adds one of the user's own wallets by its address. It closes once the wallet is saved. */

import React, { useId, useRef, useState, type MouseEvent } from 'react';
import { Camera } from 'lucide-react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook } from '@/i18n/components/addressBook';
import { getAddressLabels } from '@/i18n/components/addressLabels';
import { getWalletOverview } from '@/i18n/components/walletOverview';
import { getWalletQrDialog } from '@/i18n/components/walletQrDialog';
import { AddressFormatWarning } from '@/components/poisoning/AddressFormatWarning';
import { Modal } from '@/components/ui/Modal';
import { chainsForNewWallet } from '@/lib/walletNetwork';
import type { WalletsState } from './useWallets';

export function AddWalletWindow({ add, onAdded, onClose }: { add: WalletsState['add']; onAdded: () => void; onClose: () => void }) {
	const lang = getClientLang();
	const t = getWalletOverview(lang);
	const titleId = useId();
	const addressRef = useRef<HTMLInputElement>(null);
	const [address, setAddress] = useState('');
	const [label, setLabel] = useState('');
	const [symbol, setSymbol] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [scanned, setScanned] = useState<string | null>(null);
	const typed = address.replace(/\s+/g, '');
	const scanName = getWalletQrDialog(lang).title;

	/** Fills in the address only. The window it opens is <WalletQrDialog />, on the page (wallets.astro). */
	async function scan(e: MouseEvent<HTMLButtonElement>) {
		const button = e.currentTarget;
		const { scanWalletQr } = await import('@/components/ui/walletQrDialog.client');
		const found = await scanWalletQr(button);
		if (!found) return;
		setAddress(found);
		setScanned(found);
		setError(null);
	}

	async function submit() {
		if (!typed) return setError(t.addStatusAddressRequired);
		if (!label.trim()) return setError(t.addStatusLabelRequired);
		setBusy(true);
		setError(null);
		const done = await add({ address: typed, label: label.trim(), chains: chainsForNewWallet(symbol, typed) });
		setBusy(false);
		if (done.ok) onAdded();
		else setError(done.message ?? t.statusSaveError);
	}

	return (
		<Modal onClose={onClose} labelledBy={titleId} initialFocus={addressRef}>
			<header className="ab-window__head">
				<h2 id={titleId} className="ab-window__title">{getAddressBook(lang).addWallet}</h2>
				<button type="button" className="ab-btn" onClick={onClose}>{getAddressLabels(lang).details.close}</button>
			</header>
			<form className="ab-edit" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
				<div className="ab-scan-row">
					<input ref={addressRef} className="ab-input" type="text" autoComplete="off" aria-label={t.addPlaceholderAddress} placeholder={t.addPlaceholderAddress} value={address} onChange={(e) => setAddress(e.target.value)} />
					<button type="button" className="ab-btn ab-btn--accent ab-scan" aria-label={scanName} title={scanName} onClick={scan}><Camera size={20} aria-hidden="true" /></button>
				</div>
				{/* The field cuts a long address off, so a scanned one is written out to compare. */}
				<p className="ab-scanned" role="status">{scanned && scanned === typed && <>{t.addScanFilled}<span className="ab-scanned__address">{scanned}</span></>}</p>
				{/* A bc1…/ltc1… typo or broken address, said while pasting; /api/wallets refuses it too. */}
				<AddressFormatWarning address={typed} lang={lang} compact />
				<input className="ab-input" type="text" aria-label={t.addPlaceholderLabel} placeholder={t.addPlaceholderLabel} value={label} onChange={(e) => setLabel(e.target.value)} />
				<input className="ab-input" type="text" aria-label={t.addPlaceholderSymbol} placeholder={t.addPlaceholderSymbol} value={symbol} onChange={(e) => setSymbol(e.target.value)} />
				<p className="ab-facts">{t.addXprHint}</p>
				{error && <p className="ab-status ab-status--bad" role="alert">{error}</p>}
				<div className="ab-actions">
					<button type="submit" className="ab-btn ab-btn--accent" disabled={busy}>{busy ? t.addBtnAdding : t.addBtnAdd}</button>
				</div>
			</form>
		</Modal>
	);
}
