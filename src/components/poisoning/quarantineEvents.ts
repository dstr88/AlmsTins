/**
 * The Addresses page has two islands, the wallet cards (WalletOverview) and the address book
 * (AddressLabels), and quarantine actions happen in both. They keep each other in step with two
 * window events instead of a page reload.
 *
 * The Transactions page draws its rows in a plain script, so two more events go between that script
 * and the shared prompt (QuarantinePromptHost): asking for it, and the address that then moved.
 */

import type { QuarantineEntry } from '@/lib/quarantineEntry';

const QUARANTINE = 'almstins:quarantine';
const RELEASED = 'almstins:address-released';

/** The quarantine as it now stands. */
export function emitQuarantine(list: QuarantineEntry[]): void {
	window.dispatchEvent(new CustomEvent(QUARANTINE, { detail: list }));
}

export function onQuarantine(fn: (list: QuarantineEntry[]) => void): () => void {
	const h = (e: Event) => fn((e as CustomEvent<QuarantineEntry[]>).detail);
	window.addEventListener(QUARANTINE, h);
	return () => window.removeEventListener(QUARANTINE, h);
}

/** An address released into the address book: the saved row as the API returned it. */
export function emitReleased(row: Record<string, unknown>): void {
	window.dispatchEvent(new CustomEvent(RELEASED, { detail: row }));
}

export function onReleased(fn: (row: Record<string, unknown>) => void): () => void {
	const h = (e: Event) => fn((e as CustomEvent<Record<string, unknown>>).detail);
	window.addEventListener(RELEASED, h);
	return () => window.removeEventListener(RELEASED, h);
}

const ASK = 'almstins:ask-quarantine';
const MOVED = 'almstins:address-quarantined';

/** Ask the page's QuarantinePromptHost to open the prompt for an address. */
export function askQuarantine(address: string): void {
	window.dispatchEvent(new CustomEvent(ASK, { detail: address }));
}

export function onAskQuarantine(fn: (address: string) => void): () => void {
	const h = (e: Event) => fn((e as CustomEvent<string>).detail);
	window.addEventListener(ASK, h);
	return () => window.removeEventListener(ASK, h);
}

/** An address the user just moved to quarantine, in its stored form. */
export function emitMoved(address: string): void {
	window.dispatchEvent(new CustomEvent(MOVED, { detail: address }));
}

export function onMoved(fn: (address: string) => void): () => void {
	const h = (e: Event) => fn((e as CustomEvent<string>).detail);
	window.addEventListener(MOVED, h);
	return () => window.removeEventListener(MOVED, h);
}
