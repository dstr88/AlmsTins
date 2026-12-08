import { describe, expect, it } from 'vitest';
import { applyCostsToLedger, COST_CATEGORY, costRef } from '@/lib/tax/ledgerAdapters/costs';
import { runLotLedger, type LedgerEvent } from '@/lib/tax/lotLedger';
import type { TransactionCost } from '@/lib/costs/rules';

/**
 * What costs do to the lot ledger (src/lib/tax/ledgerAdapters/costs.ts). They are applied once,
 * after either adapter has read the movements, so both engines see a fee the same way. Every
 * amount and id here is invented.
 */

const WALLET = 'cex:kraken:acct';

const cost = (over: Partial<TransactionCost>): TransactionCost => ({
	id: 'c1', source: 'kraken', accountId: 'acct', parentType: 'import', parentId: 'buy', assetSymbol: 'USD', amount: 30,
	timestampUtc: '2023-01-10T10:00:00.000Z', usdValue: 30, usdSource: 'usd', charged: 'on_top', reference: 'L1', kind: 'trade', ...over,
});

const buy: LedgerEvent = { kind: 'acquire', id: 'buy', asset: 'BTC', wallet: WALLET, at: '2023-01-10T10:00:00.000Z', qty: 1, costUsd: 20000, origin: 'purchase', sourceRef: 'buy' };
const sell: LedgerEvent = { kind: 'dispose', id: 'sell', asset: 'BTC', wallet: WALLET, at: '2024-06-01T10:00:00.000Z', qty: 0.5, proceedsUsd: 30000, taxable: true, category: 'sell', sourceRef: 'sell' };
const move: LedgerEvent = {
	kind: 'move', id: 'mv', asset: 'BTC', fromWallet: WALLET, toWallet: 'bitcoin:bc1qexample', outAt: '2024-07-01T10:00:00.000Z', inAt: '2024-07-01T10:20:00.000Z',
	qtyOut: 0.25, qtyIn: 0.25, link: 'hash', ownersDiffer: false, outRef: 'out', inRef: 'in',
};

const apply = (events: LedgerEvent[], costs: TransactionCost[]) => applyCostsToLedger({ events, refs: new Map() }, costs);

describe('money charged on top', () => {
	it('is added to what a buy cost and taken off what a sale brought in', () => {
		const { events } = apply([buy, sell], [cost({}), cost({ id: 'c2', parentId: 'sell', amount: 45, usdValue: 45 })]);
		expect(events.find((e) => e.kind === 'acquire')).toMatchObject({ costUsd: 20030 });
		expect(events.find((e) => e.kind === 'dispose')).toMatchObject({ proceedsUsd: 29955 });
		// The events handed in are not changed.
		expect(buy).toMatchObject({ costUsd: 20000 });
		expect(sell).toMatchObject({ proceedsUsd: 30000 });
	});

	it('reaches the gain: half the buy at 20,030 sold for 30,000 less 45', () => {
		const { events } = apply([buy, sell], [cost({}), cost({ id: 'c2', parentId: 'sell', amount: 45, usdValue: 45 })]);
		const result = runLotLedger(events, { perWalletFrom: null, allocationOverrides: [], method: 'fifo', snapshotsAt: [] });
		expect(result.slices).toHaveLength(1);
		expect(result.slices[0]).toMatchObject({ cost: 10015, proceeds: 29955, gain: 19940 });
	});

	it('leaves a movement with no value without one, and a transfer alone', () => {
		const noValue: LedgerEvent = { ...buy, costUsd: null };
		const { events } = apply([noValue, move], [cost({}), cost({ id: 'c3', parentId: 'out' }), cost({ id: 'c4', parentId: 'mv' })]);
		expect(events[0]).toMatchObject({ kind: 'acquire', costUsd: null });
		expect(events[1]).toEqual(move);
		expect(events).toHaveLength(2);
	});
});

describe('a coin charged on top', () => {
	it('leaves the account it was charged in, at its dollar value', () => {
		const fee = cost({ id: 'fee', parentId: 'out', assetSymbol: 'BTC', amount: 0.0002, usdValue: 12, usdSource: 'trade:price', timestampUtc: '2024-07-01T10:00:00.000Z' });
		const { events, refs } = apply([buy], [fee]);
		const out = events.find((e) => e.kind === 'dispose');
		expect(out).toEqual({
			kind: 'dispose', id: costRef('fee'), asset: 'BTC', wallet: WALLET, at: '2024-07-01T10:00:00.000Z', qty: 0.0002, proceedsUsd: 12,
			taxable: true, category: COST_CATEGORY, sourceRef: costRef('fee'),
		});
		expect(refs.get(costRef('fee'))).toMatchObject({ sourceType: 'cost', sourceId: 'fee', transactionClass: COST_CATEGORY, amount: 0.0002, valueUsd: 12 });
	});

	it('takes coins out of the lots, and has no gain when it has no price', () => {
		const fee = cost({ id: 'fee', parentId: null, parentType: null, assetSymbol: 'BTC', amount: 0.1, usdValue: null, usdSource: null, timestampUtc: '2024-07-01T10:00:00.000Z' });
		const { events } = apply([buy], [fee]);
		const result = runLotLedger(events, { perWalletFrom: null, allocationOverrides: [], method: 'fifo', snapshotsAt: ['2024-12-31T23:59:59.999Z'] });
		expect(result.slices).toHaveLength(1);
		expect(result.slices[0]).toMatchObject({ qty: 0.1, cost: 2000, proceeds: null, gain: null });
		expect(result.unmatched).toEqual([]);
	});
});

describe('a cost included in the price', () => {
	it('changes nothing: the movement already holds it', () => {
		const { events } = apply([buy, sell], [
			cost({ charged: 'included' }),
			cost({ id: 'c2', parentId: 'sell', charged: 'included' }),
			cost({ id: 'c3', assetSymbol: 'BTC', amount: 0.01, charged: 'included' }),
		]);
		expect(events).toEqual([buy, sell]);
	});

	it('no costs: the same events', () => {
		expect(apply([buy, sell, move], []).events).toEqual([buy, sell, move]);
	});
});
