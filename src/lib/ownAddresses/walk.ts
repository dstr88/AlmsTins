/**
 * The walk behind "Find my other addresses": from one wallet the account added, through the
 * transactions that wallet signed, applying the two rules (rules.ts) and reading each found
 * address the same way, up to the caps (flags.ts). Pure apart from the explorer reads, which are
 * passed in, so tests run it on fixtures (tests/ownAddresses/walk.test.ts).
 *
 * The boundary (types.ts): the walk refuses to start from an address that is not in the
 * account's own set. It never reads a transaction the user did not sign for a find, and it stops
 * at any address labeled as an exchange, since an exchange's batched transaction would otherwise
 * read as one huge "own wallet".
 *
 * Confidence: an address found by the sure rule from a sure address is sure; anything found
 * through a probable address, or by the change rule, is probable. The whole chain has to hold.
 */

import type { UtxoChain } from '@/lib/sync/utxoChain';
import { addressKey, looksLikeChange, spentTogether, txTime, type EsploraTx } from './rules';
import { WALK_CAPS } from './flags';
import type { OwnAddressConfidence, OwnAddressSuggestion, WalkStop } from './types';

export interface AddressInfo {
	fundedCount: number;
	balanceSats: number;
}

/** The explorer reads the walk needs. `txs` pages inside; `info` is one GET /address/{addr}. */
export interface WalkDeps {
	txs: (address: string, chain: UtxoChain) => Promise<EsploraTx[]>;
	info: (address: string, chain: UtxoChain) => Promise<AddressInfo | null>;
}

export interface WalkCaps {
	hops: number;
	addresses: number;
	calls: number;
}

export interface WalkOptions {
	start: string;
	chain: UtxoChain;
	/** Every address the account already holds as its own (wallets and own-wallet labels), in addressKey form. */
	own: ReadonlySet<string>;
	/** Addresses labeled as an exchange, in addressKey form. */
	exchange: ReadonlySet<string>;
	/** Suggestions the user dismissed: never suggested again, and not walked through. */
	dismissed?: ReadonlySet<string>;
	deps: WalkDeps;
	caps?: Partial<WalkCaps>;
	/** Called after each address is read, with the suggestions so far. */
	onProgress?: (suggestions: OwnAddressSuggestion[]) => void;
}

export interface WalkResult {
	suggestions: OwnAddressSuggestion[];
	addressesRead: number;
	callsUsed: number;
	stoppedAt: WalkStop;
	explorerErrors: number;
}

/** Transactions per explorer page: a read of n transactions costs ceil(n / 25) calls, at least 1. */
const PAGE = 25;

export async function walkOwnAddresses(opts: WalkOptions): Promise<WalkResult> {
	const caps: WalkCaps = { ...WALK_CAPS, ...opts.caps };
	const start = addressKey(opts.start);
	if (!opts.own.has(start)) {
		throw new Error('walkOwnAddresses: the starting address must be one the account holds as its own');
	}
	const dismissed = opts.dismissed ?? new Set<string>();
	const own = new Set(opts.own);
	const found = new Map<string, OwnAddressSuggestion>();
	const confidenceOf = new Map<string, OwnAddressConfidence>([[start, 'sure']]);
	const infoCache = new Map<string, AddressInfo | null>();
	const queue: Array<{ address: string; hop: number }> = [{ address: start, hop: 0 }];
	const queued = new Set([start]);
	let calls = 0;
	let read = 0;
	let errors = 0;
	let stoppedAt: WalkStop = null;

	const info = async (address: string): Promise<AddressInfo | null> => {
		if (infoCache.has(address)) return infoCache.get(address) ?? null;
		if (calls >= caps.calls) return null;
		calls += 1;
		let r: AddressInfo | null = null;
		try {
			r = await opts.deps.info(address, opts.chain);
		} catch {
			errors += 1;
		}
		infoCache.set(address, r);
		return r;
	};

	const record = async (address: string, rule: OwnAddressSuggestion['rule'], through: string, tx: EsploraTx, hop: number) => {
		if (own.has(address) || found.has(address) || dismissed.has(address) || opts.exchange.has(address)) return;
		const parent = confidenceOf.get(through) ?? 'probable';
		const confidence: OwnAddressConfidence = rule === 'spent_together' && parent === 'sure' ? 'sure' : 'probable';
		const i = await info(address);
		found.set(address, {
			address,
			chain: opts.chain,
			rule,
			confidence,
			evidence: { txid: tx.txid, at: txTime(tx), through },
			hop,
			balanceSats: i?.balanceSats ?? null,
			fundedCount: i?.fundedCount ?? null,
		});
		confidenceOf.set(address, confidence);
		// A found address is read in turn, as if it were the user's, so the chain is followed forward.
		own.add(address);
		if (!queued.has(address)) {
			queued.add(address);
			queue.push({ address, hop });
		}
	};

	while (queue.length > 0) {
		const next = queue.shift()!;
		if (next.hop >= caps.hops) { stoppedAt = stoppedAt ?? 'hops'; continue; }
		if (read >= caps.addresses) { stoppedAt = 'addresses'; break; }
		if (calls >= caps.calls) { stoppedAt = 'calls'; break; }

		let txs: EsploraTx[] = [];
		try {
			txs = await opts.deps.txs(next.address, opts.chain);
		} catch {
			errors += 1;
			continue;
		}
		read += 1;
		calls += Math.max(1, Math.ceil(txs.length / PAGE));

		for (const tx of txs) {
			if (!tx?.txid) continue;
			const together = spentTogether(tx, own, opts.exchange);
			if (together.kind === 'exchange_input') continue; // the exchange's transaction, not the user's
			if (together.kind === 'found') {
				for (const a of together.addresses) await record(a, 'spent_together', together.through, tx, next.hop + 1);
			}
			if (together.kind === 'not_signed' || together.kind === 'coinjoin') continue;

			// Change needs each candidate output's history: one explorer call per output not yet known.
			const outputs = (tx.vout ?? [])
				.map((o) => (o.scriptpubkey_address ? addressKey(o.scriptpubkey_address) : null))
				.filter((a): a is string => Boolean(a) && !own.has(a!));
			for (const a of outputs) if (!infoCache.has(a)) await info(a);
			const change = looksLikeChange(tx, own, (a) => infoCache.get(a)?.fundedCount);
			if (change.kind === 'found') await record(change.address, 'looks_like_change', change.through, tx, next.hop + 1);
		}
		opts.onProgress?.([...found.values()]);
	}

	return { suggestions: [...found.values()], addressesRead: read, callsUsed: calls, stoppedAt, explorerErrors: errors };
}
