/**
 * Which network an address belongs to, read from its shape alone. Moved out of
 * src/components/dashboard/AddressLabels.tsx so the Address Labels list and
 * GET /api/address-history read an address the same way.
 *
 * The order of the checks matters and is kept as it was: Litecoin, Bitcoin, Sui, EVM, Tron, Solana.
 * A Sui address (0x and 64 hex digits) is checked before EVM (0x and 40), and the Bitcoin check
 * runs before Solana, so a base58 Solana key that starts with 1 or 3 reads as a legacy Bitcoin
 * address (src/lib/sync/syncBtcAddress.ts notes the same ambiguity). Only the stored chain can
 * tell those apart.
 *
 * Base58 (Solana, legacy Litecoin) is case-sensitive and mixes cases, so those checks read the
 * address as typed. A legacy Litecoin address (L… or M…) is checked with Litecoin, before the
 * Solana check could take it; the price is the same ambiguity as Bitcoin's, for a 32 to 34
 * character Solana key that starts with L or M.
 *
 * A Tron address (T and 33 base58 characters) also fits the Solana pattern, so it is checked
 * just before Solana. Unlike the Bitcoin and Litecoin cases this costs nothing: no Solana key is
 * 34 characters long and starts with T (src/lib/addressFormats.ts, TRON_ADDRESS). Before December
 * 2026 a Tron address read as Solana here.
 *
 * An exchange account id (cex:<exchange>:<id>) is not a blockchain address: null.
 *
 * No database or server imports: React islands use this too.
 */

import { BASE58_CHAR, EVM_ADDRESS, SOLANA_ADDRESS, SUI_ADDRESS, TRON_ADDRESS } from './addressFormats';

const LTC_LEGACY = new RegExp(`^[LM]${BASE58_CHAR}{26,33}$`);

export type AddressNetwork = 'evm' | 'btc' | 'ltc' | 'sol' | 'sui' | 'trx';

export function addressNetwork(address: string): AddressNetwork | null {
	if (typeof address !== 'string' || !address) return null;
	const a = address.toLowerCase();
	if (a.startsWith('cex:'))                              return null;
	if (a.startsWith('ltc1') || LTC_LEGACY.test(address)) return 'ltc';
	if (a.startsWith('bc1') || /^[13][a-z0-9]/i.test(a)) return 'btc';
	if (SUI_ADDRESS.test(a))                               return 'sui';
	if (EVM_ADDRESS.test(a))                               return 'evm';
	if (TRON_ADDRESS.test(address))                        return 'trx';
	if (SOLANA_ADDRESS.test(address))                      return 'sol';
	return null;
}

/** True for an address on a chain; false for an exchange account id or anything unrecognized. */
export function isOnchainAddress(address: string): boolean {
	return addressNetwork(address) !== null;
}
