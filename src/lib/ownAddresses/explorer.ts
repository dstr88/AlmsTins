/**
 * The explorer reads the walk needs, against the same Esplora servers sync uses (Blockstream for
 * Bitcoin, litecoinspace for Litecoin; src/lib/sync/syncBtcAddress.ts). Paced: one call at a
 * time with a short pause, since every Almstins user shares one outbound address and Blockstream
 * answers 429 past a few calls a second.
 */

import type { UtxoChain } from '@/lib/sync/utxoChain';
import { fetchAllTxs } from '@/lib/sync/syncBtcAddress';
import type { WalkDeps, AddressInfo } from './walk';
import type { EsploraTx } from './rules';

const ESPLORA: Record<UtxoChain, string> = {
	bitcoin: 'https://blockstream.info/api',
	litecoin: 'https://litecoinspace.org/api',
};

/** The pause before each explorer call. */
export const PACE_MS = 400;
const TIMEOUT_MS = 10_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function readAddressInfo(address: string, chain: UtxoChain): Promise<AddressInfo | null> {
	const res = await fetch(`${ESPLORA[chain]}/address/${address}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (res.status === 404) return { fundedCount: 0, balanceSats: 0 };
	if (!res.ok) throw new Error(`explorer ${res.status}`);
	const data = await res.json();
	const funded = Number(data?.chain_stats?.funded_txo_sum ?? 0);
	const spent = Number(data?.chain_stats?.spent_txo_sum ?? 0);
	return { fundedCount: Number(data?.chain_stats?.funded_txo_count ?? 0), balanceSats: funded - spent };
}

export const liveExplorer: WalkDeps = {
	async txs(address, chain) {
		await sleep(PACE_MS);
		return (await fetchAllTxs(address, chain)) as EsploraTx[];
	},
	async info(address, chain) {
		await sleep(PACE_MS);
		return readAddressInfo(address, chain);
	},
};
