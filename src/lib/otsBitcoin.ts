/**
 * otsBitcoin.ts: the Bitcoin end of an OpenTimestamps proof. Reads the Bitcoin attestations out of a
 * completed .ots file and looks up the block's time, accepting it only when the block's Merkle root is
 * the one the proof commits to. Shared by the lot-identification stamp and the receivables anchor.
 */

import { OTS_HEADER_MAGIC, SHA256_DIGEST_LENGTH } from './otsStamp';
import { parseTimestamp, type TreeNode } from './otsTree';


/** The attestation tag of a Bitcoin block header (python-opentimestamps core/notary.py). */
const BITCOIN_TAG = Buffer.from('0588960d73d71901', 'hex');

function readVaruint(buf: Buffer): number | null {
	let value = 0;
	let shift = 0;
	for (let i = 0; i < buf.length; i++) {
		value += (buf[i] & 0x7f) * 2 ** shift;
		if (!Number.isSafeInteger(value)) return null;
		if ((buf[i] & 0x80) === 0) return value;
		shift += 7;
		if (shift > 56) return null;
	}
	return null;
}

export interface BitcoinAttestation {
	height: number;
	/** The message the attestation commits to: the block's Merkle root, in internal (little-endian) byte order. */
	msg: Buffer;
}

/** Every Bitcoin attestation in an .ots file, smallest height first. Empty while the proof is only pending. */
export function bitcoinAttestations(ots: Buffer): BitcoinAttestation[] {
	const headLen = OTS_HEADER_MAGIC.length + 2 + SHA256_DIGEST_LENGTH;
	if (ots.length <= headLen) return [];
	const digest = Buffer.from(ots.subarray(OTS_HEADER_MAGIC.length + 2, headLen));
	const root = parseTimestamp(ots.subarray(headLen), digest);
	const out: BitcoinAttestation[] = [];
	const walk = (node: TreeNode, depth: number): void => {
		if (depth > 300) return;
		for (const a of node.attestations) {
			if (a.kind === 'other' && a.tag.equals(BITCOIN_TAG)) {
				const height = readVaruint(a.payload);
				if (height !== null) out.push({ height, msg: node.msg });
			}
		}
		for (const op of node.ops) walk(op.child, depth + 1);
	};
	walk(root, 0);
	return out.sort((a, b) => a.height - b.height);
}

// ── Block time ───────────────────────────────────────────────────────────────

const EXPLORER = 'https://blockstream.info/api';
const EXPLORER_TIMEOUT_MS = 15_000;

/**
 * The time of the block at `height`, only if the block's Merkle root is the one the proof commits to.
 * Null when the explorer cannot be reached or disagrees; the stamp then stays confirmed without a time
 * and is looked up again later.
 */
export async function lookupBlockTime(att: BitcoinAttestation, fetchImpl: typeof fetch = fetch): Promise<string | null> {
	try {
		const hashRes = await fetchImpl(`${EXPLORER}/block-height/${att.height}`, { signal: AbortSignal.timeout(EXPLORER_TIMEOUT_MS) });
		if (!hashRes.ok) return null;
		const hash = (await hashRes.text()).trim();
		if (!/^[0-9a-f]{64}$/.test(hash)) return null;
		const blockRes = await fetchImpl(`${EXPLORER}/block/${hash}`, { signal: AbortSignal.timeout(EXPLORER_TIMEOUT_MS) });
		if (!blockRes.ok) return null;
		const block = (await blockRes.json()) as { merkle_root?: unknown; timestamp?: unknown };
		const expected = Buffer.from(att.msg).reverse().toString('hex');
		if (typeof block.merkle_root !== 'string' || block.merkle_root.toLowerCase() !== expected) return null;
		if (typeof block.timestamp !== 'number' || !Number.isFinite(block.timestamp)) return null;
		return new Date(block.timestamp * 1000).toISOString();
	} catch {
		return null;
	}
}

