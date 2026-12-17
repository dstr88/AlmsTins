/**
 * Which wallets the hourly update reads next (owner decision, Dec 17, 2026).
 *
 *   - An account used in the last 30 days: each wallet about once a day.
 *   - An account not used for longer: about once a week, until someone comes back.
 *   - The wallets that have waited longest go first, a few an hour, so the work is spread over the
 *     day and a restart interrupts one small batch.
 *
 * "Waited" is measured from how far the wallet's TRANSACTIONS were read, never from its newest
 * balance. Until Dec 2026 the weekly Bitcoin, Litecoin, Tron and XPR jobs looked at the balance,
 * which the Vault saves each time it is opened, so a wallet whose owner opened the Vault during
 * the week was skipped every week.
 *
 * A wallet that could not be read waits RETRY_AFTER_MS and then takes its turn behind the others,
 * so one that always fails cannot hold up the rest.
 *
 * Pure: no database, no clock of its own.
 */

import { DAY_MS } from '@/lib/sync/readProgress';

const HOUR_MS = 3_600_000;

/** An account counts as in use for this many days after its last active day. */
export const ACTIVE_DAYS = 30;
/** In use: due four hours before the day is up, so the hourly batch reaches it inside the day. */
export const ACTIVE_DUE_AFTER_MS = 20 * HOUR_MS;
/** Not in use: the same margin inside a week. */
export const IDLE_DUE_AFTER_MS = 7 * DAY_MS - 4 * HOUR_MS;
/** After a read that failed or stopped part-way. */
export const RETRY_AFTER_MS = 6 * HOUR_MS;

/** The last time the update tried a wallet, and whether the whole read worked. */
export interface WalletAttempt {
	atMs: number;
	ok: boolean;
}

export interface DueWalletInput {
	id: string;
	/** How far the wallet's transactions were read (ms), or null when they never were. */
	readThroughMs: number | null;
	lastAttempt: WalletAttempt | null;
	/** The account's last active UTC day, YYYY-MM-DD, or null when none is recorded. */
	lastActiveDay: string | null;
}

/** Whether the account was used in the last ACTIVE_DAYS days. No recorded day counts as not used. */
export function accountInUse(lastActiveDay: string | null, nowMs: number): boolean {
	if (!lastActiveDay) return false;
	const ms = Date.parse(`${lastActiveDay.slice(0, 10)}T00:00:00Z`);
	return Number.isFinite(ms) && nowMs - ms < (ACTIVE_DAYS + 1) * DAY_MS;
}

/** When the wallet was last known to be read to the present (ms), or null. */
function lastGoodMs(w: DueWalletInput): number | null {
	const tried = w.lastAttempt?.ok ? w.lastAttempt.atMs : null;
	if (w.readThroughMs === null) return tried;
	return tried === null ? w.readThroughMs : Math.max(w.readThroughMs, tried);
}

const waitingToRetry = (w: DueWalletInput, nowMs: number): boolean =>
	w.lastAttempt !== null && !w.lastAttempt.ok && nowMs - w.lastAttempt.atMs < RETRY_AFTER_MS;

/** Whether the wallet's next read is due. */
export function walletIsDue(w: DueWalletInput, nowMs: number): boolean {
	if (waitingToRetry(w, nowMs)) return false;
	const good = lastGoodMs(w);
	if (good === null) return true;
	return nowMs - good >= (accountInUse(w.lastActiveDay, nowMs) ? ACTIVE_DUE_AFTER_MS : IDLE_DUE_AFTER_MS);
}

/** Whether the wallet is more than a day behind, for the update that runs when someone returns. */
export function walletNeedsCatchUp(w: DueWalletInput, nowMs: number): boolean {
	if (waitingToRetry(w, nowMs)) return false;
	const good = lastGoodMs(w);
	return good === null || nowMs - good >= DAY_MS;
}

/** Longest wait first: from the later of the last read and the last try. Never read or tried: first. */
export function longestWaitFirst<T extends DueWalletInput>(wallets: readonly T[]): T[] {
	const since = (w: DueWalletInput) => Math.max(w.readThroughMs ?? 0, w.lastAttempt?.atMs ?? 0);
	return [...wallets].sort((a, b) => since(a) - since(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The fewest wallets an hourly run takes when that many are due. */
export const MIN_BATCH = 3;
/** Every wallet fits in this many hourly runs, inside the 20 hours above with room to spare. */
export const RUNS_PER_ROUND = 16;

/** How many wallets one hourly run takes, for this many wallets in all. */
export function batchSize(totalWallets: number): number {
	return Math.max(MIN_BATCH, Math.ceil(totalWallets / RUNS_PER_ROUND));
}

/** The wallets one hourly run reads. */
export function pickDueWallets<T extends DueWalletInput>(wallets: readonly T[], nowMs: number): T[] {
	return longestWaitFirst(wallets.filter((w) => walletIsDue(w, nowMs))).slice(0, batchSize(wallets.length));
}
