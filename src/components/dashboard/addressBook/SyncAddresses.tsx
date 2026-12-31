/**
 * "Sync addresses now", at the top of the Addresses page (named by Donnie, Dec 31, 2026): reads
 * every wallet's new transactions, brings the cost basis up to date, loads the page again, and says
 * whether a new look-alike turned up. The two requests are the ones the Bookkeeping page's Sync now
 * button makes. What it may say, and when, is in src/lib/addressLabels/syncResult.ts.
 */

import React, { useEffect, useRef, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getSyncAddresses } from '@/i18n/components/syncAddresses';
import { carrySync, nothingReadMessage, readSyncAnswer, syncMessage, takeSync, type LookalikeView, type SyncMessage, type SyncedWallet } from '@/lib/addressLabels/syncResult';
import './syncAddresses.css';

type Phase = 'idle' | 'syncing' | 'records' | 'done';

/** The tab's own store, or null where the browser keeps none. */
function sessionStore(): Storage | null {
	try {
		return window.sessionStorage;
	} catch {
		return null;
	}
}

export function SyncAddresses({ wallets, lookalikes, busy, onSeeDanger }: {
	wallets: readonly SyncedWallet[];
	/** The look-alikes on the page now. */
	lookalikes: LookalikeView;
	/** A window is open: the page isn't loaded again under it, so nothing typed there is lost. */
	busy: boolean;
	/** Before the link to the Danger zone is followed: the page shows it even if a search hid it. */
	onSeeDanger: () => void;
}) {
	const lang = getClientLang();
	const t = getSyncAddresses(lang);
	const [phase, setPhase] = useState<Phase>('idle');
	const [message, setMessage] = useState<SyncMessage | null>(null);
	// The look-alikes as they are when a sync ends, not as they were when it started.
	const latest = useRef(lookalikes);
	latest.current = lookalikes;

	// A sync finished just before this load: say what it found.
	useEffect(() => {
		const store = sessionStore();
		const carried = store && takeSync(store, Date.now());
		if (carried) setMessage(syncMessage(carried.outcome, carried.seen, latest.current, t, lang));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (phase === 'done' && !busy) window.location.reload();
	}, [phase, busy]);

	async function sync() {
		setMessage(null);
		setPhase('syncing');
		const stop = (m: SyncMessage) => {
			setPhase('idle');
			setMessage(m);
		};
		const outcome = await fetch('/api/wallets/sync-all', { method: 'POST' })
			.then(async (r) => (r.ok ? readSyncAnswer(await r.json(), wallets) : null))
			.catch(() => null);
		if (!outcome) return stop({ tone: 'warn', lines: [t.stopped], link: null });
		if (!outcome.anySynced) return stop(nothingReadMessage(outcome, t, lang));

		setPhase('records');
		outcome.rebuilt = await fetch('/api/lifecycle/rebuild', { method: 'POST' }).then((r) => r.ok).catch(() => false);

		const { checked, codes } = latest.current;
		const store = sessionStore();
		if (!store || !carrySync(store, { outcome, seen: checked ? [...codes] : null }, Date.now())) {
			return stop({ tone: 'warn', lines: [t.reload], link: null });
		}
		setPhase('done');
	}

	const working = phase !== 'idle';
	const said = phase === 'syncing' ? t.syncing : phase === 'records' ? t.records : phase === 'done' && busy ? t.closeWindow : t.hint;

	return (
		<div className="ab-sync">
			<div className="ab-sync__row">
				<button type="button" className="ab-btn ab-btn--accent ab-sync__btn" onClick={sync} disabled={working} aria-describedby="ab-sync-hint">{t.button}</button>
				<p id="ab-sync-hint" className="ab-section__intro" aria-live="polite">{said}</p>
			</div>
			{/* Always there, so a screen reader hears what is put in it. */}
			<div role="status">
				{message && (
					<p className={`ab-sync__result ab-sync__result--${message.tone}`}>
						{message.lines.join(' ')}
						{message.link && <> <a className="ab-sync__link" href="#ab-danger-title" onClick={onSeeDanger}>{message.link} →</a></>}
					</p>
				)}
			</div>
		</div>
	);
}
