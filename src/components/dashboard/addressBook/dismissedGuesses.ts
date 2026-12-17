/**
 * "Is this your Coinbase address?" answered with No: remembered in this browser so it isn't asked
 * on every visit. Nothing goes to the server. A short code of the address is kept, never the
 * address, so a shared computer doesn't hold a list of someone's addresses.
 */

const KEY = 'almstins:not-my-exchange';
const MAX = 200;

/** FNV-1a, 32 bits: enough to recognize an address again, far too little to get it back. */
export function codeOf(address: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < address.length; i++) h = Math.imul(h ^ address.charCodeAt(i), 0x01000193) >>> 0;
	return h.toString(36);
}

export function readDismissed(): Set<string> {
	try {
		const list = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
		return new Set(Array.isArray(list) ? list.map(String) : []);
	} catch {
		return new Set();
	}
}

export function dismiss(address: string): Set<string> {
	const next = [...readDismissed(), codeOf(address)].slice(-MAX);
	try {
		window.localStorage.setItem(KEY, JSON.stringify(next));
	} catch {
		// Storage is off: it is hidden until the page is reloaded.
	}
	return new Set(next);
}
