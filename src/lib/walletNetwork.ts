/**
 * Which network a wallet on the Addresses page is on: the chains saved with a wallet being added,
 * from the symbol typed and the address's shape, and the one network a saved wallet is shown under.
 * Pure.
 */

import { SUI_ADDRESS, TRON_ADDRESS } from '@/lib/addressFormats';
import { addressNetwork, type AddressNetwork } from '@/lib/addressNetwork';
import { CHAINS, DEFAULT_WALLET_CHAINS, chainsForSymbol, normalizeChain } from '@/lib/chains';

/** The chains to save with a new wallet. With no symbol, the address's shape decides. */
export function chainsForNewWallet(symbol: string, address: string): string[] {
	const s = symbol.trim().toUpperCase();
	const known = chainsForSymbol(s);
	if (known) return known;
	if (!s) {
		const l = address.toLowerCase();
		if (l.startsWith('ltc1')) return ['litecoin'];
		if (l.startsWith('bc1') || /^[13]/.test(address)) return ['bitcoin'];
		if (SUI_ADDRESS.test(l)) return ['sui'];
		if (TRON_ADDRESS.test(address.trim())) return ['tron'];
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
