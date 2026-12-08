/**
 * How far each wallet's history has been read, and the Bookkeeping bar built from it.
 *
 * Decided with Donnie, Dec 7, 2026: a progress bar that does not look complete says the app has
 * not finished its job, so the bar measures only the app's job, reading the wallets. A wallet read
 * through its last sync is finished; one last synced six months ago is six months behind. Items
 * only the user can decide (Needs Attention) are counted beside the bar and never lower it.
 *
 * No service gives a wallet's transaction count up front (Bitcoin's explorer aside), so progress
 * is measured in time: the share of the wallet's life, from its first record to today, that has
 * been read. A read within the last day counts as up to date.
 *
 * Pure: no database or server imports, so the page's bundled script uses it too.
 */

import { shortenAddress } from '@/lib/addressDisplay';

export const DAY_MS = 86_400_000;
/** A wallet read through less than this long ago is up to date. */
export const UP_TO_DATE_MS = DAY_MS;

export interface WalletReadInput {
	id: string;
	name: string;
	/** The wallet's first record, or when it was added when it has none (ms). */
	firstMs: number | null;
	/** How far its history has been read (ms), or null when it has never been read. */
	readThroughMs: number | null;
}

export interface WalletProgress {
	id: string;
	name: string;
	/** 0 to 1: the share of the wallet's life that has been read. */
	fraction: number;
	upToDate: boolean;
	neverRead: boolean;
	/** How far behind today the read is (ms); null when never read. */
	behindMs: number | null;
	readThroughMs: number | null;
	firstMs: number | null;
}

export function walletProgress(w: WalletReadInput, nowMs: number): WalletProgress {
	const base = { id: w.id, name: w.name, readThroughMs: w.readThroughMs, firstMs: w.firstMs };
	if (w.readThroughMs === null) return { ...base, fraction: 0, upToDate: false, neverRead: true, behindMs: null };
	const behindMs = Math.max(0, nowMs - w.readThroughMs);
	if (behindMs < UP_TO_DATE_MS) return { ...base, fraction: 1, upToDate: true, neverRead: false, behindMs };
	const first = Math.min(w.firstMs ?? w.readThroughMs, w.readThroughMs);
	const life = nowMs - first;
	const fraction = life <= 0 ? 0 : Math.min(1, Math.max(0, (w.readThroughMs - first) / life));
	return { ...base, fraction, upToDate: false, neverRead: false, behindMs };
}

export interface SyncProgress {
	/** 0 to 1: every wallet's progress, weighted by how long it has been in use. 1 when every wallet is up to date. */
	fraction: number;
	walletCount: number;
	upToDateCount: number;
	/** True when every wallet is up to date (and when there are none). */
	allUpToDate: boolean;
	/** The wallet furthest behind: one never read first, then the oldest read. Null when all are up to date. */
	furthest: WalletProgress | null;
	wallets: WalletProgress[];
}

export function syncProgress(inputs: readonly WalletReadInput[], nowMs: number): SyncProgress {
	const wallets = inputs.map((w) => walletProgress(w, nowMs));
	const upToDateCount = wallets.filter((w) => w.upToDate).length;
	const allUpToDate = upToDateCount === wallets.length;
	let weight = 0;
	let read = 0;
	for (const w of wallets) {
		// At least a day of weight, so a wallet added today still counts.
		const life = Math.max(DAY_MS, nowMs - (w.firstMs ?? w.readThroughMs ?? nowMs));
		weight += life;
		read += life * w.fraction;
	}
	const fraction = allUpToDate ? 1 : weight > 0 ? Math.min(read / weight, 0.999) : 0;
	const behind = wallets.filter((w) => !w.upToDate);
	const furthest = behind.find((w) => w.neverRead) ?? behind.sort((a, b) => (b.behindMs ?? 0) - (a.behindMs ?? 0))[0] ?? null;
	return { fraction, walletCount: wallets.length, upToDateCount, allUpToDate, furthest, wallets };
}

export type BehindUnit = 'day' | 'week' | 'month' | 'year';

/** How far behind, in the largest whole unit: 6 months, 2 weeks, 3 days. At least 1 day. */
export function behindIn(ms: number): { n: number; unit: BehindUnit } {
	const days = Math.max(1, Math.floor(ms / DAY_MS));
	if (days >= 365) return { n: Math.floor(days / 365), unit: 'year' };
	if (days >= 60) return { n: Math.floor(days / 30), unit: 'month' };
	if (days >= 14) return { n: Math.floor(days / 7), unit: 'week' };
	return { n: days, unit: 'day' };
}

/** The bar's percentage: 100 only when every wallet is up to date, never rounded up to 100 otherwise. */
export function progressPercent(p: Pick<SyncProgress, 'fraction' | 'allUpToDate'>): number {
	if (p.allUpToDate) return 100;
	return Math.min(99, Math.floor(p.fraction * 100));
}

/** A wallet's name for one line of text: its label, or a long address shortened the shared way. */
export function shortWalletName(name: string): string {
	const n = name.trim();
	return n.length > 20 && !/\s/.test(n) ? shortenAddress(n) : n;
}
