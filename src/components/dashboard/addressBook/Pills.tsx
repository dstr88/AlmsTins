/** The buttons under an address coins are meant for: Copy, and QR, which opens the code large enough to scan. */

import React from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook } from '@/i18n/components/addressBook';
import { CopyButton } from '@/components/ui/CopyButton';

function QrIcon() {
	return (
		<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
			<rect x="3" y="3" width="7" height="7" />
			<rect x="14" y="3" width="7" height="7" />
			<rect x="3" y="14" width="7" height="7" />
			<path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1" />
		</svg>
	);
}

export const CopyPill = ({ address }: { address: string }) => <CopyButton value={address} className="ab-act ab-act--copy" />;

export function QrPill({ name, onClick }: { name: string; onClick: () => void }) {
	const t = getAddressBook(getClientLang());
	return (
		<button type="button" className="ab-act ab-act--qr" onClick={onClick} aria-label={t.showQr(name)} title={t.showQr(name)}>
			<QrIcon /> {t.qr}
		</button>
	);
}
