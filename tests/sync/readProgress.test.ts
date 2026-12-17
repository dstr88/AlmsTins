import { vi } from 'vitest';
vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [] }), batch: async () => [] } }));
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DAY_MS, behindIn, progressPercent, shortWalletName, syncProgress, walletProgress } from '@/lib/sync/readProgress';
import { shortenAddress } from '@/lib/addressDisplay';
import { READ_THROUGH_DDL } from '@/lib/sync/server/readThroughColumn';

const NOW = Date.UTC(2026, 11, 7, 12);
const daysAgo = (d: number) => NOW - d * DAY_MS;

describe('walletProgress', () => {
	it('a wallet read within a day is up to date and full', () => {
		const p = walletProgress({ id: 'a', name: 'A', firstMs: daysAgo(400), readThroughMs: NOW - 3_600_000 }, NOW);
		expect(p.upToDate).toBe(true);
		expect(p.fraction).toBe(1);
	});

	it('a wallet last read six months ago shows the share of its life read', () => {
		const p = walletProgress({ id: 'a', name: 'A', firstMs: daysAgo(360), readThroughMs: daysAgo(180) }, NOW);
		expect(p.upToDate).toBe(false);
		expect(p.fraction).toBeCloseTo(0.5, 5);
		expect(behindIn(p.behindMs!)).toEqual({ n: 6, unit: 'month' });
	});

	it('a wallet never read is at zero and flagged', () => {
		const p = walletProgress({ id: 'a', name: 'A', firstMs: daysAgo(10), readThroughMs: null }, NOW);
		expect(p).toMatchObject({ fraction: 0, neverRead: true, upToDate: false, behindMs: null });
	});
});

describe('syncProgress', () => {
	it('is 100 only when every wallet is read to today', () => {
		const all = syncProgress([
			{ id: 'a', name: 'A', firstMs: daysAgo(900), readThroughMs: NOW },
			{ id: 'b', name: 'B', firstMs: daysAgo(10), readThroughMs: NOW - 1000 },
		], NOW);
		expect(all.allUpToDate).toBe(true);
		expect(progressPercent(all)).toBe(100);
		expect(all.furthest).toBeNull();
	});

	it('never rounds an unfinished read up to 100', () => {
		const p = syncProgress([
			{ id: 'a', name: 'A', firstMs: daysAgo(3000), readThroughMs: NOW },
			{ id: 'b', name: 'B', firstMs: daysAgo(3000), readThroughMs: daysAgo(2) },
		], NOW);
		expect(p.allUpToDate).toBe(false);
		expect(progressPercent(p)).toBeLessThanOrEqual(99);
	});

	it('weights each wallet by how long it has been in use', () => {
		const p = syncProgress([
			{ id: 'old', name: 'Old', firstMs: daysAgo(900), readThroughMs: NOW },
			{ id: 'new', name: 'New', firstMs: daysAgo(100), readThroughMs: daysAgo(50) },
		], NOW);
		// 900 days fully read, 100 days half read: (900 + 50) / 1000.
		expect(p.fraction).toBeCloseTo(0.95, 3);
		expect(p.furthest?.id).toBe('new');
	});

	it('puts a never-read wallet first as the furthest behind', () => {
		const p = syncProgress([
			{ id: 'a', name: 'A', firstMs: daysAgo(900), readThroughMs: daysAgo(300) },
			{ id: 'b', name: 'B', firstMs: daysAgo(1), readThroughMs: null },
		], NOW);
		expect(p.furthest?.id).toBe('b');
	});

	it('with no wallets, it is complete', () => {
		const p = syncProgress([], NOW);
		expect(p.allUpToDate).toBe(true);
		expect(progressPercent(p)).toBe(100);
	});
});

describe('behindIn and shortWalletName', () => {
	it('uses the largest whole unit', () => {
		expect(behindIn(3 * DAY_MS)).toEqual({ n: 3, unit: 'day' });
		expect(behindIn(20 * DAY_MS)).toEqual({ n: 2, unit: 'week' });
		expect(behindIn(400 * DAY_MS)).toEqual({ n: 1, unit: 'year' });
		expect(behindIn(1000)).toEqual({ n: 1, unit: 'day' });
	});

	it('shortens a long address and keeps a label', () => {
		expect(shortWalletName('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')).toBe(shortenAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'));
		expect(shortWalletName('My Tron wallet')).toBe('My Tron wallet');
	});
});

describe('read_through_at column', () => {
	it('the lazy DDL and the migration file say the same thing', () => {
		const sql = readFileSync('migrations-pg/0085_sync_read_through.sql', 'utf8');
		expect(sql).toContain(READ_THROUGH_DDL + ';');
	});
});

describe('wiring', () => {
	const read = (p: string) => readFileSync(p, 'utf8');

	it('the completeness answer carries the read progress', () => {
		const src = read('src/pages/api/yearEnd/completeness.ts');
		expect(src).toMatch(/walletReadInputs\(tenantId\)/);
		expect(src).toMatch(/progress:/);
	});

	it('the Bookkeeping bar draws from progress, not the grade, and counts review items beside it', () => {
		const src = read('src/pages/dashboard/bookkeeping.astro');
		expect(src).toMatch(/progressPercent\(progress\)/);
		expect(src).not.toMatch(/scoreColor/);
		expect(src).toMatch(/readReviewCount\(needsAttention\.length\)/);
		expect(src).toMatch(/id="needs-attention"/);
	});

	it('the grade lives on Year Summary', () => {
		expect(read('src/pages/year-summary.astro')).toMatch(/id="year-grade"/);
	});

	it('every wallet\'s Details shows its read line', () => {
		expect(read('src/components/dashboard/addressBook/WalletDetails.tsx')).toMatch(/<WalletReadProgress walletId=\{wallet\.id\} \/>/);
	});

	it('the syncs that stop part way say how far they read', () => {
		expect(read('src/lib/sync/syncTronAddress.ts')).toMatch(/recordSyncRun\(tenantId, walletId, 'tron', read\.complete \? undefined : partialThrough\)/);
		expect(read('src/lib/sync/syncXprAddress.ts')).toMatch(/read\.complete \? undefined : read\.reachedAt/);
	});
});
