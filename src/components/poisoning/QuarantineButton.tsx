/**
 * The quiet Quarantine button in a wallet's Details window (Donnie, Nov 17, 2026: "helpful, not overbearing").
 * Grey and plain when nothing found touches this wallet; a red count only for look-alikes of
 * addresses the user saved, since those are the dangerous kind. Dust-only senders never add to
 * the count; they are listed inside. Opens this wallet's quarantine in the shared Modal, with a
 * link to the account-wide page.
 */

import React, { useId, useRef, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getQuarantine } from '@/i18n/components/quarantine';
import { countsOnButton, type QuarantineEntry } from '@/lib/quarantineEntry';
import { Modal } from '@/components/ui/Modal';
import { QuarantineList } from './QuarantineList';
import './quarantine.css';

export function QuarantineButton({
	walletId,
	walletName,
	all,
}: {
	walletId: string;
	walletName: string;
	all: QuarantineEntry[];
}) {
	const t = getQuarantine(getClientLang());
	const [open, setOpen] = useState(false);
	const titleId = useId();
	const closeRef = useRef<HTMLButtonElement>(null);
	const mine = all.filter((e) => e.wallets.includes(walletId));
	const count = mine.filter(countsOnButton).length;

	return (
		<>
			<button
				type="button"
				className={`q-button${count > 0 ? ' q-button--alert' : ''}`}
				title={t.buttonTitle}
				onClick={() => setOpen(true)}
			>
				{count > 0 ? t.buttonCount(count) : t.button}
			</button>
			{open && (
				// Wide enough for two columns, each with a whole 0x address on one line. Focus starts on
				// Close, never on a button that releases an address.
				<Modal labelledBy={titleId} onClose={() => setOpen(false)} initialFocus={closeRef} maxWidth="1150px">
					<div className="q-modal">
						<div className="q-modal__head">
							<h2 id={titleId} className="q-modal__title">{t.modalTitle(walletName)}</h2>
							<button ref={closeRef} type="button" className="q-modal__close" onClick={() => setOpen(false)}>{t.close}</button>
						</div>
						<p className="q-modal__description">{t.description}</p>
						<QuarantineList entries={mine} all={all} emptyText={t.emptyWallet} />
						<a className="q-modal__all" href="/dashboard/quarantine">{t.seeAll} →</a>
					</div>
				</Modal>
			)}
		</>
	);
}
