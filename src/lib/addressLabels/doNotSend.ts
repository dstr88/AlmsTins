/**
 * "Do not send": a mark the user puts on a saved address so they never pay it by mistake (Donnie,
 * Dec 4, 2026, for an exchange's payout wallet that only ever sent to him). The mark is a column of
 * its own on address_labels, so the address keeps its category: an exchange stays an exchange for
 * transfer matching and auto-classify.
 *
 * Where it shows: the address book row (red border, a "Do not send" pill and a toggle), the
 * address details window (a red banner), and the Wallet & Site Checker for a signed-in user (a red
 * warning when the checked address is one they marked). Almstins never sends money, so this is a
 * warning before the user sends from another app, not a block.
 *
 * This module is pure and runs in the browser too. The column itself is added by
 * ./server/doNotSendColumn.ts.
 */

import { sameAddressKey } from '@/lib/addressPoisoning';

/** The stored value as a boolean: 1, true or '1' are marked; anything else is not. */
export function isMarkedDoNotSend(value: unknown): boolean {
	return value === true || value === 1 || value === '1' || value === 't';
}

export interface DoNotSendEntry {
	address: string;
	label: string;
	doNotSend: boolean;
}

/**
 * The marked entry for this exact address, or null. Exact means the same address once its case is
 * normalized the way the address itself allows (sameAddressKey): a look-alike is not a match here,
 * the look-alike warning covers those.
 */
export function findDoNotSend<E extends DoNotSendEntry>(address: string | null | undefined, book: readonly E[]): E | null {
	const key = sameAddressKey(address);
	if (!key) return null;
	for (const entry of book) {
		if (entry.doNotSend && sameAddressKey(entry.address) === key) return entry;
	}
	return null;
}
