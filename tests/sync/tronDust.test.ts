import { vi } from 'vitest';
vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [] }), batch: async () => [] } }));
import { describe, it, expect } from 'vitest';
import { isTronDust, TRX_DUST_MAX_AMOUNT } from '@/lib/sync/syncTronAddress';

describe('isTronDust', () => {
	it('any zero-value transfer is dust', () => {
		expect(isTronDust('USDT', 0, 0)).toBe(true);
		expect(isTronDust('TRX', 0, null)).toBe(true);
	});

	it('TRX worth under a cent is dust; a cent or more is not', () => {
		expect(isTronDust('TRX', 0.000001, 0)).toBe(true);
		expect(isTronDust('TRX', 0.03, 0.009)).toBe(true);
		expect(isTronDust('TRX', 1, 0.29)).toBe(false);
	});

	it('unpriced TRX is judged by its amount', () => {
		expect(isTronDust('TRX', TRX_DUST_MAX_AMOUNT / 2, null)).toBe(true);
		expect(isTronDust('TRX', 1, null)).toBe(false);
	});

	it('a tiny token transfer is not dust by this rule', () => {
		expect(isTronDust('USDT', 0.000001, 0)).toBe(false);
	});
});
