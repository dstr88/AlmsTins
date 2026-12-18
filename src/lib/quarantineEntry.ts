/**
 * One quarantine entry as the screens receive it, and the rule for the wallet button's count.
 * Import-light so React islands can use it; the list itself is built in src/lib/quarantine.ts.
 */

import type { PoisonSignal } from './addressPoisoning';
import type { QuarantineReason } from './quarantineReasons';

export interface QuarantineEntry {
	/** The address, in its stored form. */
	address: string;
	/** Why the rules flagged it; null when it is here only because the user quarantined it. */
	signal: PoisonSignal | null;
	/** The address it looks like (signals B and C): a saved entry, or, with no label, one the user sent money to. */
	imitates: { address: string; label: string | null } | null;
	/** The user quarantined it themselves (shown with ☠). */
	byUser: boolean;
	/** When it first appeared in the history (ISO), or when the user quarantined it. */
	firstAt: string | null;
	/** Transfers with it in the history. */
	transfers: number;
	/** What it sent in, in US dollars, priced transfers only. */
	usdIn: number;
	/** The account's wallets (wallets row ids) it touched. */
	wallets: string[];
	/** When the user quarantined it (ISO). The fields from here on are only there when byUser is true. */
	quarantinedAt?: string;
	/** Why, in the user's own choice and words. Absent when they skipped it. */
	reason?: QuarantineReason;
	note?: string;
	/** What it was called in the address book, its notes and its "Do not send" mark. */
	saved?: { label: string; notes: string | null; doNotSend: boolean };
}

/** True when an entry counts toward the red number on a wallet's Quarantine button. */
export function countsOnButton(e: Pick<QuarantineEntry, 'signal' | 'byUser'>): boolean {
	return e.signal === 'lookalike' || e.signal === 'both';
}

/** Look-alikes first, then what the user quarantined, then senders of tiny amounts. The order within each stays. */
export function mostDangerousFirst<E extends Pick<QuarantineEntry, 'signal' | 'byUser'>>(entries: readonly E[]): E[] {
	const rank = (e: E) => (countsOnButton(e) ? 0 : e.byUser ? 1 : 2);
	return [...entries].sort((a, b) => rank(a) - rank(b));
}
