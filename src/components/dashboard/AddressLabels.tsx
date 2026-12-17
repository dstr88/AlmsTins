import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressLabels } from '@/i18n/components/addressLabels';
import { addressNetwork } from '@/lib/addressNetwork';
import { AddressDetailsModal } from './AddressDetailsModal';
import { shortenAddress } from '@/lib/addressDisplay';
import { CopyButton } from '@/components/ui/CopyButton';
import { LookalikePrompt, type LookalikeMatch } from '@/components/poisoning/LookalikePrompt';
import { getQuarantine } from '@/i18n/components/quarantine';
import { sameAddressKey, SOURCE_RELEASED } from '@/lib/addressPoisoning';
import type { QuarantineEntry } from '@/lib/quarantineEntry';
import { QuarantinePrompt } from '@/components/poisoning/QuarantinePrompt';
import { emitQuarantine, onQuarantine, onReleased } from '@/components/poisoning/quarantineEvents';
import '@/components/poisoning/quarantine.css';
import { getDoNotSend } from '@/i18n/components/doNotSend';
import './doNotSend.css';

export type AddressLabel = {
	id: string;
	address: string;
	label: string;
	source: string;
	category?: string | null;
	chain?: string | null;
	notes?: string | null;
	phone_number?: string | null;
	/** "Do not send": shown in red so the user remembers not to send money here (src/lib/addressLabels/doNotSend.ts). */
	do_not_send?: boolean;
};

type Props = {
	labels: AddressLabel[];
	/** The quarantine (src/lib/quarantine.ts), loaded with the page: for the quiet link's count. */
	quarantine?: QuarantineEntry[];
	/** The account's own wallets: their rows get no "To quarantine" button. */
	ownAddresses?: string[];
};

const NETWORK_COLORS: Record<string, string> = {
	// Distinct per-network series colors (chart-readability exception, see CLAUDE.md)
	EVM: '#a78bfa',
	BTC: '#f97316',
	LTC: '#94a3b8',
	SOL: '#22d3ee',
	SUI: '#34d399',
	'???': 'var(--text-muted)',
};

const inputStyle: React.CSSProperties = {
	flex: 1,
	minWidth: '180px',
	padding: '0.45rem 0.75rem',
	borderRadius: '8px',
	border: '1px solid var(--border-bright)',
	background: 'var(--border-subtle)',
	color: 'var(--text-secondary)',
	fontSize: '0.875rem',
	outline: 'none',
	boxSizing: 'border-box' as const,
};

const NO_ADDRESSES: string[] = [];

// ── Component ─────────────────────────────────────────────────────────────────
export function AddressLabels({ labels: initial, quarantine: initialQuarantine = [], ownAddresses = NO_ADDRESSES }: Props) {
	const t = getAddressLabels(getClientLang());
	const qT = getQuarantine(getClientLang());
	const dT = getDoNotSend(getClientLang());
	// The quarantine itself lives behind each wallet's Quarantine button and on its own page; here
	// it is only a quiet link, shown when something is in it, and a "To quarantine" button per row.
	const [quarantine, setQuarantine] = useState<QuarantineEntry[]>(initialQuarantine);
	useEffect(() => onQuarantine(setQuarantine), []);
	// An address released from quarantine elsewhere on the page joins the book here.
	useEffect(() => onReleased((row) => {
		const r = row as unknown as AddressLabel;
		setLabels(prev => [r, ...prev.filter(l => l.id !== r.id)]);
	}), []);

	// Address book → quarantine: the prompt asks why, then saves (QuarantinePrompt.tsx). The server
	// answers with the quarantine as it now stands, which the wallet cards pick up too. Not offered
	// on one of the user's own wallets, nor on an exchange account id, which is not an address.
	const [asking, setAsking] = useState<AddressLabel | null>(null);
	const own = useMemo(() => new Set(ownAddresses.map((a) => sameAddressKey(a))), [ownAddresses]);
	const canQuarantine = (address: string) => {
		const key = sameAddressKey(address);
		return !!key && !own.has(key);
	};
	function movedToQuarantine(address: string, list: QuarantineEntry[] | null) {
		const key = sameAddressKey(address);
		setAsking(null);
		setLabels(prev => prev.filter(l => sameAddressKey(l.address) !== key));
		if (list) emitQuarantine(list);
	}

	const [labels,       setLabels]       = useState<AddressLabel[]>(initial);
	const [address,      setAddress]      = useState('');
	const [labelText,    setLabelText]    = useState('');
	const [status,       setStatus]       = useState<string | null>(null);
	const [saving,       setSaving]       = useState(false);
	const [category,     setCategory]     = useState('counterparty');
	const [chain,        setChain]        = useState('');
	const [notes,        setNotes]        = useState('');
	const [phoneNumber,  setPhoneNumber]  = useState('');
	const [doNotSend,    setDoNotSend]    = useState(false);
	// The row whose "Do not send" mark is being changed, so its button can't be pressed twice.
	const [marking,      setMarking]      = useState<string | null>(null);
	const [scanning,     setScanning]     = useState(false);
	const [scanResult,   setScanResult]   = useState<string | null>(null);
	// Set when the server answers that the address looks like a saved one: "Did you mean …?".
	const [lookalike,    setLookalike]    = useState<{ entered: string; match: LookalikeMatch } | null>(null);
	const [selected,     setSelected]     = useState<AddressLabel | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	async function handleScanUpload(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		if (!file) return;

		// Reset so the same file can be picked again
		e.target.value = '';

		setScanning(true);
		setScanResult(null);
		setStatus(t.statusScanning);

		try {
			const form = new FormData();
			form.append('image', file);

			const res  = await fetch('/api/extract-address', { method: 'POST', body: form });
			const data = await res.json() as { addresses?: string[]; error?: boolean; message?: string };

			if (!res.ok || data.error) {
				setStatus(t.statusScanFailed(data.message ?? 'Unknown error'));
				setScanning(false);
				return;
			}

			const found = data.addresses ?? [];
			if (found.length === 0) {
				setStatus(t.statusNoAddress);
				setScanning(false);
				return;
			}

			// Pre-fill with the first address; if multiple, show a picker
			setAddress(found[0]);
			if (found.length === 1) {
				setScanResult(`✓ Found: ${found[0]}`);
				setStatus(null);
			} else {
				setScanResult(t.statusFoundMultiple(found.length));
				setStatus(null);
			}
		} catch (err: unknown) {
			setStatus(t.statusScanError(err instanceof Error ? err.message : 'Unknown'));
		}

		setScanning(false);
	}

	async function handleAdd(confirmLookalike = false) {
		const addr = address.replace(/\s+/g, '');
		// A confirmation only covers the exact address the prompt showed; an edited one is asked about again.
		if (confirmLookalike && lookalike?.entered !== addr) confirmLookalike = false;
		const lbl  = labelText.trim();
		if (!addr) { setStatus(t.statusAddressRequired); return; }
		if (!lbl)  { setStatus(t.statusLabelRequired);  return; }

		setSaving(true);
		setStatus(t.statusSaving);
		try {
			const res  = await fetch('/api/address-labels', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ address: addr, label: lbl, category, chain: chain || null, notes: notes || null, phoneNumber: phoneNumber || null, doNotSend, confirmLookalike }),
			});
			const data = await res.json();
			if (res.status === 409 && data?.lookalike) {
				setLookalike({ entered: addr, match: data.lookalike });
				setStatus(null);
				setSaving(false);
				return;
			}
			if (!res.ok) { setStatus(data.message ?? t.statusSaveFailed); setSaving(false); return; }
			setLookalike(null);

			setLabels(prev => {
				const existing = prev.findIndex(l => l.address === data.address);
				if (existing >= 0) {
					const next = [...prev];
					next[existing] = data;
					return next;
				}
				return [data, ...prev];
			});
			setAddress('');
			setLabelText('');
			setCategory('counterparty');
			setChain('');
			setNotes('');
			setPhoneNumber('');
			setDoNotSend(false);
			setStatus(t.statusSaved);
		} catch (e: unknown) {
			setStatus('Error: ' + (e instanceof Error ? e.message : 'Unknown'));
		}
		setSaving(false);
	}

	// Put the "Do not send" mark on a saved address, or take it off. The category is kept.
	async function toggleDoNotSend(l: AddressLabel) {
		setMarking(l.id);
		setStatus(null);
		try {
			const res = await fetch('/api/address-labels', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ id: l.id, doNotSend: !l.do_not_send }),
			});
			const data = await res.json().catch(() => null);
			if (!res.ok || !data) { setStatus(dT.toggleFailed); return; }
			setLabels(prev => prev.map(x => (x.id === l.id ? { ...x, do_not_send: data.do_not_send === true } : x)));
		} catch {
			setStatus(dT.toggleFailed);
		} finally {
			setMarking(null);
		}
	}

	async function handleDelete(id: string) {
		const res = await fetch(`/api/address-labels?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
		if (res.ok || res.status === 204) {
			setLabels(prev => prev.filter(l => l.id !== id));
		}
	}

	return (
		<div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>

			{/* ── Header ──────────────────────────────────────────────────── */}
			<header>
				<p style={{ margin: '0 0 0.15rem', fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', opacity: 0.45 }}>
					{t.eyebrow}
				</p>
				<h2 style={{ margin: 0, fontSize: '1.55rem', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
					{t.heading}
				</h2>
				<p style={{ margin: '0.3rem 0 0', fontSize: '0.78rem', opacity: 0.4, lineHeight: 1.5, maxWidth: '560px' }}>
					{t.description}
				</p>
			</header>

			{/* ── Add form ─────────────────────────────────────────────────── */}
			<div style={{
				background: 'var(--border-subtle)',
				border: '1px solid var(--border-bright)',
				borderRadius: '14px',
				padding: '1.25rem 1.35rem',
			}}>
				<div style={{
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'space-between',
					marginBottom: '0.85rem',
					flexWrap: 'wrap',
					gap: '0.5rem',
				}}>
					<span style={{
						fontSize: '0.72rem',
						fontWeight: 700,
						letterSpacing: '0.1em',
						textTransform: 'uppercase',
						opacity: 0.4,
					}}>
						{t.formEyebrow}
					</span>

					{/* Hidden file input */}
					<input
						ref={fileInputRef}
						type="file"
						accept="image/*"
						style={{ display: 'none' }}
						onChange={handleScanUpload}
					/>

					{/* Scan screenshot button */}
					<button
						type="button"
						onClick={() => fileInputRef.current?.click()}
						disabled={scanning}
						title={t.scanBtnTitle}
						style={{
							display: 'flex',
							alignItems: 'center',
							gap: '0.4rem',
							padding: '0.35rem 0.85rem',
							borderRadius: '8px',
							border: '1px solid var(--accent-dim)',
							background: scanning ? 'var(--accent-soft)' : 'var(--accent-soft)',
							color: scanning ? 'var(--accent-dim)' : 'var(--accent)',
							fontWeight: 700,
							fontSize: '0.78rem',
							cursor: scanning ? 'not-allowed' : 'pointer',
							whiteSpace: 'nowrap',
							transition: 'background 0.15s',
						}}
					>
						{scanning ? t.scanBtnScanning : t.scanBtnLabel}
					</button>
				</div>

				{/* Scan result banner */}
				{scanResult && (
					<div style={{
						fontSize: '0.78rem',
						color: 'var(--gain)',
						background: 'var(--gain-bg)',
						border: '1px solid var(--gain-bg)',
						borderRadius: '7px',
						padding: '0.45rem 0.75rem',
						marginBottom: '0.75rem',
					}}>
						{scanResult}
					</div>
				)}

				<div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
					<input
						type="text"
						placeholder={t.placeholderAddress}
						value={address}
						onChange={e => { setAddress(e.target.value); setScanResult(null); }}
						onKeyDown={e => { if (e.key === 'Enter') handleAdd(); }}
						style={inputStyle}
					/>
					<input
						type="text"
						placeholder={t.placeholderLabel}
						value={labelText}
						onChange={e => setLabelText(e.target.value)}
						onKeyDown={e => { if (e.key === 'Enter') handleAdd(); }}
						style={{ ...inputStyle, maxWidth: '260px' }}
					/>
					<select
						value={category}
						onChange={e => setCategory(e.target.value)}
						style={{ ...inputStyle, maxWidth: '180px' }}
					>
						<option value="counterparty">{t.catCounterparty}</option>
						<option value="defi">{t.catDefiProtocol}</option>
						<option value="exchange">{t.catExchange}</option>
						<option value="own_wallet">{t.catPersonalWallet}</option>
						<option value="bridge">{t.catBridge}</option>
						<option value="other">{t.catOther}</option>
					</select>
					<select
						value={chain}
						onChange={e => setChain(e.target.value)}
						style={{ ...inputStyle, maxWidth: '150px' }}
					>
						<option value="">{t.allChains}</option>
						<option value="bitcoin">Bitcoin</option>
						<option value="ethereum">Ethereum</option>
						<option value="polygon">Polygon</option>
						<option value="avalanche">Avalanche</option>
						<option value="bsc">BSC</option>
						<option value="arbitrum">Arbitrum</option>
						<option value="optimism">Optimism</option>
						<option value="litecoin">Litecoin</option>
					</select>
					<input
						type="tel"
						placeholder={t.placeholderPhone}
						value={phoneNumber}
						onChange={e => setPhoneNumber(e.target.value)}
						onKeyDown={e => { if (e.key === 'Enter') handleAdd(); }}
						style={{ ...inputStyle, maxWidth: '220px' }}
					/>
					<button
						type="button"
						onClick={() => handleAdd()}
						disabled={saving}
						style={{
							padding: '0.45rem 1.2rem',
							borderRadius: '8px',
							border: '1px solid var(--accent-dim)',
							background: saving ? 'var(--accent-soft)' : 'var(--accent-soft)',
							color: saving ? 'var(--accent-dim)' : 'var(--accent)',
							fontWeight: 700,
							fontSize: '0.875rem',
							cursor: saving ? 'not-allowed' : 'pointer',
							whiteSpace: 'nowrap',
							transition: 'background 0.15s',
						}}
					>
						{saving ? t.saveBtnSaving : t.saveBtnSave}
					</button>
				</div>
				<label className="dns-check">
					<input type="checkbox" checked={doNotSend} onChange={e => setDoNotSend(e.target.checked)} />
					<span>{dT.checkboxLabel}</span>
					<span className="dns-check__hint">{dT.checkboxHint}</span>
				</label>
				{status && (
					<p style={{
						margin: '0.6rem 0 0',
						fontSize: '0.8rem',
						color: status.startsWith('✓') ? 'var(--gain)' : status.startsWith('Error') ? 'var(--loss)' : 'var(--text-muted)',
					}}>
						{status}
					</p>
				)}
				{lookalike && (
					<LookalikePrompt
						entered={lookalike.entered}
						match={lookalike.match}
						busy={saving}
						onCancel={() => setLookalike(null)}
						onSaveAnyway={() => handleAdd(true)}
					/>
				)}
			</div>

			{/* ── Labels list ──────────────────────────────────────────────── */}
			<div>
			{labels.length === 0 ? (
				<div style={{
					padding: '2rem 1.5rem',
					borderRadius: '14px',
					border: '1px dashed var(--border-bright)',
					textAlign: 'center',
					color: 'var(--text-muted)',
					fontSize: '0.875rem',
				}}>
					{t.emptyState}
				</div>
			) : (
				<div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
					{labels.map(l => {
						const network = addressNetwork(l.address)?.toUpperCase() ?? '???';
						const netColor = NETWORK_COLORS[network] ?? 'var(--text-muted)';
						return (
							<div
								key={l.id}
								className={l.do_not_send ? 'dns-row dns-row--marked' : 'dns-row'}
								style={{
									display: 'flex',
									alignItems: 'center',
									gap: '0.75rem',
									padding: '0.75rem 1rem',
									borderRadius: '10px',
									background: 'var(--border-subtle)',
									border: '1px solid var(--border-bright)',
									transition: 'background 0.12s',
									flexWrap: 'wrap',
								}}
							>
								{l.do_not_send && <span className="dns-pill">⛔ {dT.pill}</span>}

								{/* Network badge */}
								<span style={{
									fontSize: '0.65rem',
									fontWeight: 700,
									letterSpacing: '0.08em',
									color: netColor,
									background: `${netColor}18`,
									border: `1px solid ${netColor}33`,
									padding: '0.15rem 0.45rem',
									borderRadius: '999px',
									flexShrink: 0,
									minWidth: '2.5rem',
									textAlign: 'center',
								}}>
									{network}
								</span>

								{/* Category badge */}
								{(() => {
									// Distinct per-category series colors (chart-readability exception)
									const catColors: Record<string, string> = {
										defi:     '#a78bfa',
										exchange: '#fbbf24',
										personal: '#34d399',
										own_wallet: '#34d399',
										bridge:   '#60a5fa',
									};
									const catLabels: Record<string, string> = {
										defi:     t.catBadgeDefi,
										exchange: t.catBadgeExchange,
										personal: t.catBadgePersonal,
										own_wallet: t.catBadgePersonal,
										bridge:   t.catBadgeBridge,
										other:    t.catBadgeOther,
									};
									const cat = l.category ?? '';
									if (!cat || cat === 'counterparty') return null;
									const color = catColors[cat] ?? 'var(--text-muted)';
									return (
										<span style={{
											fontSize: '0.65rem',
											fontWeight: 700,
											letterSpacing: '0.06em',
											color,
											background: `${color}18`,
											border: `1px solid ${color}33`,
											padding: '0.15rem 0.45rem',
											borderRadius: '999px',
											flexShrink: 0,
											textAlign: 'center',
										}}>
											{catLabels[cat] ?? cat}
										</span>
									);
								})()}

								{/* Chain badge */}
								{l.chain && (
									<span style={{
										fontSize: '0.65rem',
										fontWeight: 600,
										letterSpacing: '0.05em',
										color: 'var(--text-secondary)',
										background: 'var(--surface-card-2)',
										border: '1px solid var(--surface-card-2)',
										padding: '0.15rem 0.45rem',
										borderRadius: '999px',
										flexShrink: 0,
										opacity: 0.6,
										textAlign: 'center',
									}}>
										{l.chain}
									</span>
								)}

								{/* Label + address: one button that opens the details modal. Copy and Remove keep their own behavior. */}
								<div style={{
									display: 'flex',
									flexDirection: 'column',
									gap: '0.15rem',
									flex: 1,
									minWidth: '120px',
								}}>
									<span style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', flexWrap: 'wrap' }}>
										<button
											type="button"
											aria-label={t.details.openDetails(l.label)}
											onClick={e => { e.currentTarget.focus(); setSelected(l); }}
											style={{
												display: 'flex',
												alignItems: 'baseline',
												gap: '0.75rem',
												flexWrap: 'wrap',
												background: 'none',
												border: 'none',
												padding: 0,
												margin: 0,
												font: 'inherit',
												textAlign: 'left',
												cursor: 'pointer',
												color: 'inherit',
											}}
										>
											{/* Label */}
											<span style={{
												fontWeight: 600,
												fontSize: '0.9rem',
												color: 'var(--text-secondary)',
												minWidth: '100px',
												textDecoration: 'underline',
												textDecorationColor: 'var(--border-bright)',
												textUnderlineOffset: '3px',
											}}>
												{l.label}
											</span>
											{/* Shortened address */}
											<span style={{
												fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
												fontSize: '0.75rem',
												color: 'var(--text-muted)',
											}}>
												{shortenAddress(l.address)}
											</span>
										</button>
										<CopyButton value={l.address} variant="icon" />
									</span>
									{l.phone_number && (
										<span style={{
											fontSize: '0.72rem',
											color: 'var(--accent)',
											fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
											letterSpacing: '0.02em',
										}}>
											{l.phone_number}
										</span>
									)}
								</div>

								{/* Source badge */}
								{l.source === SOURCE_RELEASED && (
									<span className="q-released-badge">{qT.releasedBadge}</span>
								)}
								{l.source === 'auto' && (
									<span style={{
										fontSize: '0.65rem',
										color: 'var(--accent)',
										background: 'var(--accent-soft)',
										border: '1px solid var(--accent-soft)',
										padding: '0.1rem 0.4rem',
										borderRadius: '999px',
										flexShrink: 0,
									}}>
										{t.sourceCommunity}
									</span>
								)}

								{/* Do not send: mark or unmark, the category stays as it is */}
								<button
									type="button"
									className="dns-toggle"
									title={dT.markTitle}
									aria-pressed={l.do_not_send === true}
									disabled={marking === l.id}
									onClick={() => void toggleDoNotSend(l)}
								>
									{l.do_not_send ? dT.unmarkBtn : dT.markBtn}
								</button>

								{/* To quarantine: asks why first, and the answer can be skipped */}
								{canQuarantine(l.address) && (
									<button
										type="button"
										className="q-to-quarantine"
										title={qT.toQuarantineTitle}
										onClick={() => setAsking(l)}
									>
										{qT.toQuarantineBtn}
									</button>
								)}

								{/* Remove */}
								{(l.source === 'user' || l.source === SOURCE_RELEASED) && (
									<button
										type="button"
										onClick={() => handleDelete(l.id)}
										style={{
											padding: '0.25rem 0.6rem',
											borderRadius: '7px',
											border: '1px solid var(--loss-border)',
											background: 'transparent',
											color: 'var(--loss)',
											fontSize: '0.75rem',
											fontWeight: 600,
											cursor: 'pointer',
											flexShrink: 0,
											transition: 'background 0.12s',
										}}
									>
										{t.removeBtn}
									</button>
								)}
							</div>
						);
					})}
				</div>
			)}
			</div>

			{/* ── Quarantine: a quiet link, only when something is in it ────── */}
			{quarantine.length > 0 && (
				<a className="q-link" href="/dashboard/quarantine">{qT.link(quarantine.length)} →</a>
			)}

			{asking && (
				<QuarantinePrompt
					target={{ address: asking.address, labelId: asking.id, label: asking.label }}
					onClose={() => setAsking(null)}
					onMoved={movedToQuarantine}
				/>
			)}
			{selected && <AddressDetailsModal label={selected} onClose={() => setSelected(null)} />}
		</div>
	);
}

export default AddressLabels;
