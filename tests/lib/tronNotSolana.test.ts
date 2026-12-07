import { describe, it, expect } from 'vitest';
import { TRON_ADDRESS, isTronAddress, SOLANA_ADDRESS } from '../../src/lib/addressFormats';
import { addressNetwork } from '../../src/lib/addressNetwork';
import { isLookalike, sameAddressKey } from '../../src/lib/addressPoisoning';
import { sanitizeAddress } from '../../src/lib/wallets-service';

/**
 * A Tron address (T and 33 base58 characters) also fits the Solana pattern. Before December 2026
 * Add wallet took one for a Solana wallet, and the address book called it SOL. These pin that a
 * Tron address is recognized as Tron, never stored through the generic (Solana) address check, and
 * that Solana is unchanged. Adding a Tron wallet through its own path: tests/records/tronWalletApi.test.ts.
 */

// The USDT contract on Tron: a real, public Tron address.
const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const SOLANA = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
// A Solana-shaped key that happens to start with T: 44 characters, so not Tron.
const SOLANA_T = `T${'xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin'}`;

describe('TRON_ADDRESS', () => {
	it('matches a Tron address, which the Solana pattern also matches', () => {
		expect(TRON_ADDRESS.test(TRON)).toBe(true);
		expect(SOLANA_ADDRESS.test(TRON)).toBe(true);
	});

	it('needs T and exactly 34 characters of base58', () => {
		expect(TRON_ADDRESS.test(TRON.slice(0, 33))).toBe(false);
		expect(TRON_ADDRESS.test(`${TRON}x`)).toBe(false);
		expect(TRON_ADDRESS.test(`A${TRON.slice(1)}`)).toBe(false);
		expect(TRON_ADDRESS.test(`${TRON.slice(0, 10)}0${TRON.slice(11)}`)).toBe(false); // 0 is not base58
	});

	it('never takes a Solana key, which is 43 or 44 characters when it starts with T', () => {
		expect(TRON_ADDRESS.test(SOLANA)).toBe(false);
		expect(TRON_ADDRESS.test(SOLANA_T)).toBe(false);
	});

	it('isTronAddress trims and refuses non-strings', () => {
		expect(isTronAddress(`  ${TRON} `)).toBe(true);
		expect(isTronAddress(null)).toBe(false);
		expect(isTronAddress(42)).toBe(false);
	});
});

describe('addressNetwork reads Tron as trx, and Solana as before', () => {
	it('a Tron address is trx, not sol', () => {
		expect(addressNetwork(TRON)).toBe('trx');
	});

	it('Solana keys are still sol, including one that starts with T', () => {
		expect(addressNetwork(SOLANA)).toBe('sol');
		expect(addressNetwork(SOLANA_T)).toBe('sol');
	});
});

describe('look-alikes on Tron', () => {
	it('keeps a Tron address exactly as given (base58 is case-sensitive)', () => {
		expect(sameAddressKey(TRON)).toBe(TRON);
	});

	it('a Tron address whose ends match after the T is a look-alike', () => {
		const fake = `${TRON.slice(0, 5)}${'abcdefghijkmnopqrstuvwxyz'}${TRON.slice(-4)}`;
		expect(fake).toHaveLength(34);
		expect(isLookalike(TRON, fake)).toBe(true);
	});

	it('the shared T alone is not a match', () => {
		const other = `T${'9'.repeat(33)}`;
		expect(isLookalike(TRON, other)).toBe(false);
	});

	it('a Tron address is never a look-alike of a Solana key', () => {
		expect(isLookalike(TRON, SOLANA)).toBe(false);
	});
});

describe('sanitizeAddress refuses a Tron address', () => {
	it('returns null for Tron, so the generic path never stores it as a Solana wallet', () => {
		expect(sanitizeAddress(TRON)).toBeNull();
		expect(sanitizeAddress(`  ${TRON}  `)).toBeNull();
	});

	it('still accepts a Solana key', () => {
		expect(sanitizeAddress(SOLANA)).toBe(SOLANA);
		expect(sanitizeAddress(SOLANA_T)).toBe(SOLANA_T);
	});
});
