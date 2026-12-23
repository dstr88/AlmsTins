import { describe, it, expect } from 'vitest';
import type { HistoryRow } from '../../src/lib/historyRows';
import { activityByAccount, activityByAddress, activityByWallet, factOf, type HistoryFact } from '../../src/lib/addressLabels/activity';
import { guessByAmount, matchByTransaction, MAX_GUESSES } from '../../src/lib/addressLabels/exchangeAddresses';
import { addressBookLink, addressFromHash } from '../../src/lib/addressLabels/addressLink';

/**
 * What the account's own history says about an address (src/lib/addressLabels/activity.ts), which
 * addresses are an exchange's (exchangeAddresses.ts), and the link to an entry (addressLink.ts).
 */

const FRIEND = `0x${'a'.repeat(40)}`;
const DEPOSIT = `0x${'d'.repeat(40)}`;
const HASH = `0x${'1'.repeat(64)}`;
const COINBASE = 'cex:coinbase:acc1';

const row = (over: Partial<HistoryRow>): HistoryRow => ({
	origin: 'onchain', id: 'r', ref: { kind: 'wallet', walletId: 'w1', chain: 'ethereum' }, source: 'ethereum', chain: 'ethereum',
	date: '2026-12-01 10:00:00', sortKey: '2026-12-01T10:00:00.000Z', direction: 'out', asset: 'ETH', amount: '1',
	usdValue: '', fee: '', feeAsset: '', txHash: HASH, counterparty: FRIEND, category: '', notes: '', failed: false, ...over,
} as HistoryRow);

const fact = (over: Partial<HistoryFact>): HistoryFact => ({
	walletId: 'w1', accountKey: null, source: 'ethereum', direction: 'out', asset: 'ETH', amount: 1, txHash: '',
	at: '2026-12-01T10:00:00.000Z', counterparty: DEPOSIT, category: '', call: false, ...over,
});
const exchange = (over: Partial<HistoryFact>): HistoryFact =>
	fact({ walletId: null, accountKey: COINBASE, source: 'coinbase', direction: 'in', counterparty: null, category: 'receive', ...over });

describe('activity of an address', () => {
	it('counts transfers each way, the last date, and each wallet that dealt with it', () => {
		const facts = [
			row({}),
			row({ ref: { kind: 'wallet', walletId: 'w2', chain: 'ethereum' }, direction: 'in', sortKey: '2026-12-05T10:00:00.000Z' }),
			row({ counterparty: FRIEND.toUpperCase().replace('0X', '0x') }),
		].map(factOf).filter((f): f is HistoryFact => !!f);
		const a = activityByAddress(facts).get(FRIEND)!;
		expect(a).toMatchObject({ sent: 2, received: 1, calls: 0, lastAt: '2026-12-05T10:00:00.000Z' });
		expect(a.links).toEqual([{ walletId: 'w1', sent: 2, received: 0 }, { walletId: 'w2', sent: 0, received: 1 }]);
	});

	it('leaves out a failed transaction, and a token transfer of zero (how look-alikes are planted)', () => {
		expect(factOf(row({ failed: true }))).toBeNull();
		expect(factOf(row({ asset: 'USDC', amount: '0' }))).toBeNull();
	});

	it('a native transfer of zero is a contract call, not a transfer', () => {
		const a = activityByAddress([factOf(row({ amount: '0' }))!]).get(FRIEND)!;
		expect(a).toMatchObject({ sent: 0, received: 0, calls: 1, links: [] });
	});

	it('counts each wallet and each exchange account', () => {
		const facts = [fact({}), fact({ at: '2026-12-09T00:00:00.000Z' }), exchange({})];
		expect(activityByWallet(facts).get('w1')).toEqual({ count: 2, lastAt: '2026-12-09T00:00:00.000Z' });
		expect(activityByAccount(facts).get(COINBASE)?.count).toBe(1);
	});
});

describe('an exchange address, by transaction ID', () => {
	it('matches the same transaction, the other direction, the same coin', () => {
		const m = matchByTransaction([fact({ txHash: HASH }), exchange({ txHash: HASH.slice(2).toUpperCase() })]);
		expect(m.get(DEPOSIT)).toEqual({ address: DEPOSIT, accountKey: COINBASE });
	});

	it('never matches another coin, the same direction, or a reference that is not a transaction ID', () => {
		expect(matchByTransaction([fact({ txHash: HASH }), exchange({ txHash: HASH, asset: 'USDC' })]).size).toBe(0);
		expect(matchByTransaction([fact({ txHash: HASH }), exchange({ txHash: HASH, direction: 'out' })]).size).toBe(0);
		expect(matchByTransaction([fact({ txHash: 'ref-1' }), exchange({ txHash: 'ref-1' })]).size).toBe(0);
	});
});

describe('an exchange address, guessed by amount and time', () => {
	const none = new Set<string>();

	it('a deposit credited soon after is a guess, with what it rests on', () => {
		const [g] = guessByAmount([fact({}), exchange({ at: '2026-12-01T10:20:00.000Z' })], none);
		expect(g).toMatchObject({ address: DEPOSIT, accountKey: COINBASE, direction: 'out', asset: 'ETH', amount: 1 });
	});

	it('a withdrawal may leave with the fee inside; a deposit may not', () => {
		const out = exchange({ direction: 'out', amount: 1.01, at: '2026-12-01T09:50:00.000Z' });
		expect(guessByAmount([fact({ direction: 'in' }), out], none)).toHaveLength(1);
		expect(guessByAmount([fact({}), exchange({ amount: 1.01, at: '2026-12-01T10:20:00.000Z' })], none)).toHaveLength(0);
	});

	it('nothing when the time is wrong, when the row is a trade, or when it already has a transaction ID', () => {
		expect(guessByAmount([fact({}), exchange({ at: '2026-12-03T10:00:00.000Z' })], none)).toEqual([]);
		expect(guessByAmount([fact({}), exchange({ category: 'buy' })], none)).toEqual([]);
		expect(guessByAmount([fact({}), exchange({ txHash: HASH })], none)).toEqual([]);
	});

	it('nothing when two exchange rows fit, or two addresses claim one row', () => {
		expect(guessByAmount([fact({}), exchange({}), exchange({ at: '2026-12-01T11:00:00.000Z' })], none)).toEqual([]);
		expect(guessByAmount([fact({}), fact({ counterparty: FRIEND }), exchange({})], none)).toEqual([]);
	});

	it('skips addresses already known, and keeps a few per account', () => {
		expect(guessByAmount([fact({}), exchange({})], new Set([DEPOSIT]))).toEqual([]);
		const facts = [1, 2, 3, 4, 5].flatMap((n) => [
			fact({ amount: n * 10, counterparty: `0x${String(n).repeat(40)}` }),
			exchange({ amount: n * 10 }),
		]);
		expect(guessByAmount(facts, none)).toHaveLength(MAX_GUESSES);
	});
});

describe('the link to an entry', () => {
	it('keeps the address after the #, where no server sees it, and reads it back', () => {
		const link = addressBookLink(FRIEND);
		expect(link).toBe(`/dashboard/wallets#address=${FRIEND}`);
		expect(new URL(link, 'https://example.test').search).toBe('');
		expect(addressFromHash(link.slice(link.indexOf('#')))).toBe(FRIEND);
	});

	it('reads nothing that is not an address-shaped value', () => {
		for (const bad of ['', '#x', '#address=', '#address=<b>', '#address=%E0%A4%A', `#address=${'a'.repeat(101)}`]) expect(addressFromHash(bad), bad).toBeNull();
	});
});
