/**
 * Adding an address to the book: type or paste it, or read it from a screenshot, then name it.
 * An address that starts and ends like a saved one is asked about before it is saved
 * (LookalikePrompt). A section further down can fill the form in (`seed`), for example "Add an
 * address" under an exchange.
 */

import React, { useEffect, useRef, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressLabels } from '@/i18n/components/addressLabels';
import { getDoNotSend } from '@/i18n/components/doNotSend';
import { LookalikePrompt, type LookalikeMatch } from '@/components/poisoning/LookalikePrompt';
import { CategorySelect, NetworkSelect } from './categoryOptions';
import type { SaveInput, SaveResult } from './useAddressBook';

export interface FormSeed {
	label?: string;
	category?: string;
	/** Changes each time the form is asked for, so the same seed works twice. */
	n: number;
}

type Status = { text: string; tone: 'plain' | 'good' | 'bad' } | null;

export function AddressForm({ save, seed }: { save: (input: SaveInput) => Promise<SaveResult>; seed: FormSeed | null }) {
	const t = getAddressLabels(getClientLang());
	const dT = getDoNotSend(getClientLang());
	const [address, setAddress] = useState('');
	const [label, setLabel] = useState('');
	const [category, setCategory] = useState('counterparty');
	const [chain, setChain] = useState('');
	const [phone, setPhone] = useState('');
	const [doNotSend, setDoNotSend] = useState(false);
	const [saving, setSaving] = useState(false);
	const [scanning, setScanning] = useState(false);
	const [scanResult, setScanResult] = useState<string | null>(null);
	const [status, setStatus] = useState<Status>(null);
	const [lookalike, setLookalike] = useState<{ entered: string; match: LookalikeMatch } | null>(null);
	const fileRef = useRef<HTMLInputElement>(null);
	const addressRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (!seed) return;
		setLabel(seed.label ?? '');
		setCategory(seed.category ?? 'counterparty');
		addressRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
		addressRef.current?.focus({ preventScroll: true });
	}, [seed?.n]);

	async function scan(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		e.target.value = ''; // so the same picture can be picked again
		if (!file) return;
		setScanning(true);
		setScanResult(null);
		setStatus({ text: t.statusScanning, tone: 'plain' });
		try {
			const body = new FormData();
			body.append('image', file);
			const res = await fetch('/api/extract-address', { method: 'POST', body });
			const data = (await res.json()) as { addresses?: string[]; error?: boolean; message?: string };
			const found = data.addresses ?? [];
			if (!res.ok || data.error) setStatus({ text: t.statusScanFailed(data.message ?? '?'), tone: 'bad' });
			else if (found.length === 0) setStatus({ text: t.statusNoAddress, tone: 'plain' });
			else {
				setAddress(found[0]);
				setScanResult(found.length === 1 ? `✓ ${found[0]}` : t.statusFoundMultiple(found.length));
				setStatus(null);
			}
		} catch (err) {
			setStatus({ text: t.statusScanError(err instanceof Error ? err.message : '?'), tone: 'bad' });
		}
		setScanning(false);
	}

	async function add(confirm = false) {
		const addr = address.replace(/\s+/g, '');
		const name = label.trim();
		if (!addr) return setStatus({ text: t.statusAddressRequired, tone: 'plain' });
		if (!name) return setStatus({ text: t.statusLabelRequired, tone: 'plain' });
		setSaving(true);
		setStatus({ text: t.statusSaving, tone: 'plain' });
		const done = await save({
			address: addr, label: name, category, chain: chain || null, notes: null, phoneNumber: phone || null, doNotSend,
			// A confirmation only covers the exact address the prompt showed.
			confirmLookalike: confirm && lookalike?.entered === addr,
		});
		setSaving(false);
		if (!done.ok) {
			if (done.lookalike) {
				setLookalike({ entered: addr, match: done.lookalike });
				setStatus(null);
			} else setStatus({ text: done.message ?? t.statusSaveFailed, tone: 'bad' });
			return;
		}
		setLookalike(null);
		setAddress('');
		setLabel('');
		setCategory('counterparty');
		setChain('');
		setPhone('');
		setDoNotSend(false);
		setScanResult(null);
		setStatus({ text: t.statusSaved, tone: 'good' });
	}

	return (
		<form className="ab-form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
			<div className="ab-form__top">
				<span className="ab-eyebrow">{t.formEyebrow}</span>
				<input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void scan(e)} />
				<button type="button" className="ab-btn ab-btn--accent" onClick={() => fileRef.current?.click()} disabled={scanning} title={t.scanBtnTitle}>
					{scanning ? t.scanBtnScanning : t.scanBtnLabel}
				</button>
			</div>
			{scanResult && <p className="ab-form__scan">{scanResult}</p>}
			<div className="ab-form__fields">
				<input
					ref={addressRef}
					className="ab-input ab-input--address"
					type="text"
					aria-label={t.placeholderAddress}
					placeholder={t.placeholderAddress}
					value={address}
					onChange={(e) => { setAddress(e.target.value); setScanResult(null); }}
				/>
				<input className="ab-input" type="text" aria-label={t.details.fieldLabel} placeholder={t.placeholderLabel} value={label} onChange={(e) => setLabel(e.target.value)} />
				<CategorySelect value={category} onChange={setCategory} t={t} />
				<NetworkSelect value={chain} onChange={setChain} t={t} />
				<input className="ab-input" type="tel" aria-label={t.placeholderPhone} placeholder={t.placeholderPhone} value={phone} onChange={(e) => setPhone(e.target.value)} />
				<button type="submit" className="ab-btn ab-btn--accent" disabled={saving}>{saving ? t.saveBtnSaving : t.saveBtnSave}</button>
			</div>
			<label className="dns-check">
				<input type="checkbox" checked={doNotSend} onChange={(e) => setDoNotSend(e.target.checked)} />
				<span>{dT.checkboxLabel}</span>
				<span className="dns-check__hint">{dT.checkboxHint}</span>
			</label>
			{status && <p className={`ab-status ab-status--${status.tone}`} role="status">{status.text}</p>}
			{lookalike && (
				<LookalikePrompt entered={lookalike.entered} match={lookalike.match} busy={saving} onCancel={() => setLookalike(null)} onSaveAnyway={() => void add(true)} />
			)}
		</form>
	);
}
