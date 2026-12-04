/**
 * The Vault's reminder that an address found by "Find my other addresses" was not added because
 * the plan's tins are in use (plan of Dec 4, 2026, at Donnie's request). Reads
 * GET /api/own-addresses/notice once on load, outside the net-worth cache so it is never stale,
 * and renders nothing when there is no open notice. Close stores the closing; the notice reopens
 * if an add is refused again, and goes away on its own when the address is added or dismissed.
 * A line on the page, not an email.
 */

import React, { useEffect, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getWalletOwnAddresses } from '@/i18n/dashboard/walletOwnAddresses';
import './ownAddressNotice.css';

type Notice = { count: number; address: string; chain: string; foundFromWalletId: string; planLabel: string; limit: number };

export default function OwnAddressNotice() {
	const t = getWalletOwnAddresses(getClientLang());
	const [notice, setNotice] = useState<Notice | null>(null);

	useEffect(() => {
		let gone = false;
		fetch('/api/own-addresses/notice')
			.then((r) => (r.ok ? r.json() : null))
			.then((data) => {
				if (gone || !data?.ok || !data.notice) return;
				setNotice(data.notice as Notice);
			})
			.catch(() => {});
		return () => { gone = true; };
	}, []);

	if (!notice) return null;

	async function close() {
		setNotice(null);
		await fetch('/api/own-addresses/notice', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'close' }),
		}).catch(() => {});
	}

	return (
		<div className="oan" role="note">
			<p className="oan__text">{t.notice(notice.count, notice.planLabel, notice.limit)}</p>
			<div className="oan__actions">
				<a className="oan__link oan__link--primary" href="/dashboard/billing">{t.noticeUpgrade}</a>
				<a className="oan__link" href="/dashboard/wallets">{t.noticeOpen}</a>
				<button type="button" className="oan__link" onClick={close}>{t.noticeClose}</button>
			</div>
		</div>
	);
}
