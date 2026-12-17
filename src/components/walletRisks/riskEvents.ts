/**
 * The Addresses page has two islands that show the same warnings (the wallet cards and the address
 * book). An answer to the old-wallet question or a finished approvals check in one shows in the
 * other at once, through one window event, as the quarantine does (quarantineEvents.ts).
 */

import { useEffect, useState } from 'react';
import type { WalletRiskView } from '@/lib/walletRisks/rules';

const CHANGED = 'almstins:wallet-risks';

function emit(views: WalletRiskView[]): void {
	window.dispatchEvent(new CustomEvent(CHANGED, { detail: views }));
}

async function ask(init?: RequestInit): Promise<WalletRiskView[] | null> {
	try {
		const res = await fetch('/api/wallet-risks', { credentials: 'same-origin', ...init });
		const data = res.ok ? ((await res.json()) as { ok?: boolean; wallets?: WalletRiskView[] }) : null;
		return data?.ok && Array.isArray(data.wallets) ? data.wallets : null;
	} catch {
		return null;
	}
}

/** The warnings as they stand now, or null when signed out or when they can't be read. */
export const fetchRisks = (): Promise<WalletRiskView[] | null> => ask();

/** Reads the warnings again and shows them everywhere on the page. */
export async function refreshRisks(): Promise<void> {
	const views = await ask();
	if (views) emit(views);
}

/** Saves the answer to the old-wallet question; false when it couldn't be saved. */
export async function answerQuestion(walletId: string, madeInBrowser: 'yes' | 'no' | null): Promise<boolean> {
	const views = await ask({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ walletId, madeInBrowser }) });
	if (views) emit(views);
	return views !== null;
}

/** The page's warnings, starting from what the server sent; null when the server couldn't read them. */
export function useWalletRisks(initial: WalletRiskView[] | null): WalletRiskView[] | null {
	const [views, setViews] = useState(initial);
	useEffect(() => {
		const h = (e: Event) => setViews((e as CustomEvent<WalletRiskView[]>).detail);
		window.addEventListener(CHANGED, h);
		return () => window.removeEventListener(CHANGED, h);
	}, []);
	return views;
}
