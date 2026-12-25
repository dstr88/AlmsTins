/**
 * Which network a wallet on the Addresses page is on: the chains saved with a wallet being added,
 * from the symbol typed and the address's shape, and the one network a saved wallet is shown under.
 * Pure.
 */

import { BECH32_PREFIX, SOLANA_ADDRESS } from '@/lib/addressFormats';
import { addressNetwork, type AddressNetwork } from '@/lib/addressNetwork';
import { CHAINS, DEFAULT_WALLET_CHAINS, chainsForSymbol, normalizeChain, type ChainId } from '@/lib/chains';

const CHAIN_OF: Partial<Record<AddressNetwork, ChainId>> = { btc: 'bitcoin', ltc: 'litecoin', sol: 'solana', sui: 'sui', trx: 'tron' };

/** The longest older Bitcoin address (1… or 3…). A longer one that starts that way is a Solana address. */
const BITCOIN_LEGACY_MAX = 35;

/** The one chain an address's shape names, or null for an EVM address (it works on several) and anything unknown. */
function chainOfShape(address: string): ChainId | null {
	if (address.length > BITCOIN_LEGACY_MAX && !BECH32_PREFIX.test(address) && SOLANA_ADDRESS.test(address)) return 'solana';
	const network = addressNetwork(address);
	return (network && CHAIN_OF[network]) ?? null;
}

/** The chains to save with a new wallet. With no symbol, the address's shape decides. */
export function chainsForNewWallet(symbol: string, address: string): string[] {
	const s = symbol.trim().toUpperCase();
	const known = chainsForSymbol(s);
	if (known) return known;
	if (!s) {
		const chain = chainOfShape(address.trim());
		if (chain) return [chain];
	}
	return s ? [s.toLowerCase()] : [...DEFAULT_WALLET_CHAINS];
}

/** The network a saved wallet is shown under, or null for one with no address of its own. */
export function walletNetwork(address: string, chains?: readonly string[]): AddressNetwork | 'xpr' | null {
	// An XPR Network account is a name with no shape of its own, so only its chain tells.
	return chains?.some((c) => normalizeChain(c) === 'xpr') ? 'xpr' : addressNetwork(address);
}

/** Its name on the page. */
export const NETWORK_NAME: Record<AddressNetwork | 'xpr', string> = {
	evm: 'EVM', btc: 'Bitcoin', ltc: 'Litecoin', sol: 'Solana', sui: 'Sui', trx: 'Tron', xpr: CHAINS.xpr.name,
};
