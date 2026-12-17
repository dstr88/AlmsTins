/**
 * Says that the account's wallets are being brought up to date, which happens on the first visit
 * after time away (src/lib/sync/server/catchUp.ts). Renders nothing otherwise. While it runs it
 * asks GET /api/wallets/updating every few seconds, and each time a wallet finishes it tells the
 * wallet's Details to read their dates again (WALLETS_READ_EVENT, WalletReadProgress.tsx).
 */

import React, { useEffect, useRef, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getWalletsUpdating } from '@/i18n/dashboard/walletsUpdating';
import { WALLETS_READ_EVENT } from '@/lib/sync/walletsReadEvent';
import './walletsUpdating.css';

/** The update starts with the page's own request, so the first look waits a moment for it. */
const FIRST_LOOK_MS = 1_500;
const LOOK_AGAIN_MS = 8_000;

type Progress = { updating: boolean; done: number; total: number };

export default function WalletsUpdating() {
	const t = getWalletsUpdating(getClientLang());
	const [progress, setProgress] = useState<Progress | null>(null);
	const [finished, setFinished] = useState(false);
	const last = useRef<Progress | null>(null);

	useEffect(() => {
		let gone = false;
		let timer: ReturnType<typeof setTimeout>;
		const look = async () => {
			const next = await fetch('/api/wallets/updating', { credentials: 'same-origin' })
				.then((r) => (r.ok ? (r.json() as Promise<Progress & { ok: boolean }>) : null))
				.catch(() => null);
			if (gone) return;
			const before = last.current;
			// One unanswered request while it runs is not the end of it: ask again.
			if (!next) {
				if (before?.updating) timer = setTimeout(look, LOOK_AGAIN_MS);
				return;
			}
			last.current = next;
			if (before?.updating && (!next.updating || next.done !== before.done)) window.dispatchEvent(new Event(WALLETS_READ_EVENT));
			if (next.updating) {
				setProgress(next);
				timer = setTimeout(look, LOOK_AGAIN_MS);
			} else if (before?.updating) {
				setProgress(null);
				setFinished(true);
			}
		};
		timer = setTimeout(look, FIRST_LOOK_MS);
		return () => { gone = true; clearTimeout(timer); };
	}, []);

	if (!progress && !finished) return null;

	const text = !progress
		? t.finished
		: progress.done >= progress.total
			? t.books
			: t.updating.replace('{done}', String(progress.done)).replace('{total}', String(progress.total));

	return (
		<div className="wup" role="status">
			<p className="wup__text">{text}</p>
			{finished && (
				<button type="button" className="wup__btn" onClick={() => window.location.reload()}>{t.refresh}</button>
			)}
		</div>
	);
}
