import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

const executed: Array<{ sql: string; args: unknown[] }> = [];
let fail = false;
vi.mock('@/lib/db', () => ({
	db: {
		execute: async (q: { sql: string; args: unknown[] }) => {
			if (fail) throw new Error('db down');
			executed.push(q);
			return { rows: [] };
		},
		batch: async () => [],
	},
}));

import { recordSyncRun } from '@/lib/sync/syncRunAt';

describe('recordSyncRun', () => {
	beforeEach(() => { executed.length = 0; fail = false; });

	it('upserts last_run_at for the wallet and chain, in the one format', async () => {
		await recordSyncRun('t1', 'w1', 'tron');
		const inserts = executed.filter((q) => /INSERT INTO wallet_sync_state/.test(q.sql));
		expect(inserts).toHaveLength(1);
		const { sql, args } = inserts[0];
		expect(sql).toMatch(/INSERT INTO wallet_sync_state \(tenant_id, wallet_id, chain, last_block_number, last_timestamp, last_run_at, read_through_at\)/);
		expect(sql).toMatch(/DO UPDATE SET\s+last_run_at = excluded\.last_run_at,\s+read_through_at = COALESCE\(excluded\.read_through_at, wallet_sync_state\.read_through_at\)/);
		expect(args.slice(0, 3)).toEqual(['t1', 'w1', 'tron']);
		expect(String(args[4])).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
		// A full read: read through the moment of the sync.
		expect(args[5]).toBe(args[4]);
	});

	it('a read that stopped part way records how far it got, and an unknown point keeps the old mark', async () => {
		await recordSyncRun('t1', 'w1', 'xpr', '2026-06-02T10:00:00.000Z');
		const first = executed.filter((q) => /INSERT INTO wallet_sync_state/.test(q.sql))[0];
		expect(first.args[5]).toBe('2026-06-02 10:00:00');
		executed.length = 0;
		await recordSyncRun('t1', 'w1', 'tron', null);
		const second = executed.filter((q) => /INSERT INTO wallet_sync_state/.test(q.sql))[0];
		expect(second.args[5]).toBeNull();
	});

	it('clears the cached completeness answer for the tenant', async () => {
		await recordSyncRun('t1', 'w1', 'tron');
		expect(executed.some((q) => /DELETE FROM cache/i.test(q.sql) && String(q.args[0]).startsWith('t:t1:completeness:'))).toBe(true);
	});

	it('never throws', async () => {
		fail = true;
		await expect(recordSyncRun('t1', 'w1', 'bitcoin')).resolves.toBeUndefined();
	});
});

describe('the non-EVM syncs record their sync time', () => {
	const read = (p: string) => readFileSync(p, 'utf8');
	it('Tron and XPR after a history read that did not throw', () => {
		expect(read('src/lib/sync/syncTronAddress.ts')).toContain("await recordSyncRun(tenantId, walletId, 'tron', read.complete ? undefined : partialThrough);");
		expect(read('src/lib/sync/syncXprAddress.ts')).toContain('await recordSyncRun(tenantId, walletId, SOURCE, read.complete ? undefined : read.reachedAt);');
	});
	it('Bitcoin and Litecoin only when the balance read from the same explorer worked', () => {
		expect(read('src/lib/sync/syncBtcAddress.ts')).toContain('if (snapshotWritten) await recordSyncRun(tenantId, walletId, chain);');
	});
});
