/**
 * Tron addresses in their two spellings. People and TronGrid's v1 lists write the base58check form
 * (T and 33 more characters); a transaction's own contract fields carry the hex form (41 and 40
 * hex digits). Both are the version byte 0x41 and a 20-byte account id; base58check adds a 4-byte
 * double-SHA-256 checksum.
 *
 * Server only (node:crypto). The shape check alone, for pages, is TRON_ADDRESS in
 * src/lib/addressFormats.ts.
 */

import { createHash } from 'node:crypto';
import { TRON_ADDRESS } from '@/lib/addressFormats';

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const TRON_VERSION = 0x41;

const sha256 = (b: Uint8Array): Uint8Array => createHash('sha256').update(b).digest();

function checksum(payload: Uint8Array): Uint8Array {
	return sha256(sha256(payload)).subarray(0, 4);
}

function base58Encode(bytes: Uint8Array): string {
	let n = 0n;
	for (const b of bytes) n = (n << 8n) | BigInt(b);
	let out = '';
	while (n > 0n) {
		out = ALPHABET[Number(n % 58n)] + out;
		n /= 58n;
	}
	for (const b of bytes) {
		if (b !== 0) break;
		out = '1' + out;
	}
	return out;
}

function base58Decode(s: string): Uint8Array | null {
	let n = 0n;
	for (const ch of s) {
		const i = ALPHABET.indexOf(ch);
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

/** The 21 bytes (0x41 and the account id) of a valid Tron address, or null when its shape or checksum is wrong. */
function tronBytes(address: string): Uint8Array | null {
	if (!TRON_ADDRESS.test(address)) return null;
	const bytes = base58Decode(address);
	if (!bytes || bytes.length !== 25 || bytes[0] !== TRON_VERSION) return null;
	const payload = bytes.subarray(0, 21);
	const sum = checksum(payload);
	for (let i = 0; i < 4; i++) if (sum[i] !== bytes[21 + i]) return null;
	return payload;
}

/** True for a Tron address whose base58check checksum is right (a typo almost always fails it). */
export function isValidTronAddress(value: unknown): boolean {
	return typeof value === 'string' && tronBytes(value.trim()) !== null;
}

/** The address trimmed, when it is a valid Tron address; null otherwise. Base58 keeps its case. */
export function normalizeTronAddress(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const a = value.trim();
	return tronBytes(a) ? a : null;
}

/** The base58check form of a hex Tron address (41 and 40 hex digits, any case); null for any other value. */
export function tronAddressFromHex(hex: unknown): string | null {
	const h = String(hex ?? '').trim().toLowerCase().replace(/^0x/, '');
	if (!/^41[0-9a-f]{40}$/.test(h)) return null;
	const payload = Uint8Array.from(h.match(/../g)!.map((p) => parseInt(p, 16)));
	const sum = checksum(payload);
	const full = new Uint8Array(25);
	full.set(payload, 0);
	full.set(sum, 21);
	return base58Encode(full);
}

/** The hex form (41 and 40 lowercase hex digits) of a valid Tron address; null otherwise. */
export function tronAddressToHex(address: unknown): string | null {
	const bytes = typeof address === 'string' ? tronBytes(address.trim()) : null;
	return bytes ? Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') : null;
}

/**
 * A valid Tron address as a contract call's `address` argument (Solidity ABI): its 20-byte account id,
 * without the 41 version byte, padded on the left to 32 bytes (64 hex digits). Null when the shape or
 * the checksum is wrong, so a mistyped address is never asked about.
 */
export function tronAddressParameter(address: unknown): string | null {
	const hex = tronAddressToHex(address);
	return hex ? hex.slice(2).padStart(64, '0') : null;
}
