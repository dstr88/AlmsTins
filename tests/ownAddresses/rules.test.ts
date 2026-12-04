import { describe, expect, it } from 'vitest';
import { addressKey, isCoinJoin, looksLikeChange, spentTogether, txTime, type EsploraTx } from '@/lib/ownAddresses/rules';

/**
 * The two rules of "Find my other addresses" (src/lib/ownAddresses/rules.ts) on invented
 * transactions: a plain two-input spend, change to a fresh address, change to a reused address,
 * a CoinJoin, a round payment beside the change, an exchange's input, and a transaction the user
 * did not sign. Every address, hash and amount here is invented.
 */

const MINE = 'bc1qmineaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const MINE_2 = 'bc1qminebbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const OTHER_IN = 'bc1qotherinputccccccccccccccccccccccccccccccc';
const SHOP = 'bc1qshopddddddddddddddddddddddddddddddddddddd';
const FRESH = 'bc1qfresheeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const EXCHANGE = 'bc1qexchangefffffffffffffffffffffffffffffffff';
const LEGACY = '1LegacyInventedAddressXXXXXXXXXXXXX';

const own = new Set([MINE, MINE_2]);
const exchange = new Set([EXCHANGE]);

function tx(vin: Array<[string, number, string?]>, vout: Array<[string, number, string?]>, txid = 'aa11'): EsploraTx {
	return {
		txid,
		status: { confirmed: true, block_time: 1_700_000_000 },
		vin: vin.map(([a, v, t]) => ({ prevout: { scriptpubkey_address: a, value: v, scriptpubkey_type: t ?? 'v0_p2wpkh' } })),
		vout: vout.map(([a, v, t]) => ({ scriptpubkey_address: a, value: v, scriptpubkey_type: t ?? 'v0_p2wpkh' })),
	};
}

const fresh = (counts: Record<string, number>) => (a: string) => counts[a];

describe('addressKey', () => {
	it('lowercases bech32 and keeps base58 as written', () => {
		expect(addressKey('BC1QMINEAAAA')).toBe('bc1qmineaaaa');
		expect(addressKey('LTC1QABC')).toBe('ltc1qabc');
		expect(addressKey(LEGACY)).toBe(LEGACY);
	});
});

describe('spent together', () => {
	it('finds the other inputs of a transaction the user signed', () => {
		const r = spentTogether(tx([[MINE, 50_000], [OTHER_IN, 70_000]], [[SHOP, 110_000]]), own, exchange);
		expect(r).toEqual({ kind: 'found', through: MINE, addresses: [OTHER_IN] });
	});

	it('is nothing for a transaction the user did not sign', () => {
		expect(spentTogether(tx([[OTHER_IN, 70_000]], [[MINE, 60_000]]), own, exchange)).toEqual({ kind: 'not_signed' });
	});

	it('lists each other input once and never an address already owned', () => {
		const r = spentTogether(tx([[MINE, 1], [MINE_2, 1], [OTHER_IN, 1], [OTHER_IN, 1]], [[SHOP, 3]]), own, exchange);
		expect(r).toEqual({ kind: 'found', through: MINE, addresses: [OTHER_IN] });
	});

	it('skips a CoinJoin', () => {
		const cj = tx(
			[[MINE, 1_000_000], [OTHER_IN, 1_000_000], [SHOP, 1_000_000]],
			[[FRESH, 500_000], [EXCHANGE, 500_000], [LEGACY, 500_000], [OTHER_IN, 100]],
		);
		expect(isCoinJoin(cj)).toBe(true);
		expect(spentTogether(cj, own, exchange)).toEqual({ kind: 'coinjoin' });
	});

	it('two equal outputs are not a CoinJoin', () => {
		expect(isCoinJoin(tx([[MINE, 1], [OTHER_IN, 1], [SHOP, 1]], [[FRESH, 500], [LEGACY, 500]]))).toBe(false);
	});

	it("stops at an exchange's input: the transaction was the exchange's", () => {
		const r = spentTogether(tx([[MINE, 1], [EXCHANGE, 1], [OTHER_IN, 1]], [[SHOP, 3]]), own, exchange);
		expect(r).toEqual({ kind: 'exchange_input', address: EXCHANGE });
	});
});

describe('looks like change', () => {
	it('a payment with change to a fresh address of the same type', () => {
		const r = looksLikeChange(tx([[MINE, 100_000]], [[SHOP, 42_310], [FRESH, 57_000]]), own, fresh({ [FRESH]: 1, [SHOP]: 9 }));
		expect(r).toEqual({ kind: 'found', through: MINE, address: FRESH });
	});

	it('change back to the user\'s own address is not a new address', () => {
		const r = looksLikeChange(tx([[MINE, 100_000]], [[SHOP, 42_310], [MINE, 57_000]]), own, fresh({ [SHOP]: 9 }));
		expect(r).toEqual({ kind: 'none' });
	});

	it('an output to an address seen before is not change', () => {
		const r = looksLikeChange(tx([[MINE, 100_000]], [[SHOP, 42_310], [FRESH, 57_000]]), own, fresh({ [FRESH]: 3, [SHOP]: 9 }));
		expect(r).toEqual({ kind: 'none' });
	});

	it('an address whose history could not be read is not change', () => {
		const r = looksLikeChange(tx([[MINE, 100_000]], [[SHOP, 42_310], [FRESH, 57_000]]), own, () => undefined);
		expect(r).toEqual({ kind: 'none' });
	});

	it('a fresh output of another address type is not change', () => {
		const r = looksLikeChange(tx([[MINE, 100_000]], [[SHOP, 42_310], [LEGACY, 57_000, 'p2pkh']]), own, fresh({ [LEGACY]: 1, [SHOP]: 9 }));
		expect(r).toEqual({ kind: 'none' });
	});

	it('the round output is the payment, the other is the change', () => {
		const r = looksLikeChange(tx([[MINE, 500_000]], [[FRESH, 300_000], [SHOP, 199_000]]), own, fresh({ [FRESH]: 1, [SHOP]: 1 }));
		expect(r).toEqual({ kind: 'found', through: MINE, address: SHOP });
	});

	it('two fresh outputs of the right type, neither round, is ambiguous', () => {
		const r = looksLikeChange(tx([[MINE, 500_000]], [[FRESH, 300_010], [SHOP, 199_000]]), own, fresh({ [FRESH]: 1, [SHOP]: 1 }));
		expect(r).toEqual({ kind: 'none' });
	});

	it('a transaction the user did not sign, or a CoinJoin, is never read for change', () => {
		expect(looksLikeChange(tx([[OTHER_IN, 1]], [[FRESH, 1]]), own, fresh({ [FRESH]: 1 }))).toEqual({ kind: 'not_signed' });
		const cj = tx([[MINE, 1], [OTHER_IN, 1], [SHOP, 1]], [[FRESH, 500], [LEGACY, 500], [EXCHANGE, 500]]);
		expect(looksLikeChange(cj, own, fresh({ [FRESH]: 1 }))).toEqual({ kind: 'coinjoin' });
	});
});

describe('txTime', () => {
	it('is the block time as ISO, or null', () => {
		expect(txTime(tx([[MINE, 1]], [[SHOP, 1]]))).toBe('2023-11-14T22:13:20.000Z');
		expect(txTime({ txid: 'x' })).toBeNull();
	});
});
