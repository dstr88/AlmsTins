/**
 * What can be done with an address, in its window: name it or edit its name and notes, mark it
 * "Do not send", move it to quarantine, or remove it from the book. One of the user's own tracked
 * wallets is renamed and removed in its Details window (WalletDetails.tsx).
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook } from '@/i18n/components/addressBook';
import { getAddressLabels } from '@/i18n/components/addressLabels';
import { getDoNotSend } from '@/i18n/components/doNotSend';
import { getQuarantine } from '@/i18n/components/quarantine';
import { LookalikePrompt, type LookalikeMatch } from '@/components/poisoning/LookalikePrompt';
import { SOURCE_RELEASED } from '@/lib/addressPoisoning';
import type { AddressLabel, DirectoryEntry } from '@/lib/addressLabels/directory';
import { CategorySelect, NetworkSelect } from './categoryOptions';
import type { SaveInput, SaveResult } from './useAddressBook';

export interface EntryHandlers {
	save: (input: SaveInput) => Promise<SaveResult>;
	setDoNotSend: (label: AddressLabel, on: boolean) => Promise<boolean>;
	remove: (label: AddressLabel) => Promise<boolean>;
	askQuarantine: (entry: DirectoryEntry) => void;
	/** Opens the Details of one of the user's own wallets. */
	openWallet: (walletId: string) => void;
}

function EntryEditor({ entry, save, onDone }: { entry: DirectoryEntry; save: EntryHandlers['save']; onDone: () => void }) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const lT = getAddressLabels(lang);
	const l = entry.label;
	const notesId = useId();
	const [name, setName] = useState(l?.label ?? entry.name ?? '');
	const [category, setCategory] = useState(l?.category === 'personal' ? 'own_wallet' : l?.category || (entry.kind === 'exchange' ? 'exchange' : entry.kind === 'app' ? 'defi' : 'counterparty'));
	const [chain, setChain] = useState(l?.chain ?? '');
	const [notes, setNotes] = useState(l?.notes ?? '');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [lookalike, setLookalike] = useState<LookalikeMatch | null>(null);
	const nameRef = useRef<HTMLInputElement>(null);
	useEffect(() => nameRef.current?.focus(), []);

	async function submit(confirmLookalike = false) {
		if (!name.trim()) return setError(t.nameRequired);
		setBusy(true);
		setError(null);
		const done = await save({
			address: entry.address, label: name.trim(), category, chain: chain || null, notes: notes.trim() || null,
			// The phone number is part of what makes a saved entry itself, so it stays as it was.
			phoneNumber: l?.phone_number || null,
			confirmLookalike,
		});
		setBusy(false);
		if (done.ok) return onDone();
		if (done.lookalike) setLookalike(done.lookalike);
		else setError(done.message ?? t.actionFailed);
	}

	return (
		<form className="ab-edit" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
			<input ref={nameRef} className="ab-input" type="text" aria-label={lT.details.fieldLabel} placeholder={lT.placeholderLabel} value={name} onChange={(e) => setName(e.target.value)} />
			<div className="ab-form__fields">
				<CategorySelect value={category} onChange={setCategory} t={lT} />
				<NetworkSelect value={chain} onChange={setChain} t={lT} />
			</div>
			<label className="ab-edit__notes" htmlFor={notesId}>{t.notesLabel}</label>
			<textarea id={notesId} className="ab-input" rows={3} maxLength={2000} placeholder={t.notesPlaceholder} value={notes} onChange={(e) => setNotes(e.target.value)} />
			{error && <p className="ab-status ab-status--bad" role="alert">{error}</p>}
			{lookalike ? (
				<LookalikePrompt entered={entry.address} match={lookalike} busy={busy} onCancel={() => setLookalike(null)} onSaveAnyway={() => void submit(true)} />
			) : (
				<div className="ab-actions">
					<button type="submit" className="ab-btn ab-btn--accent" disabled={busy}>{busy ? t.savingBtn : t.saveBtn}</button>
					<button type="button" className="ab-btn" disabled={busy} onClick={onDone}>{t.cancelBtn}</button>
				</div>
			)}
		</form>
	);
}

export function EntryActions({ entry, handlers, startEditing, onRemoved }: {
	entry: DirectoryEntry;
	handlers: EntryHandlers;
	startEditing: boolean;
	onRemoved: () => void;
}) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const dT = getDoNotSend(lang);
	const qT = getQuarantine(lang);
	const [editing, setEditing] = useState(startEditing);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const label = entry.label;

	async function run(action: () => Promise<boolean>, failed: string, then?: () => void) {
		setBusy(true);
		setError(null);
		const ok = await action();
		setBusy(false);
		if (!ok) setError(failed);
		else then?.();
	}

	// In quarantine already: releasing it is done on the Quarantine page, which asks first.
	if (entry.quarantine) return <a className="ab-inline-link" href="/dashboard/quarantine">{t.openQuarantine} →</a>;
	if (editing) return <EntryEditor entry={entry} save={handlers.save} onDone={() => setEditing(false)} />;

	const removable = label && (label.source === 'user' || label.source === SOURCE_RELEASED);
	return (
		<div className="ab-window__actions">
			{entry.walletId && <p className="ab-facts">{t.ownOnPage} <button type="button" className="ab-inline-link" onClick={() => handlers.openWallet(entry.walletId!)}>{t.openDetails}</button></p>}
			<div className="ab-actions">
				{!entry.walletId && (
					<button type="button" className="ab-btn ab-btn--accent" onClick={() => setEditing(true)}>{label ? t.editBtn : t.addName}</button>
				)}
				{label && (
					<button type="button" className="dns-toggle" title={dT.markTitle} aria-pressed={label.do_not_send === true} disabled={busy} onClick={() => void run(() => handlers.setDoNotSend(label, !label.do_not_send), dT.toggleFailed)}>
						{label.do_not_send ? dT.unmarkBtn : dT.markBtn}
					</button>
				)}
				{entry.network && !entry.walletId && (
					<button type="button" className="q-to-quarantine" title={qT.toQuarantineTitle} onClick={() => handlers.askQuarantine(entry)}>{qT.toQuarantineBtn}</button>
				)}
				{removable && (
					<button type="button" className="ab-btn ab-btn--danger" disabled={busy} onClick={() => void run(() => handlers.remove(label), t.actionFailed, onRemoved)}>
						{getAddressLabels(lang).removeBtn}
					</button>
				)}
			</div>
			{error && <p className="ab-status ab-status--bad" role="alert">{error}</p>}
		</div>
	);
}
