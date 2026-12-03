import { describe, it, expect, vi } from 'vitest';

/**
 * The lifecycle's import classifier read the word "loan" before "repay", so an Aave liquidation
 * row ("... seized to repay USDC loan", category 'liquidation') was classed a borrow
 * (liability_increase), a class that never touches the lots. The seizure was never booked. Since
 * Dec 3, 2026 a liquidation is checked first. Hermetic: the module's database and lock are stubs
 * that are never reached, since only the pure classifier runs.
 */
vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [] }), batch: async () => [] } }));
vi.mock('@/lib/cacheLock', () => ({
	acquireLock: async () => null,
	releaseLock: async () => {},
	tryAcquireLock: async () => false,
}));

import { classifyImportTx } from '../../src/lib/lifecycle';

const LIQUIDATION = 'Aave liquidation on polygon — 0.096300 WBTC seized to repay USDC loan';

describe('classifyImportTx and Aave liquidations', () => {
	it('classes a liquidation row as liability_liquidation, by its stored category', () => {
		expect(classifyImportTx(LIQUIDATION, 'crypto_transfer', 'out', 'liquidation')).toBe('liability_liquidation');
	});

	it('classes it the same from the description alone, before the loan and repay words', () => {
		expect(classifyImportTx(LIQUIDATION, 'crypto_transfer', 'out', null)).toBe('liability_liquidation');
		expect(classifyImportTx(LIQUIDATION, 'crypto_transfer', 'out')).toBe('liability_liquidation');
	});

	it('still classes a borrow and a repayment as before', () => {
		expect(classifyImportTx('Borrowed 500 USDC on Aave', 'loan', 'in', null)).toBe('liability_increase');
		expect(classifyImportTx('Repayment of 500 USDC', 'repay', 'out', null)).toBe('liability_repayment');
		expect(classifyImportTx('Bought 1 BTC', 'Buy', 'in', 'purchase')).toBe('owned_acquisition');
	});
});
