import { describe, it, expect } from 'vitest';
import { compareBalances, snapshotAmounts } from '@/lib/sync/balanceCheck';

describe('compareBalances', () => {
	it('a history within rounding of the balance matches', () => {
		const c = compareBalances('tron', new Map([['USDT', 168.096001]]), [{ symbol: 'USDT', amount: 168.096 }]);
		expect(c).toEqual({ checked: 1, diffs: [], matches: true });
	});

	it('names what the history does not explain', () => {
		const c = compareBalances('bitcoin', new Map([['BTC', 0.5]]), [{ symbol: 'BTC', amount: 0.52 }]);
		expect(c.matches).toBe(false);
		expect(c.diffs[0]).toMatchObject({ symbol: 'BTC', knownGap: null });
		expect(c.diffs[0].diff).toBeCloseTo(0.02, 10);
	});

	it("notes what Tron doesn't read yet beside a TRX gap", () => {
		const c = compareBalances('tron', new Map([['TRX', 10]]), [{ symbol: 'TRX', amount: 9.58 }]);
		expect(c.diffs[0].knownGap).toBe('tron_unread');
	});

	it('compares only assets in both, and does not call nothing a match', () => {
		const c = compareBalances('xpr', new Map([['XPR', 5]]), [{ symbol: 'LOAN@loan.token', amount: 3 }]);
		expect(c).toEqual({ checked: 0, diffs: [], matches: false });
	});
});

describe('snapshotAmounts', () => {
	it('reads symbol and amount from the payload, skipping junk', () => {
		expect(snapshotAmounts('[{"symbol":"TRX","amount":1.5},{"symbol":"","amount":2},{"amount":3},null]')).toEqual([{ symbol: 'TRX', amount: 1.5 }]);
		expect(snapshotAmounts('not json')).toEqual([]);
	});
});
