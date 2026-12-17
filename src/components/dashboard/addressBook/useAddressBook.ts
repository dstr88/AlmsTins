/**
 * The address book's data on the page: the saved addresses, the quarantine, and every change the
 * user can make to them. Each change goes to the server first and shows only once it is saved.
 * The quarantine and released addresses are kept in step with a wallet's Details (quarantineEvents.ts).
 */

import { useEffect, useState } from 'react';
import type { AddressLabel } from '@/lib/addressLabels/directory';
import type { QuarantineEntry } from '@/lib/quarantineEntry';
import type { LookalikeMatch } from '@/components/poisoning/LookalikePrompt';
import { sameAddressKey } from '@/lib/addressPoisoning';
import { emitQuarantine, onQuarantine, onReleased } from '@/components/poisoning/quarantineEvents';

export interface SaveInput {
	address: string;
	label: string;
	category: string;
	chain: string | null;
	notes: string | null;
	phoneNumber: string | null;
	/** Left out to keep the mark an address already has. */
	doNotSend?: boolean;
	confirmLookalike?: boolean;
}

export type SaveResult =
	| { ok: true; saved: AddressLabel }
	/** The address looks like one already saved: the user is asked before it is saved. */
	| { ok: false; lookalike: LookalikeMatch }
	| { ok: false; lookalike?: undefined; message: string | null };

export interface AddressBookState {
	labels: AddressLabel[];
	quarantine: QuarantineEntry[];
	save: (input: SaveInput) => Promise<SaveResult>;
	setDoNotSend: (label: AddressLabel, on: boolean) => Promise<boolean>;
	remove: (label: AddressLabel) => Promise<boolean>;
	movedToQuarantine: (address: string, list: QuarantineEntry[] | null) => void;
}

export function useAddressBook(initialLabels: AddressLabel[], initialQuarantine: QuarantineEntry[]): AddressBookState {
	const [labels, setLabels] = useState(initialLabels);
	const [quarantine, setQuarantine] = useState(initialQuarantine);

	useEffect(() => onQuarantine(setQuarantine), []);
	useEffect(() => onReleased((row) => {
		const r = row as unknown as AddressLabel;
		setLabels((prev) => [r, ...prev.filter((l) => l.id !== r.id)]);
	}), []);

	async function save(input: SaveInput): Promise<SaveResult> {
		try {
			const res = await fetch('/api/address-labels', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(input),
			});
			const data = await res.json().catch(() => null);
			if (res.status === 409 && data?.lookalike) return { ok: false, lookalike: data.lookalike };
			if (!res.ok || !data) return { ok: false, message: typeof data?.message === 'string' ? data.message : null };
			const saved = data as AddressLabel;
			setLabels((prev) => (prev.some((l) => l.id === saved.id) ? prev.map((l) => (l.id === saved.id ? saved : l)) : [saved, ...prev]));
			return { ok: true, saved };
		} catch {
			return { ok: false, message: null };
		}
	}

	// The category is kept: the mark is a reminder beside it.
	async function setDoNotSend(label: AddressLabel, on: boolean): Promise<boolean> {
		try {
			const res = await fetch('/api/address-labels', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ id: label.id, doNotSend: on }),
			});
			const data = await res.json().catch(() => null);
			if (!res.ok || !data) return false;
			setLabels((prev) => prev.map((l) => (l.id === label.id ? { ...l, do_not_send: data.do_not_send === true } : l)));
			return true;
		} catch {
			return false;
		}
	}

	async function remove(label: AddressLabel): Promise<boolean> {
		try {
			const res = await fetch(`/api/address-labels?id=${encodeURIComponent(label.id)}`, { method: 'DELETE' });
			if (!res.ok) return false;
			setLabels((prev) => prev.filter((l) => l.id !== label.id));
			return true;
		} catch {
			return false;
		}
	}

	function movedToQuarantine(address: string, list: QuarantineEntry[] | null) {
		const key = sameAddressKey(address);
		setLabels((prev) => prev.filter((l) => sameAddressKey(l.address) !== key));
		if (list) emitQuarantine(list);
	}

	return { labels, quarantine, save, setDoNotSend, remove, movedToQuarantine };
}
