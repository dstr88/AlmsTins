/**
 * The Other addresses section in a Bitcoin or Litecoin wallet's Details (Addresses page). "Find my other
 * addresses" reads the transactions the wallet signed through GET /api/wallets/[id]/own-addresses
 * (public chain data by address, no wallet connection) and lists what the two rules found in the
 * shared Modal, with a "How it works" tab beside it. Nothing is added without a click: each row
 * has Add as my wallet and Not mine. An add at the plan's tin limit gets the popup, not a wallet.
 *
 * Plan of Dec 4, 2026: a found address is a guess until the user says it is theirs; "sure" and
 * "probable" are the only confidence words, never "verified" or "safe".
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getWalletOwnAddresses, type WalletOwnAddressesLocale } from '@/i18n/dashboard/walletOwnAddresses';
import { Modal } from '@/components/ui/Modal';
import { CopyButton } from '@/components/ui/CopyButton';
import { shortenAddress } from '@/lib/addressDisplay';
import { formatDate, formatDateTime } from '@/lib/format';
import type { OwnAddressReport, OwnAddressSuggestion, StoredSuggestion } from '@/lib/ownAddresses/types';
import type { Lang } from '@/lib/i18n/locale';
import { CHAINS } from '@/lib/chains';
import './walletOwnAddresses.css';

type Status = 'idle' | 'searching' | 'error' | 'rate_limited';
type Tab = 'list' | 'dismissed' | 'how';
type Report = OwnAddressReport & { stored?: StoredSuggestion[] };
type Limit = { nextCount: number; planLabel: string; limit: number };

const POLL_EVERY_MS = 3_000;
const POLL_FOR_MS = 6 * 60_000;

function coins(sats: number, chain: 'bitcoin' | 'litecoin'): string {
	const n = sats / 100_000_000;
	return `${n.toFixed(8).replace(/\.?0+$/, '') || '0'} ${CHAINS[chain].native.symbol}`;
}

export function WalletOwnAddresses({ walletId, walletName }: { walletId: string; walletName: string }) {
	const lang = getClientLang();
	const t = getWalletOwnAddresses(lang);
	const [report, setReport] = useState<Report | null>(null);
	const [stored, setStored] = useState<Map<string, StoredSuggestion>>(new Map());
	const [status, setStatus] = useState<Status>('idle');
	const [open, setOpen] = useState(false);
	const [tab, setTab] = useState<Tab>('list');
	const [busy, setBusy] = useState<string | null>(null);
	const [limit, setLimit] = useState<Limit | null>(null);
	const [rowError, setRowError] = useState<string | null>(null);
	const titleId = useId();
	const tabsId = useId();
	const limitId = useId();
	const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const unmounted = useRef(false);
	const base = `/api/wallets/${encodeURIComponent(walletId)}/own-addresses`;

	useEffect(() => {
		unmounted.current = false;
		return () => {
			unmounted.current = true;
			if (pollTimer.current) clearTimeout(pollTimer.current);
		};
	}, []);

	function take(data: Report) {
		setReport(data);
		if (Array.isArray(data.stored)) setStored(new Map(data.stored.map((s) => [s.address, s])));
	}

	function follow(started: number) {
		if (pollTimer.current) clearTimeout(pollTimer.current);
		pollTimer.current = setTimeout(async () => {
			if (unmounted.current) return;
			try {
				const res = await fetch(`${base}?poll=1`);
				const data = await res.json().catch(() => null);
				if (unmounted.current) return;
				if (!res.ok || !data?.ok || data.status === 'missing') {
					setStatus('error');
					return;
				}
				take(data as Report);
				if (data.complete) {
					setStatus('idle');
					return;
				}
			} catch {
				// A dropped poll is retried until the time is up.
			}
			if (Date.now() - started < POLL_FOR_MS) follow(started);
			else setStatus('error');
		}, POLL_EVERY_MS);
	}

	useEffect(() => {
		fetch(`${base}?cached=1`)
			.then((r) => (r.ok ? r.json() : null))
			.then((data) => {
				if (unmounted.current || !data?.ok) return;
				if (Array.isArray(data.stored)) setStored(new Map((data.stored as StoredSuggestion[]).map((s) => [s.address, s])));
				if (!Array.isArray(data.suggestions)) return;
				setReport(data as Report);
				if (!data.complete) {
					setStatus('searching');
					follow(Date.now());
				}
			})
			.catch(() => {});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [walletId]);

	async function search(refresh: boolean) {
		setStatus('searching');
		try {
			const res = await fetch(`${base}${refresh ? '?refresh=1' : ''}`);
			if (res.status === 429) {
				setStatus('rate_limited');
				return;
			}
			const data = await res.json().catch(() => null);
			if (!res.ok || !data?.ok) {
				setStatus('error');
				return;
			}
			take(data as Report);
			setTab('list');
			setOpen(true);
			if (data.complete) setStatus('idle');
			else follow(Date.now());
		} catch {
			setStatus('error');
		}
	}

	async function act(address: string, action: 'add' | 'dismiss' | 'undismiss') {
		setBusy(address);
		setRowError(null);
		try {
			const res = await fetch(base, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action, address }),
			});
			const data = await res.json().catch(() => null);
			if (res.status === 402 && data?.code === 'PLAN_LIMIT_REACHED') {
				setLimit({ nextCount: Number(data.current ?? 0) + 1, planLabel: String(data.planLabel ?? data.plan ?? ''), limit: Number(data.limit ?? 0) });
				setStored((m) => new Map(m).set(address, { ...(m.get(address) as StoredSuggestion), status: 'limit_refused' }));
				return;
			}
			if (res.status === 403) {
				setRowError(t.demoReadOnly);
				return;
			}
			if (!res.ok || !data?.ok) {
				setRowError(t.failed);
				return;
			}
			setStored((m) => {
				const next = new Map(m);
				const prev = next.get(address);
				if (prev) next.set(address, { ...prev, status: data.status });
				return next;
			});
		} catch {
			setRowError(t.failed);
		} finally {
			setBusy(null);
		}
	}

	const searching = status === 'searching';
	const suggestions = report?.suggestions ?? [];
	const statusOf = (a: string) => stored.get(a)?.status ?? 'suggested';
	const openOnes = suggestions.filter((s) => statusOf(s.address) !== 'added' && statusOf(s.address) !== 'dismissed');
	const addedOnes = suggestions.filter((s) => statusOf(s.address) === 'added');
	const dismissedOnes = [...stored.values()].filter((s) => s.status === 'dismissed');

	return (
		<section className="woa" aria-label={t.sectionTitle}>
			<div className="woa__head">
				<span className="woa__title">{t.sectionTitle}</span>
				{report && report.complete && (
					<span className="woa__summary">
						{t.summary(openOnes.length)}
						{addedOnes.length > 0 && <span className="woa__added">{t.addedCount(addedOnes.length)}</span>}
					</span>
				)}
			</div>
			{!report && <p className="woa__hint">{t.notSearched}</p>}
			{status === 'error' && <p className="woa__error">{t.failed}</p>}
			{status === 'rate_limited' && <p className="woa__error">{t.rateLimited}</p>}
			<div className="woa__actions">
				{report && (
					<button type="button" className="woa__button" onClick={() => { setTab('list'); setOpen(true); }}>
						{t.open}
					</button>
				)}
				<button type="button" className="woa__button woa__button--primary" onClick={() => search(Boolean(report))} disabled={searching}>
					{searching ? t.finding : report ? t.findAgain : t.findButton}
				</button>
			</div>

			{open && report && (
				<Modal labelledBy={titleId} onClose={() => setOpen(false)} maxWidth="860px">
					<div className="woa-modal">
						<h2 id={titleId} className="woa-modal__title">
							{t.sectionTitle}: {walletName}
						</h2>
						<div className="woa-tabs" role="tablist" aria-label={t.sectionTitle}>
							<TabButton id={`${tabsId}-list`} panel={`${tabsId}-list-panel`} active={tab === 'list'} onClick={() => setTab('list')}>{t.tabList}</TabButton>
							<TabButton id={`${tabsId}-dismissed`} panel={`${tabsId}-dismissed-panel`} active={tab === 'dismissed'} onClick={() => setTab('dismissed')}>{t.tabDismissed}</TabButton>
							<TabButton id={`${tabsId}-how`} panel={`${tabsId}-how-panel`} active={tab === 'how'} onClick={() => setTab('how')}>{t.tabHowItWorks}</TabButton>
						</div>
						{tab === 'list' && (
							<div role="tabpanel" id={`${tabsId}-list-panel`} aria-labelledby={`${tabsId}-list`}>
								<p className="woa-list__lead">{t.lead}</p>
								<p className="woa-list__asof">{t.asOf(formatDateTime(report.checkedAt, lang))}</p>
								{!report.complete && <p className="woa-list__pending" role="status">{t.stillSearching}</p>}
								{report.complete && report.stoppedAt && <p className="woa-list__note">{t.stopped(report.stoppedAt)}</p>}
								{report.complete && report.explorerErrors > 0 && <p className="woa-list__note woa-list__note--warn">{t.explorerErrors(report.explorerErrors)}</p>}
								{rowError && <p className="woa__error">{rowError}</p>}
								{suggestions.length === 0 ? (
									report.complete ? <p className="woa-list__empty">{t.empty}</p> : null
								) : (
									<ul className="woa-items">
										{[...openOnes, ...addedOnes].map((s) => (
											<Row key={s.address} s={s} status={statusOf(s.address)} t={t} lang={lang} busy={busy === s.address} onAct={act} />
										))}
									</ul>
								)}
							</div>
						)}
						{tab === 'dismissed' && (
							<div role="tabpanel" id={`${tabsId}-dismissed-panel`} aria-labelledby={`${tabsId}-dismissed`}>
								{dismissedOnes.length === 0 ? (
									<p className="woa-list__empty">{t.emptyDismissed}</p>
								) : (
									<ul className="woa-items">
										{dismissedOnes.map((s) => (
											<Row key={s.address} s={s} status="dismissed" t={t} lang={lang} busy={busy === s.address} onAct={act} />
										))}
									</ul>
								)}
							</div>
						)}
						{tab === 'how' && (
							<div role="tabpanel" id={`${tabsId}-how-panel`} aria-labelledby={`${tabsId}-how`}>
								<div className="woa-how">
									{t.howItWorks.map((item) => (
										<section key={item.title} className="woa-how__item">
											<h3 className="woa-how__title">{item.title}</h3>
											<p className="woa-how__body">{item.body}</p>
										</section>
									))}
								</div>
							</div>
						)}
						<div className="woa-modal__footer">
							<button type="button" className="woa__button" onClick={() => search(true)} disabled={searching}>
								{searching ? t.finding : report.stoppedAt ? t.keepLooking : t.findAgain}
							</button>
							<button type="button" className="woa__button" onClick={() => setOpen(false)}>{t.close}</button>
						</div>
					</div>
				</Modal>
			)}

			{limit && (
				<Modal labelledBy={limitId} onClose={() => setLimit(null)} maxWidth="520px">
					<div className="woa-modal">
						<h2 id={limitId} className="woa-modal__title">{t.limitTitle}</h2>
						<p className="woa-limit__body">{t.limitBody(limit.nextCount, limit.planLabel, limit.limit)}</p>
						<div className="woa-modal__footer">
							<button type="button" className="woa__button" onClick={() => setLimit(null)}>{t.limitClose}</button>
							<a className="woa__button woa__button--primary" href="/dashboard/billing">{t.limitUpgrade}</a>
						</div>
					</div>
				</Modal>
			)}
		</section>
	);
}

function TabButton({ id, panel, active, onClick, children }: { id: string; panel: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
	return (
		<button type="button" role="tab" id={id} aria-controls={panel} aria-selected={active} className={`woa-tabs__tab${active ? ' woa-tabs__tab--active' : ''}`} onClick={onClick}>
			{children}
		</button>
	);
}

function Row({ s, status, t, lang, busy, onAct }: {
	s: OwnAddressSuggestion;
	status: StoredSuggestion['status'];
	t: WalletOwnAddressesLocale;
	lang: Lang;
	busy: boolean;
	onAct: (address: string, action: 'add' | 'dismiss' | 'undismiss') => void;
}) {
	const when = s.evidence.at ? formatDate(s.evidence.at, lang) : null;
	return (
		<li className={`woa-item woa-item--${s.confidence}${status === 'added' ? ' woa-item--added' : ''}`}>
			<div className="woa-item__head">
				<span className="woa-item__address" title={s.address}>{shortenAddress(s.address)}</span>
				<CopyButton value={s.address} variant="icon" />
				<span className={`woa-item__pill woa-item__pill--${s.confidence}`}>{t.ruleName(s.rule)} · {t.confidenceName(s.confidence)}</span>
			</div>
			<p className="woa-item__evidence">{t.evidence(s.rule, s.evidence.through, s.evidence.txid, when)}</p>
			<p className="woa-item__meta">
				{s.balanceSats == null ? t.balanceUnknown : t.balance(coins(s.balanceSats, s.chain))}
				{when && <> · {t.firstSeen(when)}</>}
			</p>
			<div className="woa-item__actions">
				{status === 'added' ? (
					<span className="woa-item__added">{t.added}</span>
				) : status === 'dismissed' ? (
					<button type="button" className="woa__button" disabled={busy} onClick={() => onAct(s.address, 'undismiss')}>{t.undismiss}</button>
				) : (
					<>
						<button type="button" className="woa__button" disabled={busy} onClick={() => onAct(s.address, 'dismiss')}>{t.dismiss}</button>
						<button type="button" className="woa__button woa__button--primary" disabled={busy} onClick={() => onAct(s.address, 'add')}>{busy ? t.adding : t.add}</button>
					</>
				)}
			</div>
		</li>
	);
}
