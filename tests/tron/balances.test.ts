import { describe, expect, it } from 'vitest';
import { parseTronAccount, fetchTronBalances } from '@/lib/tron/balances';
import { TronUnavailableError } from '@/lib/tron/client';
import { unitsToAmount } from '@/lib/tron/assets';
import { ALICE, TOKEN, accountAnswer, fakeFetch } from './fixtures';

/**
 * A Tron balance: TRX is liquid + staked + unstaking (sun, 6 decimals); USDT is read only from
 * Tether's own contract; every other TRC-20 balance is kept as raw units by contract. An address with no account on the chain yet is a real zero. A failed call
 * throws: it is never a zero.
 */

describe('unitsToAmount', () => {
	it('reads whole-number base units in the given decimals, exactly', () => {
		expect(unitsToAmount('1500000', 6)).toBe(1.5);
		expect(unitsToAmount(1, 6)).toBe(0.000001);
		expect(unitsToAmount('0', 6)).toBe(0);
		expect(unitsToAmount('123456789012', 6)).toBe(123456.789012);
	});
	it('refuses anything that is not a whole number', () => {
		expect(unitsToAmount('1.5', 6)).toBeNull();
		expect(unitsToAmount('-1', 6)).toBeNull();
		expect(unitsToAmount('', 6)).toBeNull();
		expect(unitsToAmount(null, 6)).toBeNull();
		expect(unitsToAmount(1.5, 6)).toBeNull();
	});
});

describe('parseTronAccount', () => {
	it('adds liquid, staked and unstaking TRX, and reads USDT in 6 decimals', () => {
		const b = parseTronAccount(accountAnswer({ sun: 12_500_000, frozenSun: 100_000_000, unfreezingSun: 2_000_000, usdtUnits: '250750000' }));
		expect(b).toEqual({ trx: 114.5, liquid: 12.5, staked: 100, unstaking: 2, usdt: 250.75, tokens: [], activated: true });
	});

	it('keeps every other token as raw units, never as USDT, and skips empty and malformed entries', () => {
		const b = parseTronAccount(accountAnswer({ sun: 1_000_000, usdtUnits: null, otherTokens: [{ [TOKEN]: '999999999' }, { TXYZnotacontract: '5' }, { [ALICE]: '0' }] }));
		expect(b.usdt).toBe(0);
		expect(b.trx).toBe(1);
		expect(b.tokens).toEqual([{ contract: TOKEN, units: '999999999' }]);
	});

	it('reads an address with no account yet as a real zero', () => {
		expect(parseTronAccount({ data: [], success: true, meta: {} })).toEqual({ trx: 0, liquid: 0, staked: 0, unstaking: 0, usdt: 0, tokens: [], activated: false });
	});

	it('throws on an answer with no data list', () => {
		expect(() => parseTronAccount({ success: true })).toThrow();
	});
});

describe('fetchTronBalances', () => {
	it('asks TronGrid for the account', async () => {
		const seen: string[] = [];
		const b = await fetchTronBalances(ALICE, { fetchImpl: fakeFetch(() => accountAnswer({ sun: 3_000_000 }), seen), apiKey: null });
		expect(b.trx).toBe(3);
		expect(seen).toEqual([`https://api.trongrid.io/v1/accounts/${ALICE}`]);
	});

	it('throws, and never answers zero, when TronGrid fails', async () => {
		const fetchImpl = fakeFetch(() => ({ status: 503 }));
		await expect(fetchTronBalances(ALICE, { fetchImpl, apiKey: null, retryPauseMs: 0 })).rejects.toBeInstanceOf(TronUnavailableError);
	});
});
