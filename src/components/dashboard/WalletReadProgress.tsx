import React, { useEffect, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getWalletReadProgress } from '@/i18n/dashboard/walletReadProgress';
import { behindIn, type WalletProgress } from '@/lib/sync/readProgress';
import type { BalanceCheck } from '@/lib/sync/balanceCheck';
import { WALLETS_READ_EVENT } from '@/lib/sync/walletsReadEvent';
import { formatDate, formatNumber } from '@/lib/format';
import './walletReadProgress.css';

type ReadProgressAnswer = { ok: boolean; wallets: WalletProgress[]; balances: Record<string, BalanceCheck> };

// One request for every card on the page.
let shared: Promise<ReadProgressAnswer | null> | null = null;
function loadReadProgress(): Promise<ReadProgressAnswer | null> {
	shared ??= fetch('/api/wallets/read-progress', { credentials: 'same-origin' })
		.then((r) => (r.ok ? r.json() : null))
		.then((j) => (j && j.ok ? (j as ReadProgressAnswer) : null))
		.catch(() => null);
	return shared;
}
// A background update read another wallet: the next card to ask starts one new request for all.
if (typeof window !== 'undefined') window.addEventListener(WALLETS_READ_EVENT, () => { shared = null; });

/**
 * How far this wallet's history has been read (src/lib/sync/readProgress.ts) and, once it is read
 * to today, whether its history adds up to its balance (src/lib/sync/balanceCheck.ts). Renders
 * nothing for a wallet the read does not cover (a manual or exchange wallet).
 */
export function WalletReadProgress({ walletId }: { walletId: string }) {
	const lang = getClientLang();
	const t = getWalletReadProgress(lang);
	const [answer, setAnswer] = useState<ReadProgressAnswer | null>(null);

	useEffect(() => {
		let live = true;
		const load = () => { loadReadProgress().then((a) => { if (live && a) setAnswer(a); }); };
		load();
		window.addEventListener(WALLETS_READ_EVENT, load);
		return () => { live = false; window.removeEventListener(WALLETS_READ_EVENT, load); };
	}, []);

	const w = answer?.wallets.find((x) => x.id === walletId);
	if (!w) return null;

	const pct = Math.round((w.upToDate ? 1 : w.fraction) * 100);
	let line: string;
	if (w.neverRead || w.readThroughMs === null) line = t.notRead;
	else {
		const date = formatDate(new Date(w.readThroughMs).toISOString(), lang);
		line = t.readThrough.replace('{date}', date);
		if (!w.upToDate && w.behindMs !== null) {
			const { n, unit } = behindIn(w.behindMs);
			line += ' · ' + t.behind.replace('{behind}', formatNumber(n, lang, { style: 'unit', unit, unitDisplay: 'long' }));
		}
	}

	const check = w.upToDate ? answer?.balances[walletId] : undefined;
	const year = new Date().getFullYear();

	return (
		<div className={`wallet-read ${w.upToDate ? 'wallet-read--done' : 'wallet-read--behind'}`}>
			<div className="wallet-read__track" aria-hidden="true">
				<div className="wallet-read__fill" style={{ width: `${pct}%` }} />
			</div>
			<p className="wallet-read__line">
				{line}
				{w.upToDate && <span className="wallet-read__tick" aria-hidden="true"> ✓</span>}
			</p>
			{check && check.checked > 0 && (
				check.matches ? (
					<p className="wallet-read__balance wallet-read__balance--match">
						{t.balancesMatch}<span aria-hidden="true"> ✓</span>
					</p>
				) : (
					check.diffs.map((d) => {
						const amount = formatNumber(Math.abs(d.diff), lang, { maximumFractionDigits: 8 });
						const text = (d.diff > 0 ? t.unaccounted : t.overCounted).replace('{amount}', amount).replace('{symbol}', d.symbol);
						return (
							<p key={d.symbol} className="wallet-read__balance wallet-read__balance--gap">
								{text}
								{' '}
								<a href={`/dashboard/yearEnd/memory-lane?year=${year}&symbol=${encodeURIComponent(d.symbol)}`}>{t.investigate}</a>
								{d.knownGap === 'tron_unread' && <span className="wallet-read__why">{t.tronUnread}</span>}
							</p>
						);
					})
				)
			)}
		</div>
	);
}
