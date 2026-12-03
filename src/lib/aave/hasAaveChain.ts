import { DEFAULT_ERC20_CHAINS } from '@/lib/constants';
import { EVM_ADDRESS } from '@/lib/addressFormats';
import { AAVE_CHAIN_BY_ID } from '@/lib/chains';

const AAVE_CHAINS: readonly unknown[] = Object.values(AAVE_CHAIN_BY_ID);

/**
 * Whether a wallet row can hold Aave positions: an EVM address on at least one chain we query.
 * `chains` arrives as JSON text or as an array, depending on the driver. Empty, missing or
 * unreadable chains mean the default EVM chains, as safeParseChains reads them for the app;
 * the address check keeps that default from sending a Bitcoin or Solana address to Aave.
 * Shared by the weekly Aave sync and the daily liquidation check.
 */
export function hasAaveChain(chainsRaw: unknown, address: string): boolean {
	if (!EVM_ADDRESS.test(address)) return false;
	let chains = chainsRaw;
	if (typeof chains === 'string') {
		try { chains = JSON.parse(chains); } catch { chains = []; }
	}
	const list: readonly unknown[] = Array.isArray(chains) && chains.length ? chains : DEFAULT_ERC20_CHAINS;
	return list.some((c) => AAVE_CHAINS.includes(c));
}
