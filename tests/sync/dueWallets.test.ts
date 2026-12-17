import { describe, it, expect } from 'vitest';
import {
	accountInUse, batchSize, longestWaitFirst, pickDueWallets, walletIsDue, walletNeedsCatchUp,
	ACTIVE_DUE_AFTER_MS, RUNS_PER_ROUND, type DueWalletInput,
} from '@/lib/sync/dueWallets';
import { UP_TO_DATE_MS } from '@/lib/sync/readProgress';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const H = 3_600_000;
const D = 24 * H;
const day = (ago: number) => new Date(NOW - ago * D).toISOString().slice(0, 10);
const w = (id: string, f: Partial<DueWalletInput> = {}): DueWalletInput => ({ id, readThroughMs: NOW - 21 * H, lastAttempt: null, lastActiveDay: day(0), ...f });

describe('daily for an account in use, weekly for one that is not', () => {
	it('in use means used in the last 30 days', () => {
		expect(accountInUse(day(0), NOW)).toBe(true);
		expect(accountInUse(day(30), NOW)).toBe(true);
		expect(accountInUse(day(31), NOW)).toBe(false);
		expect(accountInUse(null, NOW)).toBe(false);
		expect(accountInUse('nonsense', NOW)).toBe(false);
	});
	it('an account in use: due after 20 hours, so its cards stay up to date', () => {
		expect(walletIsDue(w('a', { readThroughMs: NOW - 19 * H }), NOW)).toBe(false);
		expect(walletIsDue(w('a', { readThroughMs: NOW - 20 * H }), NOW)).toBe(true);
		expect(ACTIVE_DUE_AFTER_MS).toBeLessThan(UP_TO_DATE_MS);
	});
	it('an account away for over 30 days: due after almost a week', () => {
		const away = { lastActiveDay: day(45) };
		expect(walletIsDue(w('a', { ...away, readThroughMs: NOW - 6 * D }), NOW)).toBe(false);
		expect(walletIsDue(w('a', { ...away, readThroughMs: NOW - 7 * D }), NOW)).toBe(true);
	});
	it('a wallet never read is due at once', () => {
		expect(walletIsDue(w('a', { readThroughMs: null }), NOW)).toBe(true);
	});
});

describe('a wallet that could not be read', () => {
	const failing = w('bad', { readThroughMs: NOW - 9 * D, lastAttempt: { atMs: NOW - 1 * H, ok: false } });
	it('waits six hours before the next try', () => {
		expect(walletIsDue(failing, NOW)).toBe(false);
		expect(walletNeedsCatchUp(failing, NOW)).toBe(false);
		expect(walletIsDue(failing, NOW + 5 * H)).toBe(true);
	});
	it('then goes behind the wallets that have waited longer since their last turn', () => {
		const retry = { ...failing, lastAttempt: { atMs: NOW - 7 * H, ok: false } };
		expect(longestWaitFirst([retry, w('good')]).map((x) => x.id)).toEqual(['good', 'bad']);
	});
	it('a chain row nobody updates any more does not make a wallet due every time', () => {
		expect(walletIsDue(w('old-row', { readThroughMs: NOW - 400 * D, lastAttempt: { atMs: NOW - 2 * H, ok: true } }), NOW)).toBe(false);
	});
});

describe('when someone comes back', () => {
	it('only wallets more than a day behind are read', () => {
		expect(walletNeedsCatchUp(w('a', { readThroughMs: NOW - 23 * H }), NOW)).toBe(false);
		expect(walletNeedsCatchUp(w('a', { readThroughMs: NOW - 5 * D, lastActiveDay: day(45) }), NOW)).toBe(true);
	});
});

describe('the hourly batch', () => {
	it('is never under 3 and grows with the number of wallets', () => {
		expect(batchSize(0)).toBe(3);
		expect(batchSize(12)).toBe(3);
		expect(batchSize(1000)).toBe(63);
	});
	it('reads every wallet once a day, at any size, with every card inside a day', () => {
		for (const total of [1, 12, 47, 200, 1000]) {
			const wallets = Array.from({ length: total }, (_, i) => w(`w${i}`, { readThroughMs: null }));
			const reads = wallets.map(() => 0);
			let worst = 0;
			// Five days of hourly runs, starting from nothing read.
			for (let h = 0; h < 120; h++) {
				const at = NOW + h * H;
				const inUse = wallets.map((x) => ({ ...x, lastActiveDay: new Date(at).toISOString().slice(0, 10) }));
				for (const p of pickDueWallets(inUse, at)) {
					const i = Number(p.id.slice(1));
					wallets[i] = { ...wallets[i], readThroughMs: at };
					reads[i] += 1;
				}
				if (h >= RUNS_PER_ROUND) worst = Math.max(worst, ...wallets.map((x) => at - (x.readThroughMs ?? 0)));
			}
			expect(worst, `${total} wallets`).toBeLessThan(D);
			// About once a day each, never several times.
			expect(Math.max(...reads), `${total} wallets`).toBeLessThanOrEqual(6);
		}
	});
});
