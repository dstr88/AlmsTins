/**
 * AddressDetailsModal: one address from the address book, opened by clicking it or by a link from
 * another screen. In order:
 *
 *   0. On one of the user's own wallets, a red security warning (src/components/walletRisks/), which
 *      hides the QR code and Copy until the user asks for them. An amber one comes after the code.
 *   1. Where to send: the QR code, the full address and Copy, only for an address coins are meant
 *      for (the user's own wallets, the ones they named, and unnamed ones). An exchange's address
 *      and an app's contract get a sentence instead; one in the Danger zone gets neither a QR code
 *      nor a copy button, since both are made to be paid.
 *   2. Name, notes, "Do not send", quarantine and remove (./addressBook/EntryActions.tsx).
 *   3. Details: the entry as stored, and explorer links.
 *   4. Verify (on-chain addresses only): GET /api/verify/lookup, the public read-only lookup.
 *      It answers the address's label, its dates and, for Verified or Listed, the website that
 *      lists it. Shown with the public checkers' own label components; never a name.
 *   5. Your history: GET /api/address-history, only the user's own records with this address.
 *
 * Every value the user typed (label, notes, phone number) is rendered as React text only.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressLabels, type AddressLabelsLocale } from '@/i18n/components/addressLabels';
import { addressNetwork, isOnchainAddress, type AddressNetwork } from '@/lib/addressNetwork';
import { evmExplorerLinks, explorerAddressUrl, explorerName } from '@/lib/explorerLinks';
import type { DirectoryEntry } from '@/lib/addressLabels/directory';
import { getAddressBook } from '@/i18n/components/addressBook';
import { getQuarantine } from '@/i18n/components/quarantine';
import { CopiedLine } from '@/components/poisoning/LookalikePrompt';
import { copiedCaption, reasonOf } from '@/components/poisoning/quarantineText';
import { EntryActions, type EntryHandlers } from './addressBook/EntryActions';
import { entryName } from './addressBook/EntryCard';
import { networkName } from './addressBook/categoryOptions';
import { shortenAddress } from '@/lib/addressDisplay';
import { CopyButton } from '@/components/ui/CopyButton';
import { QrImage } from '@/components/ui/QrImage';
import { Modal } from '@/components/ui/Modal';
import { formatUsd, toFiniteNumber } from '@/lib/format';
import { walletLabelView, type WalletLabelView } from '@/lib/verifyLabels';
import type { PublicVerifyLookup } from '@/lib/verifyPublicCard';
import { verifyLabelsCopy, type VerifyLabelsLang } from '@/i18n/verifyLabels';
import { VerifyLabelBadge } from '@/components/verify/labels/VerifyLabelBadge';
import { WalletDates } from '@/components/verify/labels/WalletDates';
import { getDoNotSend } from '@/i18n/components/doNotSend';
import { getWalletRisks } from '@/i18n/walletRisks';
import type { WalletRiskView } from '@/lib/walletRisks/rules';
import { RiskBoxes, BrowserQuestion, RiskStatus } from '@/components/walletRisks/WalletRiskNotice';
import './doNotSend.css';

type Props = {
	entry: DirectoryEntry;
	/** The user's own wallet: its security warnings. Null when there is no check for its network, 'failed' when they couldn't be read. */
	risk?: WalletRiskView | null | 'failed';
	/** Opened from "Add a name": the name field is open and focused. */
	startEditing?: boolean;
	handlers: EntryHandlers;
	onClose: () => void;
};

const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

/** The chain an address of this shape is on when the label names none (EVM has four). */
const CHAIN_FOR_NETWORK: Record<Exclude<AddressNetwork, 'evm'>, string> = {
	btc: 'bitcoin',
	ltc: 'litecoin',
	sol: 'solana',
	sui: 'sui',
	trx: 'tron',
};

function categoryLabel(t: AddressLabelsLocale, cat: string | null | undefined): string {
	switch (cat) {
		case 'defi': return t.catBadgeDefi;
		case 'exchange': return t.catBadgeExchange;
		case 'personal':
		case 'own_wallet': return t.catBadgePersonal;
		case 'bridge': return t.catBadgeBridge;
		case 'other': return t.catBadgeOther;
		case 'counterparty':
		case '':
		case null:
		case undefined: return t.catCounterparty;
		default: return cat;
	}
}

/** A stored dollar value as text, or null when there is none (the row then shows no amount). */
function usdText(value: string): string | null {
	return toFiniteNumber(value) === null ? null : formatUsd(value);
}

// ── Small pieces ──────────────────────────────────────────────────────────────

const sectionStyle: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	gap: '0.55rem',
	paddingTop: '1rem',
	borderTop: '1px solid var(--border-subtle)',
};

const headingStyle: React.CSSProperties = {
	margin: 0,
	fontSize: '0.8rem',
	fontWeight: 700,
	letterSpacing: '0.1em',
	textTransform: 'uppercase',
	color: 'var(--text-muted)',
};

const mutedText: React.CSSProperties = { margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: 1.5 };
const bodyText: React.CSSProperties = { margin: 0, fontSize: '0.95rem', color: 'var(--text-secondary)', lineHeight: 1.5 };
const linkStyle: React.CSSProperties = { color: 'var(--accent)', fontSize: '0.9rem', fontWeight: 600, textDecoration: 'none' };

const smallButton: React.CSSProperties = {
	padding: '0.4rem 0.85rem',
	borderRadius: '7px',
	border: '1px solid var(--border-bright)',
	background: 'transparent',
	color: 'var(--text-secondary)',
	fontSize: '0.9rem',
	fontWeight: 600,
	cursor: 'pointer',
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<section style={sectionStyle}>
			<h3 style={headingStyle}>{title}</h3>
			{children}
		</section>
	);
}

function Field({ name, children }: { name: string; children: React.ReactNode }) {
	return (
		<div style={{ display: 'flex', gap: '0.75rem', alignItems: 'baseline', flexWrap: 'wrap' }}>
			<span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', minWidth: '5.5rem' }}>{name}</span>
			<span style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{children}</span>
		</div>
	);
}

// ── 3. Details ────────────────────────────────────────────────────────────────

function ExplorerLinks({ address, savedChain, network, t }: { address: string; savedChain: string | null; network: AddressNetwork | null; t: AddressLabelsLocale['details'] }) {
	const chain = savedChain || (network && network !== 'evm' ? CHAIN_FOR_NETWORK[network] : null);
	const single = chain ? explorerAddressUrl(chain, address) : null;
	if (single) {
		return (
			<a href={single} target="_blank" rel="noopener noreferrer" style={linkStyle}>
				{t.openOn(explorerName(chain))} ↗
			</a>
		);
	}
	// An EVM address with no chain (or one we have no explorer for): the user picks.
	const links = network === 'evm' ? evmExplorerLinks(address) : [];
	if (links.length === 0) return <p style={mutedText}>{t.noExplorer}</p>;
	return (
		<div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
			<span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t.openOnPick}</span>
			{links.map((l) => (
				<a key={l.chain} href={l.url} target="_blank" rel="noopener noreferrer" style={linkStyle}>
					{explorerName(l.chain)} ↗
				</a>
			))}
		</div>
	);
}

// ── 4. Verify ─────────────────────────────────────────────────────────────────

type VerifyState =
	| { kind: 'loading' }
	| { kind: 'answered'; view: WalletLabelView }
	| { kind: 'failed' };

/** The label for the address, as the public checkers show it (src/lib/verifyLabels.ts). */
function readLookup(data: Partial<PublicVerifyLookup> & { ok?: boolean; unavailable?: boolean }): VerifyState {
	// `unavailable`: the registry could not be read, which says nothing about the address.
	if (data.ok !== true || data.unavailable) return { kind: 'failed' };
	const view = walletLabelView({ ...data, level: data.level ?? null, since: data.since ?? null, domain: data.domain ?? null, label: data.label ?? null }, null);
	return view ? { kind: 'answered', view } : { kind: 'failed' };
}

function VerifySection({ address, t, lang }: { address: string; t: AddressLabelsLocale['details']; lang: VerifyLabelsLang }) {
	const [state, setState] = useState<VerifyState>({ kind: 'loading' });
	useEffect(() => {
		let alive = true;
		setState({ kind: 'loading' });
		(async () => {
			try {
				const res = await fetch(`/api/verify/lookup?address=${encodeURIComponent(address)}`);
				// A 429 (rate limit) or any other refusal is "couldn't check", never "not claimed".
				const next = res.ok ? readLookup(await res.json()) : ({ kind: 'failed' } as const);
				if (alive) setState(next);
			} catch {
				if (alive) setState({ kind: 'failed' });
			}
		})();
		return () => { alive = false; };
	}, [address]);

	return (
		<Section title={t.secVerify}>
			<p style={mutedText}>{t.verifyIntro}</p>
			<div aria-live="polite">
				{state.kind === 'loading' && <p style={mutedText}>{t.verifyChecking}</p>}
				{state.kind === 'answered' && (
					<>
						<div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
							<VerifyLabelBadge label={state.view.label} lang={lang} />
							<a href={`/verify/scan?address=${encodeURIComponent(address)}`} target="_blank" rel="noopener noreferrer" style={linkStyle}>
								{t.verifyCard} ↗
							</a>
						</div>
						<p style={{ ...bodyText, marginTop: '0.5rem' }}>{verifyLabelsCopy[lang].meanings[state.view.label]}</p>
						<WalletDates label={state.view.label} claimedSince={state.view.claimedSince} lastTestedAt={state.view.lastTestedAt} website={state.view.website} lang={lang} />
					</>
				)}
				{state.kind === 'failed' && <p style={mutedText}>{t.verifyFailed}</p>}
			</div>
		</Section>
	);
}

// ── 5. Your history ───────────────────────────────────────────────────────────

type HistoryTotal = {
	asset: string;
	chain: string;
	sent: string;
	received: string;
	count: number;
	sentUsd: string;
	receivedUsd: string;
};

type HistoryRow = {
	date: string;
	direction: 'in' | 'out' | 'lost' | '';
	chain: string;
	asset: string;
	amount: string;
	usdValue: string;
	txHash: string;
	txUrl: string | null;
	failed: boolean;
};

type HistoryAnswer =
	| { supported: false; reason: 'not_onchain' | 'too_many' }
	| {
		supported: true;
		network: string;
		ownWallet: { id: string; label: string | null } | null;
		totals: HistoryTotal[];
		firstDate: string;
		lastDate: string;
		rows: HistoryRow[];
		truncated: boolean;
	};

type HistoryState = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; data: HistoryAnswer };

const day = (date: string) => date.slice(0, 10);

function Amount({ value, asset, usd, t }: { value: string; asset: string; usd: string; t: AddressLabelsLocale['details'] }) {
	const dollars = usdText(usd);
	return (
		<span style={{ fontFamily: MONO, fontSize: '0.8rem', color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>
			{value === '' ? t.unknownAmount : `${value} ${asset}`}
			{dollars && <span style={{ color: 'var(--text-muted)' }}> · {dollars}</span>}
		</span>
	);
}

/** Bitcoin, Litecoin, Solana and Sui rows keep their counterparty only from syncs since it was added. */
function SyncedOnlyNote({ network, t }: { network: string; t: AddressLabelsLocale['details'] }) {
	if (network !== 'btc' && network !== 'ltc' && network !== 'sol' && network !== 'sui') return null;
	return (
		<p style={mutedText}>
			{t.historySyncedOnly}
			{(network === 'btc' || network === 'ltc') && <> {t.historyBtcFirst}</>}
		</p>
	);
}

function HistoryList({ data, t }: { data: Extract<HistoryAnswer, { supported: true }>; t: AddressLabelsLocale['details'] }) {
	if (data.ownWallet) {
		return (
			<div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
				<p style={bodyText}>{t.ownWallet(data.ownWallet.label)}</p>
				<a href={`/dashboard/transactions?wallet=${encodeURIComponent(data.ownWallet.id)}`} style={linkStyle}>
					{t.openWalletTx} →
				</a>
			</div>
		);
	}
	if (data.rows.length === 0 && data.totals.length === 0) {
		return (
			<div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
				<p style={mutedText}>{t.historyEmpty}</p>
				<SyncedOnlyNote network={data.network} t={t} />
			</div>
		);
	}

	const direction = (d: HistoryRow['direction']) =>
		d === 'out' ? t.youSent : d === 'in' ? t.youReceived : d === 'lost' ? t.dirLost : t.dirOther;

	return (
		<div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
			<SyncedOnlyNote network={data.network} t={t} />
			{data.firstDate && <p style={mutedText}>{t.range(day(data.firstDate), day(data.lastDate || data.firstDate))}</p>}

			<ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
				{data.totals.map((tot) => (
					<li
						key={`${tot.chain}:${tot.asset}`}
						style={{ padding: '0.6rem 0.75rem', borderRadius: '9px', background: 'var(--surface-card-2)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}
					>
						<div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
							<span style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
								{tot.asset} <span style={{ fontWeight: 500, color: 'var(--text-muted)', fontSize: '0.75rem' }}>{tot.chain}</span>
							</span>
							<span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t.txCount(tot.count)}</span>
						</div>
						<div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
							<span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', minWidth: '4.5rem' }}>{t.sent}</span>
							<Amount value={tot.sent} asset={tot.asset} usd={tot.sentUsd} t={t} />
						</div>
						<div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
							<span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', minWidth: '4.5rem' }}>{t.received}</span>
							<Amount value={tot.received} asset={tot.asset} usd={tot.receivedUsd} t={t} />
						</div>
					</li>
				))}
			</ul>

			<ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', maxHeight: '320px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: '9px' }}>
				{data.rows.map((r, i) => (
					<li
						key={`${r.txHash}:${i}`}
						style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'baseline', padding: '0.45rem 0.7rem', borderTop: i === 0 ? 'none' : '1px solid var(--border-subtle)' }}
					>
						<span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: MONO }}>{day(r.date)}</span>
						<span style={{ fontSize: '0.78rem', fontWeight: 600, color: r.direction === 'in' ? 'var(--gain)' : 'var(--text-secondary)' }}>{direction(r.direction)}</span>
						<Amount value={r.amount} asset={r.asset} usd={r.usdValue} t={t} />
						{r.failed && (
							<span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--loss)', border: '1px solid var(--loss-border)', borderRadius: '999px', padding: '0.05rem 0.4rem' }}>
								{t.failedTx}
							</span>
						)}
						{r.txUrl ? (
							<a href={r.txUrl} target="_blank" rel="noopener noreferrer" style={{ ...linkStyle, marginLeft: 'auto' }}>
								{t.viewTx} ↗
							</a>
						) : r.txHash ? (
							<span style={{ marginLeft: 'auto', fontFamily: MONO, fontSize: '0.72rem', color: 'var(--text-muted)' }}>{shortenAddress(r.txHash)}</span>
						) : null}
					</li>
				))}
			</ul>

			{data.truncated && <p style={mutedText}>{t.latest(data.rows.length)}</p>}
		</div>
	);
}

function HistorySection({ address, onchain, notOnchainText, t }: { address: string; onchain: boolean; notOnchainText: string; t: AddressLabelsLocale['details'] }) {
	const [state, setState] = useState<HistoryState>({ kind: 'loading' });
	useEffect(() => {
		if (!onchain) return;
		let alive = true;
		setState({ kind: 'loading' });
		(async () => {
			try {
				const res = await fetch(`/api/address-history?address=${encodeURIComponent(address)}`);
				if (!res.ok) throw new Error('history');
				const data = (await res.json()) as HistoryAnswer;
				if (alive) setState({ kind: 'ready', data });
			} catch {
				if (alive) setState({ kind: 'failed' });
			}
		})();
		return () => { alive = false; };
	}, [address, onchain]);

	let body: React.ReactNode;
	if (!onchain) body = <p style={mutedText}>{notOnchainText}</p>;
	else if (state.kind === 'loading') body = <p style={mutedText}>{t.historyLoading}</p>;
	else if (state.kind === 'failed') body = <p style={mutedText}>{t.historyFailed}</p>;
	else if (!state.data.supported) {
		const reason = state.data.reason;
		body = (
			<p style={mutedText}>
				{reason === 'too_many' ? t.historyTooMany : reason === 'not_onchain' ? notOnchainText : t.historyFailed}
			</p>
		);
	} else body = <HistoryList data={state.data} t={t} />;

	return (
		<Section title={t.secHistory}>
			<p style={mutedText}>{t.historyIntro}</p>
			<div aria-live="polite">{body}</div>
		</Section>
	);
}

// ── 1. Where to send ────────────────────────────────────────────────────────────────

function QrSection({ address, network, label, t }: { address: string; network: AddressNetwork; label: string | null; t: AddressLabelsLocale['details'] }) {
	return (
		<section aria-label={t.secQr} className="ab-window__send">
			<QrImage
				// The bare address, the same choice Verify's payment QR makes.
				text={address}
				size={240}
				margin={1}
				alt={t.qrAlt}
				style={{ borderRadius: '8px', maxWidth: '100%', height: 'auto' }}
				placeholder={(state) => (
					<div className="ab-window__qr-wait">
						<span style={mutedText}>{state === 'failed' ? t.qrFailed : t.qrLoading}</span>
					</div>
				)}
				// The label stays out of the file name: it can be a person's name.
				download={{ filename: `almstins-address-${network}.png`, label: t.qrDownload, style: linkStyle }}
			>
				<code className="ab-window__address">{address}</code>
				<CopyButton value={address} words={{ idle: t.copy, copied: `✓ ${t.copied}` }} style={copyStyle} />
				<p style={mutedText}>{t.qrScanCheck}</p>
				{network === 'evm' && <p style={mutedText}>{t.qrEvmNetworks(label)}</p>}
			</QrImage>
		</section>
	);
}

/**
 * The user's own wallet. A red warning comes first and hides the QR code and the copy button until
 * the user asks for them (owner decision, Dec 17, 2026). An amber one never hides them, so it comes
 * after them with its list of approvals closed: above, 48 approvals pushed the code out of sight
 * (owner decision, Dec 25, 2026). The full list is in the wallet's Details.
 */
function OwnWalletSend({ risk, children }: { risk: WalletRiskView | null | 'failed'; children: React.ReactNode }) {
	const lang = getClientLang();
	const t = getWalletRisks(lang);
	const [shown, setShown] = useState(false);
	if (risk === 'failed' || risk === null) return <>{children}<p style={mutedText}>{risk === null ? t.noChecksHere : t.unavailable}</p></>;
	const red = risk.risks.some((r) => r.level === 'red');
	const hidden = red && !shown;
	const question = <BrowserQuestion view={risk} lang={lang} />;
	return (
		<>
			<RiskBoxes view={risk} lang={lang} level="red" />
			{red && question}
			{hidden ? (
				<div className="wrisk-hidden">
					<p>{t.qrHidden}</p>
					<button type="button" className="wrisk-show" onClick={() => setShown(true)}>{t.showAnyway}</button>
				</div>
			) : children}
			<RiskBoxes view={risk} lang={lang} level="amber" foldList />
			{!red && question}
			<RiskStatus view={risk} lang={lang} />
		</>
	);
}

/** An address coins are not sent to from here: what it is and why there is no QR code. */
function NoSendSection({ entry }: { entry: DirectoryEntry }) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const dT = getDoNotSend(lang);
	const q = entry.quarantine;
	if (entry.kind === 'exchange') {
		return (
			<div className="ab-window__notice ab-window__notice--red">
				<p className="ab-window__notice-title">{t.belongsTo(entry.exchange)}</p>
				<p>{entry.sent > 0 ? t.youSentHere(entry.exchange) : entry.received > 0 ? t.onlyPaidYou : t.noTransfersHere(entry.exchange)}</p>
				<p>{t.exchangeNoQr}</p>
			</div>
		);
	}
	if (entry.kind === 'app') return <div className="ab-window__notice"><p>{t.contractWarning}</p></div>;
	return (
		<>
			{/* "Do not send": the user's own reminder, first thing in the window */}
			{entry.label?.do_not_send && (
				<div className="dns-banner" role="alert">
					<p className="dns-banner__title">⛔ {dT.bannerTitle}</p>
					<p className="dns-banner__body">{dT.bannerBody}</p>
				</div>
			)}
			{q && (
				<div className="ab-window__notice ab-window__notice--red" role="alert">
					<p className="ab-window__notice-title">{q.byUser ? '☠ ' : '⚠ '}{reasonOf(getQuarantine(lang), q)}</p>
					{q.imitates && <CopiedLine value={entry.address} original={q.imitates.address} caption={copiedCaption(getQuarantine(lang), q.imitates)} />}
				</div>
			)}
			<p style={mutedText}>{t.dangerNoQr}</p>
		</>
	);
}

const copyStyle = (state: string): React.CSSProperties => ({ ...smallButton, color: state === 'copied' ? 'var(--gain)' : 'var(--text-secondary)' });

// ── The modal ─────────────────────────────────────────────────────────────────

/** Kinds of entry coins are meant to be sent to. */
const PAYABLE = new Set<DirectoryEntry['kind']>(['own', 'saved', 'unnamed']);

export function AddressDetailsModal({ entry, risk = null, startEditing = false, handlers, onClose }: Props) {
	const all = getAddressLabels(getClientLang());
	const t = all.details;
	const titleId = useId();
	const closeRef = useRef<HTMLButtonElement>(null);

	const { address, label } = entry;
	const network = addressNetwork(address);
	const onchain = isOnchainAddress(address);
	const payable = PAYABLE.has(entry.kind);
	const qr = payable && onchain && network ? <QrSection address={address} network={network} label={entry.name} t={t} /> : null;
	const notOnchainText = address.toLowerCase().startsWith('cex:') ? t.notOnchain : t.notRecognized;

	// <Modal> closes on Escape and a backdrop click, keeps Tab inside, locks the page scroll and
	// gives focus back to the row that opened it. Focus starts on Close.
	return (
		<Modal onClose={onClose} labelledBy={titleId} initialFocus={closeRef}>
			<header style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
				<div style={{ flex: 1, minWidth: 0 }}>
					<p style={{ ...headingStyle, marginBottom: '0.2rem' }}>{t.dialogTitle}</p>
					<h2 id={titleId} style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>
						{entryName(entry)}
					</h2>
				</div>
				<button ref={closeRef} type="button" onClick={onClose} style={smallButton}>
					{t.close}
				</button>
			</header>

			{/* 1. Where to send: never for an exchange's address, a contract, or anything in the Danger zone. */}
			{qr && (entry.walletId ? <OwnWalletSend risk={risk}>{qr}</OwnWalletSend> : qr)}
			{!payable && <NoSendSection entry={entry} />}

			{/* 2. Name, notes and the rest of what can be done with it */}
			<EntryActions entry={entry} handlers={handlers} startEditing={startEditing} onRemoved={onClose} />

			{/* 3. Details */}
			<Section title={t.secDetails}>
				{label && <Field name={t.fieldCategory}>{categoryLabel(all, label.category)}</Field>}
				{label && <Field name={t.fieldChain}>{label.chain ? networkName(label.chain) : t.chainNotSet}</Field>}
				{!payable && (
					<Field name={t.fieldAddress}>
						<code style={{ fontFamily: MONO, fontSize: '0.8rem', color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>{address}</code>
					</Field>
				)}
				<div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
					{!payable && entry.kind !== 'danger' && <CopyButton value={address} words={{ idle: t.copy, copied: `✓ ${t.copied}` }} style={copyStyle} />}
					{onchain ? <ExplorerLinks address={address} savedChain={label?.chain ?? null} network={network} t={t} /> : <p style={mutedText}>{notOnchainText}</p>}
				</div>
				{label?.notes && <Field name={t.fieldNotes}>{label.notes}</Field>}
				{label?.phone_number && <Field name={t.fieldPhone}>{label.phone_number}</Field>}
			</Section>

			{/* 4. Verify: only a real on-chain address can be claimed. */}
			{onchain && <VerifySection address={address} t={t} lang={getClientLang()} />}

			{/* 5. Your history */}
			<HistorySection address={address} onchain={onchain} notOnchainText={notOnchainText} t={t} />
		</Modal>
	);
}

export default AddressDetailsModal;
