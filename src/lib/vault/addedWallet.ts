/**
 * The wallet just added in the Vault's Add Asset box, carried across the page reload that follows
 * it, so the page can say which wallet was added and show where it is. Only this tab keeps it, and
 * it is read once.
 */

export const ADDED_WALLET_KEY = 'almstins-wallet-added';

type SessionStore = Pick<Storage, 'getItem' | 'removeItem'>;

/** The id of the wallet added before this load, or null. Reading it clears it. */
export function takeAddedWallet(store: SessionStore): string | null {
	try {
		const id = store.getItem(ADDED_WALLET_KEY)?.trim() || null;
		if (id) store.removeItem(ADDED_WALLET_KEY);
		return id;
	} catch {
		return null; // storage is closed to this page: no message, and the wallet is still saved
	}
}
