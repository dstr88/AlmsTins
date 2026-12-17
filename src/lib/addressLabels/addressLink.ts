/**
 * The web address of one entry in the address book: /dashboard/wallets#address=…
 *
 * The address sits after the #, the part a browser never sends to a server, so opening an entry
 * leaves no wallet address in any log. Pure; used by every screen that links to the book.
 */

import { isOnchainAddress } from '@/lib/addressNetwork';

export const ADDRESS_BOOK_PATH = '/dashboard/wallets';
const PREFIX = '#address=';

export function addressBookLink(address: string): string {
	return `${ADDRESS_BOOK_PATH}${PREFIX}${encodeURIComponent(address.trim())}`;
}

/** The link, or null for anything that is not an on-chain address: an exchange account id has no window to open. */
export function addressBookHref(value: string | null | undefined): string | null {
	const address = value?.trim() ?? '';
	return isOnchainAddress(address) ? addressBookLink(address) : null;
}

/** The address a page's #… names, or null. */
export function addressFromHash(hash: string): string | null {
	if (!hash.startsWith(PREFIX)) return null;
	try {
		const value = decodeURIComponent(hash.slice(PREFIX.length)).trim();
		// Letters and digits only, and no longer than any address, before anything reads its shape.
		return /^[A-Za-z0-9]{1,100}$/.test(value) ? value : null;
	} catch {
		return null;
	}
}

/**
 * The wallet a page's #wallet-… names (the id in the warning email's link, src/i18n/emails/walletRisk.ts),
 * or null. The caller looks it up among the user's own wallets.
 */
export function walletFromHash(hash: string): string | null {
	return /^#wallet-(.{1,100})$/.exec(hash)?.[1] ?? null;
}
