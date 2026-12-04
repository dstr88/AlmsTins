/**
 * The public checker, for a signed-in user (Donnie, Dec 4, 2026): is the address being checked one
 * they marked "Do not send" in their own address book? Compared here in the browser, from the same
 * one-per-page address-book request CheckerLookalike makes, so the check itself
 * (/api/wallet-check) still sends only the address, never who is asking. Signed out, nothing is
 * shown. A reminder only: Almstins never sends money, so it can't stop a send anywhere else.
 */

import React, { useEffect, useState } from 'react';
import { findDoNotSend } from '@/lib/addressLabels/doNotSend';
import { getDoNotSend } from '@/i18n/components/doNotSend';
import type { Lang } from '@/lib/i18n/locale';
import { loadOwnBook, type OwnBookEntry } from './CheckerLookalike';
import './poisonWarning.css';

export function CheckerDoNotSend({ address, lang }: { address: string; lang: Lang }) {
	const [book, setBook] = useState<OwnBookEntry[] | null>(null);
	useEffect(() => {
		let live = true;
		void loadOwnBook().then((b) => { if (live) setBook(b); });
		return () => { live = false; };
	}, []);

	const match = book && address ? findDoNotSend(address.trim(), book) : null;
	if (!match) return null;
	const t = getDoNotSend(lang);

	return (
		<div className="poison-warning poison-warning--red checker-do-not-send" role="alert">
			<p className="checker-do-not-send__title">
				<span className="poison-warning__lead">⛔ </span>
				{t.checkerTitle(match.label)}
			</p>
			<p className="checker-lookalike__note">{t.checkerNote}</p>
		</div>
	);
}
