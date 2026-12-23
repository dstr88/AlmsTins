/**
 * The checks an address carries inside itself against a typing mistake, beyond its shape
 * (addressFormats.ts): base58check for Bitcoin's and Litecoin's older addresses and for Tron, and
 * EIP-55's letter case for 0x addresses. Segwit has its own reader (segwitAddress.ts). A Solana
 * address carries none.
 *
 * Pure and browser-safe: no Node imports, so a form can say it while the owner is still typing.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { TRON_ADDRESS } from './addressFormats';

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/** Decode a base58 string to bytes (leading '1's are leading zero bytes). Null if not base58. */
export function base58Decode(s: string): Uint8Array | null {
	let n = 0n;
	for (const ch of s) {
		const i = BASE58_ALPHABET.indexOf(ch);
		if (i < 0) return null;
		n = n * 58n + BigInt(i);
	}
	const body: number[] = [];
	while (n > 0n) {
		body.unshift(Number(n & 0xffn));
		n >>= 8n;
	}
	let zeros = 0;
	while (zeros < s.length && s[zeros] === '1') zeros++;
	return Uint8Array.from([...new Array<number>(zeros).fill(0), ...body]);
}

/**
 * Version byte of a valid base58check address (1 version byte + 20-byte hash + 4-byte
 * double-SHA-256 checksum), or null when the length or checksum is wrong.
 */
export function base58CheckVersion(bytes: Uint8Array): number | null {
	if (bytes.length !== 25) return null;
	const sum = sha256(sha256(bytes.subarray(0, 21)));
	for (let i = 0; i < 4; i++) if (sum[i] !== bytes[21 + i]) return null;
	return bytes[0];
}

/** Tron's version byte: what a T address starts with once decoded. */
const TRON_VERSION = 0x41;

/** Whether the text, as it stands, is a Tron address with its checksum right. Letter case is part of it. */
export function isCheckedTronAddress(raw: string): boolean {
	if (!TRON_ADDRESS.test(raw)) return false;
	const bytes = base58Decode(raw);
	return bytes !== null && base58CheckVersion(bytes) === TRON_VERSION;
}

/**
 * Whether the text is, or was meant to be, a Tron address: T and about 34 letters and digits, in any
 * letter case. Nothing else has that shape: a Solana key is never shorter than 43 characters unless
 * it starts with 1 (see TRON_ADDRESS).
 */
export const looksLikeTron = (raw: unknown): boolean => typeof raw === 'string' && /^[Tt][0-9A-Za-z]{29,37}$/.test(raw.trim());

/**
 * What an EVM address's letter case says about typing mistakes (EIP-55): 'ok' when it matches,
 * 'typo' when it doesn't, 'none' when the address is all in one case and so says nothing.
 * The caller has already checked the shape.
 */
export function evmCaseCheck(address: string): 'ok' | 'typo' | 'none' {
	const hex = address.slice(2);
	const lower = hex.toLowerCase();
	if (hex === lower || hex === hex.toUpperCase()) return 'none';
	const hash = bytesToHex(keccak_256(utf8ToBytes(lower)));
	for (let i = 0; i < 40; i++) {
		const want = parseInt(hash[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
		if (hex[i] !== want) return 'typo';
	}
	return 'ok';
}
