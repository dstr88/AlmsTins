/**
 * lotIdentificationTree.ts: the pure half of the Bitcoin timestamp for lot identifications. No database.
 *
 * One batch of entries is one Merkle tree (recordProof/merkle.ts). An entry's leaf is its canonical
 * record; its inclusion path and the batch root come from here. Reading the Bitcoin attestation out
 * of a completed OpenTimestamps proof and checking the block's time against it live in otsBitcoin.ts
 * (re-exported below), shared with the receivables anchor.
 */

import canonicalize from 'canonicalize';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { buildInclusionProof, buildMerkleRoot, hashLeaf, toHex, verifyInclusionProof, type InclusionProof } from '../recordProof/merkle';
import type { LotIdentification } from './lotIdentification';

export type StampStatus = 'unstamped' | 'pending' | 'confirmed';

/** The part of a stored stamp the proof needs. */
export interface StampInfo {
	status: StampStatus;
	otsBase64: string | null;
	blockHeight: number | null;
	blockTime: string | null;
}

// ── The tree (pure) ──────────────────────────────────────────────────────────

/** The bytes one entry contributes to its batch's tree. Everything that makes the record, nothing that can change. */
export function entryLeafBytes(e: LotIdentification): Uint8Array {
	const json = canonicalize({
		v: 1,
		kind: 'lot_identification',
		id: e.id,
		wallet_key: e.walletKey,
		method: e.method,
		effective_at: e.effectiveAt,
		created_at: e.createdAt,
		note: e.note,
		batch_id: e.batchId,
	});
	if (json === undefined) throw new Error('lot identification: canonicalize returned undefined');
	return utf8ToBytes(json);
}

export const orderBatch = (entries: readonly LotIdentification[]): LotIdentification[] =>
	[...entries].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

export function batchRoot(entries: readonly LotIdentification[]): { rootHex: string; ordered: LotIdentification[]; leafHashes: Uint8Array[] } {
	const ordered = orderBatch(entries);
	const leafHashes = ordered.map((e) => hashLeaf(entryLeafBytes(e)));
	return { rootHex: toHex(buildMerkleRoot(leafHashes)), ordered, leafHashes };
}

export interface EntryProof {
	entry: LotIdentification;
	leafHash: string;
	inclusion: InclusionProof;
	rootHex: string;
	/** The .ots file for the root, as base64; null until a calendar has accepted it. */
	otsBase64: string | null;
	status: StampStatus;
	blockHeight: number | null;
	blockTime: string | null;
}

/** The proof for one entry of a batch: its inclusion path to the stamped root, and the stamp. Null when the entry is not in the batch. */
export function entryProofOf(entries: readonly LotIdentification[], id: string, stamp: StampInfo | null): EntryProof | null {
	const { rootHex, ordered, leafHashes } = batchRoot(entries);
	const index = ordered.findIndex((e) => e.id === id);
	if (index < 0) return null;
	const inclusion = buildInclusionProof(leafHashes, index);
	if (!verifyInclusionProof(leafHashes[index], inclusion, rootHex)) return null;
	return {
		entry: ordered[index],
		leafHash: toHex(leafHashes[index]),
		inclusion,
		rootHex,
		otsBase64: stamp?.otsBase64 ?? null,
		status: stamp?.status ?? 'unstamped',
		blockHeight: stamp?.blockHeight ?? null,
		blockTime: stamp?.blockTime ?? null,
	};
}

// Reading the Bitcoin attestation and the block's time moved to otsBitcoin.ts, shared with the receivables anchor.
export { bitcoinAttestations, lookupBlockTime, type BitcoinAttestation } from '../otsBitcoin';
