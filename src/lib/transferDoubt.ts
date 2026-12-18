/**
 * Whether a token transfer in a wallet's history is what it says it is. Pure: no database, no
 * network. One rule for the poisoning warnings, the address book and Agentics.
 *
 * Anyone can deploy a token, call it "USDC", and have it write "500 USDC, from your wallet, to my
 * look-alike address". The explorer lists that like any other transfer, and nothing left the
 * wallet. Two things tell a payment the user made from a line somebody else wrote:
 *
 *   - the token is the real one: its contract is the known contract of that symbol on that chain
 *     (src/lib/knownContracts.ts), which lets nobody move coins without the owner's permission;
 *   - or the wallet sent the transaction itself.
 *
 * Nothing is removed from the history because of this. It decides what counts as a payment.
 */

import { classifyContract, isKnownTokenContract } from './knownContracts';

/**
 * 'fake': a symbol Almstins knows, at a contract that is not its own, in a transaction the wallet
 * is not known to have sent. 'undecided': a token Almstins doesn't know, in a transaction the
 * wallet did not send (a payment sent through a relayer can look the same).
 */
export type TransferDoubt = 'fake' | 'undecided';

export interface TransferFacts {
	chain: string;
	symbol: string;
	/** The token's contract; null or empty for the chain's own coin, and for a row that doesn't say. */
	contract: string | null | undefined;
	direction: string;
	/** The wallet sent the transaction: true, false, or null when nothing on record says. */
	signed: boolean | null;
}

/** The doubt about one transfer, or null when there is none. */
export function transferDoubt(t: TransferFacts): TransferDoubt | null {
	if (!t.contract) return null;
	const verdict = classifyContract(t.chain, t.symbol, t.contract);
	// A real contract under another spelling of its symbol (USDC.e) is still the real one.
	if (verdict === 'legitimate' || (verdict === 'unknown' && isKnownTokenContract(t.contract))) return null;
	if (t.direction === 'in') return verdict === 'scam' ? 'fake' : null;
	if (t.direction !== 'out' || t.signed === true) return null;
	if (verdict === 'scam') return 'fake';
	return t.signed === false ? 'undecided' : null;
}

/**
 * Since when the wallet sync keeps the network fee of every transaction a wallet sent
 * (src/lib/sync/evmSyncRows.ts, live in late November 2026). The fee is what shows the wallet sent
 * it. Before that a token row could replace the row that held the fee, so for an older transaction
 * a missing fee says nothing.
 */
export const FEES_KEPT_SINCE = '2026-12-01';

/** What a stored row says about who sent the transaction. `feeFound`: the wallet paid its fee. */
export function signedFromFee(feeFound: boolean | null, atIso: string): boolean | null {
	if (feeFound === null) return null;
	if (feeFound) return true;
	return atIso >= FEES_KEPT_SINCE ? false : null;
}
