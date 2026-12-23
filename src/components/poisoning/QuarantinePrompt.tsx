/**
 * "Why are you quarantining this address?" (Donnie, Dec 17, 2026): the one window every
 * "To quarantine" button opens, in the address book, the Transactions page and the transaction
 * details panel. A reason and a note, both optional, so moving toward safety is still one click
 * away. It does the saving itself and hands back the address and the quarantine as it now stands.
 *
 * It sits above the transaction details drawer (z-index 9998), which can be open under it.
 * The label is the user's own text and is rendered as text only.
 */

import React, { useId, useRef, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getQuarantine } from '@/i18n/components/quarantine';
import { QUARANTINE_NOTE_MAX, QUARANTINE_REASONS, type QuarantineReason } from '@/lib/quarantineReasons';
import type { QuarantineEntry } from '@/lib/quarantineEntry';
import { Modal } from '@/components/ui/Modal';
import './quarantine.css';

const ABOVE_DRAWER = { zIndex: 10000 };

export interface QuarantineTarget {
	address: string;
	/** The address book entry it was asked from, with its name. */
	labelId?: string;
	label?: string;
}

export function QuarantinePrompt({
	target,
	onClose,
	onMoved,
}: {
	target: QuarantineTarget;
	onClose: () => void;
	onMoved: (address: string, quarantine: QuarantineEntry[] | null) => void;
}) {
	const t = getQuarantine(getClientLang());
	const titleId = useId();
	const groupName = useId();
	const [reason, setReason] = useState<QuarantineReason | null>(null);
	const [note, setNote] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const firstRef = useRef<HTMLInputElement>(null);

	async function move() {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			const res = await fetch('/api/address-quarantine', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ ...(target.labelId ? { labelId: target.labelId } : { address: target.address }), reason, note }),
			});
			const data = await res.json().catch(() => null);
			if (!res.ok || !data) {
				setError(data?.error === 'own_wallet' ? t.ownWallet : data?.error === 'not_an_address' ? t.notAnAddress : t.quarantineFailed);
				setBusy(false);
				return;
			}
			onMoved(String(data.address ?? target.address), Array.isArray(data.quarantine) ? data.quarantine : null);
		} catch {
			setError(t.quarantineFailed);
			setBusy(false);
		}
	}

	return (
		<Modal labelledBy={titleId} onClose={onClose} initialFocus={firstRef} maxWidth="480px" backdropStyle={ABOVE_DRAWER}>
			<form className="q-ask" onSubmit={(e) => { e.preventDefault(); void move(); }}>
				<h2 id={titleId} className="q-modal__title">{t.promptTitle}</h2>
				<div>
					{target.label && <p className="q-ask__text">{t.savedAs(target.label)}</p>}
					<code className="q-ask__address">{target.address}</code>
				</div>
				<p className="q-ask__text">{t.promptOptional}</p>
				<fieldset className="q-ask__reasons" aria-labelledby={titleId} disabled={busy}>
					{QUARANTINE_REASONS.map((r, i) => (
						<label key={r} className="q-ask__reason">
							<input ref={i === 0 ? firstRef : undefined} type="radio" name={groupName} value={r} checked={reason === r} onChange={() => setReason(r)} />
							<span>{t.reasons[r]}</span>
						</label>
					))}
				</fieldset>
				<label className="q-ask__note">
					<span>{t.noteLabel}</span>
					<textarea rows={2} maxLength={QUARANTINE_NOTE_MAX} value={note} placeholder={t.notePlaceholder} disabled={busy} onChange={(e) => setNote(e.target.value)} />
				</label>
				<p className="q-ask__text">{t.promptKept}</p>
				{error && <p className="q-prompt__error" role="alert">{error}</p>}
				<div className="q-ask__actions">
					<button type="button" className="q-ask__cancel" onClick={onClose} disabled={busy}>{t.cancel}</button>
					<button type="submit" className="q-ask__move" disabled={busy}>{busy ? t.moving : t.move}</button>
				</div>
			</form>
		</Modal>
	);
}
