import { describe, expect, it } from 'vitest';
import { CHAINS, chainsForSymbol, nativeSymbol, normalizeChain, NETWORTH_CHAINS, ON_CHAIN_IMPORT_SOURCES } from '@/lib/chains';
import { explorerAddressUrl, explorerName, explorerTxUrl } from '@/lib/explorerLinks';
import { chainWalletKey, guessChainFromAddress, isChainSource } from '@/lib/walletKey';
import { ALICE, TXID } from './fixtures';

/** Tron as one chain record, and what each shared reader makes of it. Invented addresses. */

describe('Tron in the chain registry', () => {
	it('is a chain with TRX in 6 decimals; trx is its other name', () => {
		expect(CHAINS.tron).toMatchObject({ name: 'Tron', family: 'tron', native: { symbol: 'TRX', decimals: 6 } });
		expect(normalizeChain('TRX')).toBe('tron');
		expect(nativeSymbol('trx')).toBe('TRX');
		expect(chainsForSymbol('trx')).toEqual(['tron']);
	});

	it('counts toward net worth, and its imported history is a chain source never valued twice', () => {
		expect(NETWORTH_CHAINS).toContain('tron');
		expect(ON_CHAIN_IMPORT_SOURCES.has('tron')).toBe(true);
		expect(isChainSource('tron')).toBe(true);
	});
});

describe('Tron explorer links', () => {
	it('links an address as stored and a transaction in lowercase hex, on Tronscan', () => {
		expect(explorerName('tron')).toBe('Tronscan');
		expect(explorerAddressUrl('tron', ALICE)).toBe(`https://tronscan.org/#/address/${ALICE}`);
		expect(explorerTxUrl('tron', TXID(5).toUpperCase())).toBe(`https://tronscan.org/#/transaction/${TXID(5)}`);
	});

	it('gives no link for a value that is not a Tron address or id', () => {
		expect(explorerAddressUrl('tron', '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin')).toBeNull();
		expect(explorerTxUrl('tron', 'not-a-hash')).toBeNull();
	});
});

describe('Tron wallet keys', () => {
	it('guesses Tron, not Solana, for a Tron address, and keeps its case', () => {
		expect(guessChainFromAddress(ALICE)).toBe('tron');
		expect(guessChainFromAddress('9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin')).toBe('solana');
		expect(chainWalletKey('tron', ALICE)).toBe(`tron:${ALICE}`);
	});
});
