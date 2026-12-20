import { describe, it, expect } from 'vitest';
import { walletTotalWithAave } from '../../src/lib/vault/walletTotal';
import { ADDED_WALLET_KEY, takeAddedWallet } from '../../src/lib/vault/addedWallet';
import { en, es, fr } from '../../src/i18n/dashboard/vault';

const position = (depositsUsd: number, debtUsd: number, unpriced = false) => ({ depositsUsd, debtUsd, unpriced });

describe('a wallet total with Aave', () => {
	it('adds the coins and the deposits and subtracts the loan', () => {
		expect(walletTotalWithAave(3.99, [position(534.996, 344.217)])).toEqual({
			walletUsd: 3.99, depositsUsd: 535, loanUsd: 344.22, totalUsd: 194.77, incomplete: false,
		});
	});

	it('adds up every Aave market', () => {
		const total = walletTotalWithAave(10, [position(100, 40), position(50, 0)])!;
		expect([total.depositsUsd, total.loanUsd, total.totalUsd]).toEqual([150, 40, 120]);
	});

	it('is not shown for a wallet with nothing in Aave, or only dust', () => {
		expect(walletTotalWithAave(10, [])).toBeNull();
		expect(walletTotalWithAave(10, [position(0.001, 0)])).toBeNull();
	});

	it('goes below zero when more is owed than held', () => {
		expect(walletTotalWithAave(1, [position(100, 120)])!.totalUsd).toBe(-19);
	});

	it('coins with no value stay unknown, not $0', () => {
		const total = walletTotalWithAave(null, [position(100, 40)])!;
		expect(total.walletUsd).toBeNull();
		expect(total.totalUsd).toBe(60);
	});

	it('says so when an Aave amount has no price', () => {
		expect(walletTotalWithAave(1, [position(100, 0), position(0, 0, true)])!.incomplete).toBe(true);
		expect(walletTotalWithAave(1, [position(0, 0, true)])).not.toBeNull();
	});

	it('what the page shows adds up to the cent', () => {
		const total = walletTotalWithAave(0.014, [position(0.014, 0.006)])!;
		expect(total.totalUsd).toBeCloseTo(total.walletUsd! + total.depositsUsd - total.loanUsd, 10);
	});
});

describe('the wallet just added', () => {
	it('is read once', () => {
		const kept = new Map([[ADDED_WALLET_KEY, 'w1']]);
		const store = { getItem: (k: string) => kept.get(k) ?? null, removeItem: (k: string) => void kept.delete(k) };
		expect(takeAddedWallet(store)).toBe('w1');
		expect(takeAddedWallet(store)).toBeNull();
	});

	it('is nothing when the browser closes its storage to the page', () => {
		expect(takeAddedWallet({ getItem: () => { throw new Error('closed'); }, removeItem() {} })).toBeNull();
	});
});

describe('the copy, in every language', () => {
	it.each([['en', en], ['es', es], ['fr', fr]])('%s carries the amounts and has no em dash', (_lang, t) => {
		for (const part of [t.inWallet('$1.00'), t.inAave('$1.00'), t.aaveLoan('$1.00')]) expect(part).toContain('$1.00');
		for (const text of [t.totalWithAave, t.aaveTotal, t.coinsNotCounted, t.aaveIncomplete, t.walletAdded, t.walletAddedLoading, t.walletAddedNotShown]) {
			expect(text.trim()).not.toBe('');
			expect(text).not.toContain('—');
		}
	});
});
