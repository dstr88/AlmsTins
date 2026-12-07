import { describe, expect, it } from 'vitest';
import { isValidTronAddress, normalizeTronAddress, tronAddressFromHex, tronAddressToHex } from '@/lib/tron/address';
import { ALICE, BOB, HEX_ALICE, HEX_BOB } from './fixtures';

/**
 * A Tron address in its two spellings: base58check (T…, what people paste) and hex (41…, what a
 * transaction's own fields carry). Tether's USDT contract is used as the one known pair: the hex of
 * TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t is 41a614f803b6fd780986a42c78ec9c7f77e6ded13c (TronGrid's
 * account answer for it gives that hex).
 */

const USDT_B58 = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const USDT_HEX = '41a614f803b6fd780986a42c78ec9c7f77e6ded13c';

describe('Tron address spellings', () => {
	it('turns the known hex into the known base58 address and back', () => {
		expect(tronAddressFromHex(USDT_HEX)).toBe(USDT_B58);
		expect(tronAddressFromHex(USDT_HEX.toUpperCase())).toBe(USDT_B58);
		expect(tronAddressToHex(USDT_B58)).toBe(USDT_HEX);
	});

	it('round-trips invented addresses', () => {
		for (const [hex, b58] of [[HEX_ALICE, ALICE], [HEX_BOB, BOB]] as const) {
			expect(b58).toMatch(/^T[1-9A-HJ-NP-Za-km-z]{33}$/);
			expect(tronAddressToHex(b58)).toBe(hex);
			expect(isValidTronAddress(b58)).toBe(true);
		}
	});

	it('refuses a hex value that is not a Tron address', () => {
		expect(tronAddressFromHex('42' + '11'.repeat(20))).toBeNull();
		expect(tronAddressFromHex('41' + '11'.repeat(19))).toBeNull();
		expect(tronAddressFromHex('0x' + '11'.repeat(20))).toBeNull();
		expect(tronAddressFromHex(null)).toBeNull();
	});

	it('refuses an address with a typo (its checksum fails)', () => {
		const last = USDT_B58.at(-1) === 't' ? 's' : 't';
		const typo = USDT_B58.slice(0, -1) + last;
		expect(isValidTronAddress(typo)).toBe(false);
		expect(normalizeTronAddress(typo)).toBeNull();
		expect(tronAddressToHex(typo)).toBeNull();
	});

	it('keeps the case of a valid address and trims it', () => {
		expect(normalizeTronAddress(`  ${USDT_B58} `)).toBe(USDT_B58);
		expect(normalizeTronAddress(USDT_B58.toLowerCase())).toBeNull();
	});

	it('refuses a Solana key, a Bitcoin address and other input', () => {
		expect(isValidTronAddress('9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin')).toBe(false);
		expect(isValidTronAddress('1BoatSLRHtKNngkdXEeobR76b53LETtpyT')).toBe(false);
		expect(isValidTronAddress('')).toBe(false);
		expect(isValidTronAddress(42)).toBe(false);
	});
});
