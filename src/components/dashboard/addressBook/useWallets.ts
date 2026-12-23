/**
 * The user's own tracked wallets on the Addresses page, and every change made to them there: add,
 * rename (with "Whose account is this?") and delete. Each change goes to the server first and shows
 * only once it is saved.
 */

import { useState } from 'react';

export interface OwnWallet {
	id: string;
	address: string;
	label: string | null;
	/** The chains the wallet is tagged with. An XPR Network account name has no shape, so only this tells it. */
	chains?: string[];
	/** "Whose account is this?": free text the user typed; React renders it as text. */
	ownerLabel?: string | null;
}

// The same limit the server applies (src/lib/walletOwnerLabel.ts OWNER_LABEL_MAX).
export const OWNER_LABEL_MAX = 60;

export type RenameResult = 'ok' | 'owner_too_long' | 'failed';
export type AddResult = { ok: true } | { ok: false; message: string | null };

export interface WalletsState {
	wallets: OwnWallet[];
	add: (input: { address: string; label: string; chains: string[] }) => Promise<AddResult>;
	rename: (wallet: OwnWallet, label: string, ownerLabel: string) => Promise<RenameResult>;
	remove: (wallet: OwnWallet) => Promise<boolean>;
}

export function useWallets(initial: OwnWallet[]): WalletsState {
	const [wallets, setWallets] = useState(initial);

	async function add(input: { address: string; label: string; chains: string[] }): Promise<AddResult> {
		try {
			const res = await fetch('/api/wallets', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(input),
			});
			const data = await res.json().catch(() => null);
			if (!res.ok || !data) return { ok: false, message: typeof data?.message === 'string' ? data.message : null };
			const added: OwnWallet = { id: data.id, address: data.address, label: data.label, chains: Array.isArray(data.chains) ? data.chains : undefined, ownerLabel: null };
			setWallets((prev) => [...prev.filter((w) => w.id !== added.id), added]);
			return { ok: true };
		} catch {
			return { ok: false, message: null };
		}
	}

	async function rename(wallet: OwnWallet, label: string, owner: string): Promise<RenameResult> {
		const ownerChanged = owner !== (wallet.ownerLabel ?? '');
		try {
			const res = await fetch(`/api/wallets/${wallet.id}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				// The owner goes only when it changed (an empty value clears it).
				body: JSON.stringify(ownerChanged ? { label, ownerLabel: owner } : { label }),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) return data?.error === 'OWNER_LABEL_TOO_LONG' ? 'owner_too_long' : 'failed';
			const ownerLabel = ownerChanged ? (typeof data?.ownerLabel === 'string' ? data.ownerLabel : null) : (wallet.ownerLabel ?? null);
			setWallets((prev) => prev.map((w) => (w.id === wallet.id ? { ...w, label, ownerLabel } : w)));
			return 'ok';
		} catch {
			return 'failed';
		}
	}

	async function remove(wallet: OwnWallet): Promise<boolean> {
		try {
			const res = await fetch(`/api/wallets/${wallet.id}`, { method: 'DELETE' });
			if (!res.ok) return false;
			setWallets((prev) => prev.filter((w) => w.id !== wallet.id));
			return true;
		} catch {
			return false;
		}
	}

	return { wallets, add, rename, remove };
}
