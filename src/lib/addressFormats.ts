/**
 * The shapes of blockchain addresses and transaction hashes, written once. Every other file
 * imports from here instead of writing `0x` + 40 hex digits again (tests/ci/chainFactsGuard.test.ts
 * fails on a new copy). Copies drifted before: some accepted an uppercase `0X`, some only
 * lowercase hex, and two bech32 checks accepted different prefixes.
 *
 * Shape only: no checksum is verified here (EIP-55, base58check and the bech32 checksum are
 * separate, stricter steps where a caller needs them, e.g. src/lib/walletChecker.ts).
 *
 * No database or server imports: React islands and bundled page scripts use this too.
 */

/** One base58 character (Bitcoin's alphabet: no 0, O, I or l). Case-sensitive. */
export const BASE58_CHAR = '[1-9A-HJ-NP-Za-km-z]';

/** The bech32 data alphabet (BIP-173): no '1', 'b', 'i' or 'o'. */
export const BECH32_DATA_CHARS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

// ── EVM ──────────────────────────────────────────────────────────────────────

/** An EVM address with no anchors, for building larger patterns: lowercase 0x, 40 hex digits in either case. */
export const EVM_ADDRESS_SOURCE = '0x[0-9a-fA-F]{40}';

/** Like EVM_ADDRESS_SOURCE, but an uppercase 0X prefix is accepted too. */
export const EVM_ADDRESS_ANY_PREFIX_SOURCE = '0[xX][0-9a-fA-F]{40}';

/** An EVM address as typed: lowercase 0x and 40 hex digits in either case (checksum case is allowed, not checked). */
export const EVM_ADDRESS = new RegExp(`^${EVM_ADDRESS_SOURCE}$`);

/** An EVM address in its stored form: all lowercase. */
export const EVM_ADDRESS_LOWER = /^0x[0-9a-f]{40}$/;

/** An EVM address with either 0x or 0X, hex digits in either case. */
export const EVM_ADDRESS_ANY_PREFIX = new RegExp(`^${EVM_ADDRESS_ANY_PREFIX_SOURCE}$`);

/** An EVM transaction hash: 0x and 64 hex digits in either case. */
export const EVM_TX_HASH = /^0x[0-9a-fA-F]{64}$/;

/** An EVM transaction hash in its stored form: all lowercase. */
export const EVM_TX_HASH_LOWER = /^0x[0-9a-f]{64}$/;

/** True for a string that, trimmed, is an EVM address (EVM_ADDRESS). */
export function isEvmAddress(value: unknown): boolean {
	return typeof value === 'string' && EVM_ADDRESS.test(value.trim());
}

/** The first EVM address written anywhere in a text (a URI, a QR payload), as written; null when there is none. */
export function findEvmAddress(text: string): string | null {
	return String(text ?? '').match(EVM_ADDRESS_SOURCE)?.[0] ?? null;
}

// ── Sui ──────────────────────────────────────────────────────────────────────

/**
 * A full Sui address: 0x and 64 hex digits in either case. The same shape as an EVM transaction
 * hash; only the chain tells them apart.
 */
export const SUI_ADDRESS = EVM_TX_HASH;

/** A full Sui address in its stored form: all lowercase. */
export const SUI_ADDRESS_LOWER = EVM_TX_HASH_LOWER;

// ── XPR Network (Antelope account names) ───────────────────────────────────

/**
 * An XPR Network account name as the chain writes it: lowercase a-z, the digits 1 to 5 and '.',
 * 1 to 12 characters, never ending in '.'. A 13th character is allowed only from '.12345abcdefghij'
 * (the chain stores it in 4 bits), and not '.' since a trailing dot is not normalized. Checked
 * against the chain's own answer (get_account on proton.eosusa.io, October 2026): 'aaaaaaaaaaaaj'
 * is a valid name, 'aaaaaaaaaaaak', 'abc.' and 'ABC' are refused.
 *
 * Shape only, and a weak one: a name looks like ordinary text ('alice', 'cat') and can even look
 * like a Bitcoin address ('1abc' is a real account), so no caller may take a string for an XPR
 * account from its shape. The wallet is added with an explicit chain choice and its name is checked
 * on the chain (src/lib/xpr/account.ts) before it is stored.
 */
export const XPR_ACCOUNT_NAME = /^(?:[a-z1-5.]{0,11}[a-z1-5]|[a-z1-5.]{12}[1-5a-j])$/;

/** True for a string that, trimmed and lowercased, has the shape of an XPR account name. */
export function isXprAccountName(value: unknown): boolean {
	return typeof value === 'string' && XPR_ACCOUNT_NAME.test(value.trim().toLowerCase());
}

/** An XPR account name in its stored form (trimmed, lowercase), or null when it is not shaped like one. */
export function normalizeXprAccountName(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const name = value.trim().toLowerCase();
	return XPR_ACCOUNT_NAME.test(name) ? name : null;
}

/** An XPR transaction id: 64 hex digits (lowercase as the chain writes it, either case accepted). */
export const XPR_TX_ID = /^[0-9a-fA-F]{64}$/;

// ── Base58 (Solana) ──────────────────────────────────────────────────────────

/**
 * A Solana address (a base58 public key, 32 to 44 characters). Case-sensitive. A Tron address
 * also has this shape, so check TRON_ADDRESS first.
 */
export const SOLANA_ADDRESS = new RegExp(`^${BASE58_CHAR}{32,44}$`);

// ── Tron ─────────────────────────────────────────────────────────────────────

/**
 * A Tron address as people write it: T and 33 more base58 characters, 34 in all. Case-sensitive.
 * Shape only; the base58check checksum (version byte 0x41) is verified in src/lib/tron/address.ts
 * and src/lib/walletChecker.ts.
 *
 * It never collides with a Solana key, although both are base58 of a length SOLANA_ADDRESS
 * accepts: a Solana key is 32 bytes, and 32 bytes with no leading zero byte (which base58 writes
 * as a leading '1') always take 43 or 44 characters. A 34-character string that starts with T is
 * therefore never a Solana key. Every reader that also accepts Solana checks this first; a Tron
 * wallet is read through TronGrid (src/lib/tron), which checks the checksum before an address is
 * stored (src/lib/tron/address.ts).
 */
export const TRON_ADDRESS = new RegExp(`^T${BASE58_CHAR}{33}$`);

/** True for a string that, trimmed, has the shape of a Tron address (TRON_ADDRESS). */
export function isTronAddress(value: unknown): boolean {
	return typeof value === 'string' && TRON_ADDRESS.test(value.trim());
}

// ── Bech32 (segwit) ──────────────────────────────────────────────────────────

/**
 * The human-readable parts a segwit address may start with, before its '1' separator. One list
 * for every check that asks "is this a segwit address": before October 2026 one copy accepted
 * bc, tb and ltc and another bc, tb, bcrt, ltc and tltc.
 */
export const BECH32_HRPS = {
	mainnet: ['bc', 'ltc'],
	test: ['tb', 'bcrt', 'tltc'],
} as const;

/** A segwit pattern for the given human-readable parts, matched on the lowercased value. */
export function bech32Pattern(...hrps: readonly string[]): RegExp {
	return new RegExp(`^(?:${hrps.join('|')})1[${BECH32_DATA_CHARS}]{6,87}$`);
}

/**
 * A segwit (bech32 / bech32m) address on Bitcoin or Litecoin, mainnet or test, matched on the
 * lowercased value. The data charset, not the prefix alone, is what keeps a base58 (Solana)
 * string that happens to start with "bc1" from matching.
 */
export const BECH32_ADDRESS = bech32Pattern(...BECH32_HRPS.mainnet, ...BECH32_HRPS.test);

/**
 * Starts like a segwit address (any of BECH32_HRPS, then '1'), either case. A prefix check only,
 * for deciding how to fold a value's case, not whether it is a valid address.
 */
export const BECH32_PREFIX = new RegExp(`^(?:${[...BECH32_HRPS.mainnet, ...BECH32_HRPS.test].join('|')})1`, 'i');

// ── Litecoin (older, base58) ────────────────────────────────────────────────

/**
 * An older Litecoin address: L… or M… and 26 to 33 more base58 characters. Case-sensitive. It also
 * fits SOLANA_ADDRESS from 32 characters up, so check it first. Shape only, no checksum.
 */
export const LITECOIN_LEGACY_ADDRESS = new RegExp(`^[LM]${BASE58_CHAR}{26,33}$`);

// ── Finding an address in free text ──────────────────────────────────────────

/** A legacy Bitcoin (1…, 3…) or Litecoin (L…, M…) base58 address. Case-sensitive. */
const LEGACY_BASE58_ADDRESS = new RegExp(`^[13LM]${BASE58_CHAR}{25,34}$`);

/** Only hex digits: a transaction hash or an internal id, never a base58 address. */
const HEX_ONLY = /^[0-9a-fA-F]+$/;

/**
 * Whether a single word of free text is a wallet address (EVM, segwit, legacy Bitcoin or
 * Litecoin, Solana), as opposed to a transaction hash, a Sui-length hex string or an exchange's
 * internal id. Shape only; no checksum is verified.
 *
 * Deliberately excluded: 0x and 64 hex digits (an EVM transaction hash has that shape as well as a
 * Sui address, and only the chain tells them apart), any string of hex digits alone (hashes and ids
 * are; a base58 address almost never is), and a base58-looking string in one case only (a reference
 * code; a base58 address mixes cases).
 */
export function isWalletAddressWord(word: string): boolean {
	const w = String(word ?? '').trim();
	if (!w) return false;
	if (EVM_ADDRESS_ANY_PREFIX.test(w)) return true;
	if (/^0[xX]/.test(w)) return false;
	if (BECH32_ADDRESS.test(w.toLowerCase()) && (w === w.toLowerCase() || w === w.toUpperCase())) return true;
	if (HEX_ONLY.test(w)) return false;
	// A base58 address mixes upper and lower case; a reference code in one case only is not one.
	if (!/[a-z]/.test(w) || !/[A-Z]/.test(w)) return false;
	return LEGACY_BASE58_ADDRESS.test(w) || SOLANA_ADDRESS.test(w);
}

/**
 * The first wallet address written in a free-text field (an exchange export's description), as
 * written; null when there is none. A transaction hash or an internal id in the same text is
 * skipped (isWalletAddressWord).
 */
export function findWalletAddressInText(text: string | null | undefined): string | null {
	for (const word of String(text ?? '').match(/[A-Za-z0-9]{25,}/g) ?? []) {
		if (isWalletAddressWord(word)) return word;
	}
	return null;
}

