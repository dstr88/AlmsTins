/**
 * The wallet's EIP-7702 delegation on one chain, for the Approvals section: does the wallet run a
 * contract's code there, and what do the wallet checker's sources say about that contract.
 *
 * One read-only eth_getCode per chain (Alchemy where Alchemy serves the chain, the explorer's proxy
 * for Avalanche), read apart from the approvals so a slow or failed approvals read never hides it.
 * The rule for the code is in src/lib/evm/delegation.ts. A read that did not happen is `unread`,
 * never "none". Almstins only reads: clearing a delegation needs a signature in the user's own wallet.
 */

import { alchemyRpc, type AlchemyChain } from '@/lib/alchemy';
import { CHAINS, type ApprovalChain } from '@/lib/chains';
import { getAccountCode } from '@/lib/etherscan';
import { delegateOf } from '@/lib/evm/delegation';
import { knownContract } from '@/lib/knownProtocolContracts';
import { explorerAddressUrl } from './links';
import type { ApprovalSpender, StandingDelegation } from './types';

const ALCHEMY_NETWORK: Partial<Record<ApprovalChain, AlchemyChain>> = {
	ethereum: 'eth-mainnet',
	polygon: 'polygon-mainnet',
	arbitrum: 'arb-mainnet',
};

/** The longest the code read and the contract lookup may take; past it the chain's delegation is `unread`. */
export const DELEGATION_DEADLINE_MS = 30_000;

/** One chain's finished delegation read: `item` is the delegation found, or null when the code holds none. */
export type DelegationOutcome = { status: 'read'; item: StandingDelegation | null } | { status: 'unread' };

/** The wallet's code on a chain, as hex. Throws when it could not be read (never "0x" for a failed read). */
export async function readAccountCode(chain: ApprovalChain, address: string): Promise<string> {
	const network = ALCHEMY_NETWORK[chain];
	if (network) {
		const result = await alchemyRpc(network, { jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [address, 'latest'] });
		if (typeof result !== 'string') throw new Error('eth_getCode missing result');
		return result;
	}
	return getAccountCode({ chainId: CHAINS[chain].evmChainId, address });
}

function bareDelegate(address: string): ApprovalSpender {
	const known = knownContract(address);
	return { address, name: known?.name ?? null, nameSource: known ? 'known' : null, lastActiveAt: null, lastActiveRead: false, checker: null };
}

/** A delegation as the list shows it. Flagged by the checker's sources: "Revoke first". Otherwise still a risk. Pure. */
export function buildDelegation(chain: ApprovalChain, delegate: ApprovalSpender): StandingDelegation {
	const hits = delegate.checker?.hits ?? [];
	return {
		id: `${chain}:delegation`,
		chain,
		chainId: CHAINS[chain].evmChainId,
		delegate,
		group: hits.length > 0 ? 'revoke_first' : 'still_a_risk',
		reasons: hits.length > 0 ? [{ code: 'checker', hits: [...hits] }] : [],
		links: { contract: explorerAddressUrl(chain, delegate.address) },
	};
}

/**
 * Reads one chain. Never throws: an unreadable code is `unread`. A contract lookup that fails still
 * lists the delegation, with what could be read about the contract.
 */
export async function checkChainDelegation(
	chain: ApprovalChain,
	wallet: string,
	deps: {
		readCode: (chain: ApprovalChain, address: string) => Promise<string>;
		spender: (chainId: number, address: string) => Promise<ApprovalSpender>;
	},
): Promise<DelegationOutcome> {
	let delegate: string | null | undefined;
	try {
		delegate = delegateOf(await deps.readCode(chain, wallet));
	} catch (err) {
		console.warn('[approvals] delegation unreadable', { chain, error: err instanceof Error ? err.message.slice(0, 120) : 'unknown' });
		return { status: 'unread' };
	}
	if (delegate === undefined) return { status: 'unread' };
	if (delegate === null) return { status: 'read', item: null };
	const address = delegate;
	const described = await deps.spender(CHAINS[chain].evmChainId, address).catch(() => bareDelegate(address));
	return { status: 'read', item: buildDelegation(chain, described) };
}

/** Flagged delegations first, then in chain order as given. Pure. */
export function sortDelegations(list: StandingDelegation[]): StandingDelegation[] {
	return [...list].sort((a, b) => Number(b.group === 'revoke_first') - Number(a.group === 'revoke_first'));
}
