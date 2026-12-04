/**
 * "Find my other addresses" (plan of Dec 4, 2026): the shapes GET /api/wallets/[id]/own-addresses
 * returns and the Wallets page shows (src/components/dashboard/WalletOwnAddresses.tsx). Types only,
 * no imports with side effects, so the React island can import it.
 *
 * The boundary, stated once here and enforced in the walk: this reads only transactions a wallet
 * the account added has signed, and tells only that account. It is never run on an address the
 * account has not claimed as its own: not from the public wallet checker, not from an admin view.
 * A found address is a guess until the user says it is theirs.
 */

import type { UtxoChain } from '@/lib/sync/utxoChain';

/**
 * - `spent_together`: the address was an input beside the user's own input in one transaction, so
 *   the same keys signed both. The oldest and most reliable rule in the field.
 * - `looks_like_change`: an output of a transaction the user signed that was never seen before it,
 *   of the same address type as the inputs, not a round amount while another output is.
 */
export type OwnAddressRule = 'spent_together' | 'looks_like_change';

/** `sure` only when every link in the chain back to the user's wallet was `spent_together`. */
export type OwnAddressConfidence = 'sure' | 'probable';

export interface OwnAddressEvidence {
	txid: string;
	/** The block time (ISO) or null when the explorer gave none. */
	at: string | null;
	/** The address already known as the user's that this one was found through. */
	through: string;
}

export interface OwnAddressSuggestion {
	address: string;
	chain: UtxoChain;
	rule: OwnAddressRule;
	confidence: OwnAddressConfidence;
	evidence: OwnAddressEvidence;
	/** 1 for an address found from the starting wallet, 2 for one found from a hop-1 address, and so on. */
	hop: number;
	/** The address's current confirmed balance in satoshis (litoshis), or null when it couldn't be read. */
	balanceSats: number | null;
	/** How many transactions funded the address, or null when it couldn't be read. */
	fundedCount: number | null;
}

/** What stopped a walk before every found address was read. */
export type WalkStop = 'hops' | 'addresses' | 'calls' | null;

export interface OwnAddressReport {
	ok: true;
	walletId: string;
	chain: UtxoChain;
	/** The starting wallet's address. */
	address: string;
	checkedAt: string;
	/** False while the walk is still running: the page polls for the rest. */
	complete: boolean;
	suggestions: OwnAddressSuggestion[];
	/** How many addresses the walk read (the starting wallet counts). */
	addressesRead: number;
	callsUsed: number;
	stoppedAt: WalkStop;
	/** True when the explorer couldn't be reached for some address; the list may be short. */
	explorerErrors: number;
}

/** A suggestion's state in the account's record (own_address_suggestions). */
export type SuggestionStatus = 'suggested' | 'added' | 'dismissed' | 'limit_refused';

export interface StoredSuggestion extends OwnAddressSuggestion {
	status: SuggestionStatus;
	/** The wallet it was found from. */
	foundFromWalletId: string;
	/** Set when a refused add's Vault notice was closed by the user. */
	noticeClosedAt: string | null;
	updatedAt: string;
}
