/**
 * The two rules behind "Find my other addresses", as pure functions over the explorer's transaction
 * JSON (Esplora: Blockstream for Bitcoin, litecoinspace for Litecoin). No database, no fetch, so
 * tests run them on fixture transactions (tests/ownAddresses/rules.test.ts).
 *
 * Both rules apply only to a transaction the user signed: one of the inputs is an address the
 * account already holds as its own. That is the boundary (src/lib/ownAddresses/types.ts): the
 * rules never look at a stranger's transaction, and the walk (walk.ts) never starts from an
 * address the account has not claimed.
 *
 * Rule 1, spent together: every other input of a transaction the user signed is theirs too. The
 * one exception is a CoinJoin, which mixes strangers' inputs on purpose; it is recognised by
 * several outputs of exactly equal value and skipped. An input labeled as an exchange means the
 * transaction was built by the exchange (a batched withdrawal) and the user's address is really
 * the exchange's: the transaction is skipped, and the walk stops there.
 *
 * Rule 2, looks like change: among the outputs that are not the user's, one output is change when
 * it was never seen on chain before this transaction, it is the same address type as the inputs,
 * it is not a round amount while another output is, and it is the only output meeting those
 * tests. Wallets differ in where they put change, so this is shown as probable, never sure.
 */

export interface EsploraVin {
	prevout?: { scriptpubkey_address?: string; scriptpubkey_type?: string; value?: number } | null;
}

export interface EsploraVout {
	scriptpubkey_address?: string;
	scriptpubkey_type?: string;
	value?: number;
}

export interface EsploraTx {
	txid: string;
	status?: { confirmed?: boolean; block_time?: number };
	vin?: EsploraVin[];
	vout?: EsploraVout[];
}

/** How an address is compared: bech32 (bc1…, ltc1…) lowercased, base58 (1…, 3…, L…, M…) exactly as written. */
export function addressKey(address: string): string {
	const a = address.trim();
	return /^(bc1|ltc1)/i.test(a) ? a.toLowerCase() : a;
}

/** At least this many outputs of one exact value, with at least this many inputs, reads as a CoinJoin. */
export const COINJOIN_MIN_EQUAL_OUTPUTS = 3;

/** A value that is a whole multiple of this many satoshis (0.001 BTC) counts as round. */
export const ROUND_SATS = 100_000;

export function isCoinJoin(tx: EsploraTx): boolean {
	const inputs = new Set((tx.vin ?? []).map((i) => i.prevout?.scriptpubkey_address).filter(Boolean));
	if (inputs.size < COINJOIN_MIN_EQUAL_OUTPUTS) return false;
	const counts = new Map<number, number>();
	for (const o of tx.vout ?? []) {
		const v = Number(o.value ?? 0);
		if (!v) continue;
		counts.set(v, (counts.get(v) ?? 0) + 1);
	}
	for (const n of counts.values()) if (n >= COINJOIN_MIN_EQUAL_OUTPUTS) return true;
	return false;
}

/** The input addresses that are the user's. Empty means the user did not sign this transaction. */
export function ownInputs(tx: EsploraTx, own: ReadonlySet<string>): string[] {
	const found: string[] = [];
	for (const i of tx.vin ?? []) {
		const a = i.prevout?.scriptpubkey_address;
		if (a && own.has(addressKey(a))) found.push(addressKey(a));
	}
	return found;
}

export type SpentTogetherResult =
	| { kind: 'not_signed' }
	| { kind: 'coinjoin' }
	/** An input is an exchange's: the transaction was the exchange's, and the walk must stop here. */
	| { kind: 'exchange_input'; address: string }
	| { kind: 'found'; through: string; addresses: string[] };

export function spentTogether(tx: EsploraTx, own: ReadonlySet<string>, exchange: ReadonlySet<string>): SpentTogetherResult {
	const mine = ownInputs(tx, own);
	if (mine.length === 0) return { kind: 'not_signed' };
	if (isCoinJoin(tx)) return { kind: 'coinjoin' };
	const others: string[] = [];
	const seen = new Set<string>();
	for (const i of tx.vin ?? []) {
		const raw = i.prevout?.scriptpubkey_address;
		if (!raw) continue;
		const a = addressKey(raw);
		if (own.has(a) || seen.has(a)) continue;
		if (exchange.has(a)) return { kind: 'exchange_input', address: a };
		seen.add(a);
		others.push(a);
	}
	return { kind: 'found', through: mine[0], addresses: others };
}

/** What the caller knows about an output address's history: how many transactions have funded it. */
export type FundedCountOf = (address: string) => number | null | undefined;

export type LooksLikeChangeResult =
	| { kind: 'not_signed' }
	| { kind: 'coinjoin' }
	| { kind: 'none' }
	| { kind: 'found'; through: string; address: string };

function isRound(value: number): boolean {
	return value > 0 && value % ROUND_SATS === 0;
}

export function looksLikeChange(tx: EsploraTx, own: ReadonlySet<string>, fundedCountOf: FundedCountOf): LooksLikeChangeResult {
	const mine = ownInputs(tx, own);
	if (mine.length === 0) return { kind: 'not_signed' };
	if (isCoinJoin(tx)) return { kind: 'coinjoin' };

	const inputTypes = new Set((tx.vin ?? []).map((i) => i.prevout?.scriptpubkey_type).filter(Boolean) as string[]);
	const outputs = (tx.vout ?? []).filter((o) => o.scriptpubkey_address && !own.has(addressKey(o.scriptpubkey_address)));
	if (outputs.length === 0) return { kind: 'none' };
	const anyRound = outputs.some((o) => isRound(Number(o.value ?? 0)));

	const candidates = outputs.filter((o) => {
		const a = addressKey(String(o.scriptpubkey_address));
		if (fundedCountOf(a) !== 1) return false; // never seen before this transaction, or unknown
		if (o.scriptpubkey_type && inputTypes.size > 0 && !inputTypes.has(o.scriptpubkey_type)) return false;
		if (isRound(Number(o.value ?? 0)) && anyRound && outputs.some((x) => x !== o && !isRound(Number(x.value ?? 0)))) return false;
		return true;
	});
	// Exactly one output meets every test. Two fresh outputs of the wallet's type, or none, is ambiguous.
	if (candidates.length !== 1) return { kind: 'none' };
	return { kind: 'found', through: mine[0], address: addressKey(String(candidates[0].scriptpubkey_address)) };
}

/** The block time as ISO, or null. */
export function txTime(tx: EsploraTx): string | null {
	const t = Number(tx.status?.block_time ?? 0);
	return t > 0 ? new Date(t * 1000).toISOString() : null;
}
