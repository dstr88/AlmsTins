import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('@/lib/db', () => {
	const noDb = (): never => { throw new Error('DB-free unit test: db was called'); };
	return { db: { execute: noDb, batch: noDb } };
});

import { laterSyncAt, syncedSince } from '@/lib/sync/syncRunAt';

describe('laterSyncAt', () => {
	it('takes the snapshot time when the wallet has no last_run_at (Tron, Bitcoin, XPR)', () => {
		expect(laterSyncAt(null, '2026-12-07 20:41:00')).toBe('2026-12-07 20:41:00');
	});
	it('takes last_run_at when there is no snapshot', () => {
		expect(laterSyncAt('2026-12-01 10:00:00', null)).toBe('2026-12-01 10:00:00');
	});
	it('takes the later of the two, in either format', () => {
		expect(laterSyncAt('2026-09-01 10:00:00', '2026-12-07 20:41:00')).toBe('2026-12-07 20:41:00');
		expect(laterSyncAt('2026-12-07T21:00:00.000Z', '2026-12-07 20:41:00')).toBe('2026-12-07T21:00:00.000Z');
	});
	it('is null when neither reads as a time', () => {
		expect(laterSyncAt(null, undefined)).toBeNull();
		expect(laterSyncAt('', 'not a date')).toBeNull();
	});
	it('a wallet synced today by snapshot alone is not stale', () => {
		const cutoff = Date.parse('2026-10-08T00:00:00Z');
		expect(syncedSince(laterSyncAt(null, '2026-12-07 20:41:00'), cutoff)).toBe(true);
		expect(syncedSince(laterSyncAt(null, null), cutoff)).toBe(false);
	});
});

describe('the completeness bar reads both sync times', () => {
	it('selects the newest snapshot and combines it with last_run_at', () => {
		const src = readFileSync('src/pages/api/yearEnd/completeness.ts', 'utf8');
		expect(src).toMatch(/SELECT MAX\(ws\.captured_at\) FROM wallet_snapshots ws/);
		expect(src).toContain('laterSyncAt(w.last_sync, w.last_snapshot)');
	});
});
