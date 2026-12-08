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
		expect(executed).toHaveLength(1);
		const { sql, args } = executed[0];
		expect(sql).toMatch(/INSERT INTO wallet_sync_state \(tenant_id, wallet_id, chain, last_block_number, last_timestamp, last_run_at\)/);
		expect(sql).toMatch(/ON CONFLICT\(tenant_id, wallet_id, chain\) DO UPDATE SET last_run_at = excluded\.last_run_at$/);
		expect(args.slice(0, 3)).toEqual(['t1', 'w1', 'tron']);
		expect(String(args[4])).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
	});

	it('never throws', async () => {
		fail = true;
		await expect(recordSyncRun('t1', 'w1', 'bitcoin')).resolves.toBeUndefined();
	});
});

describe('the non-EVM syncs record their sync time', () => {
	const read = (p: string) => readFileSync(p, 'utf8');
	it('Tron and XPR after a history read that did not throw', () => {
		expect(read('src/lib/sync/syncTronAddress.ts')).toContain("await recordSyncRun(tenantId, walletId, 'tron');");
		expect(read('src/lib/sync/syncXprAddress.ts')).toContain('await recordSyncRun(tenantId, walletId, SOURCE);');
	});
	it('Bitcoin and Litecoin only when the balance read from the same explorer worked', () => {
		expect(read('src/lib/sync/syncBtcAddress.ts')).toContain('if (snapshotWritten) await recordSyncRun(tenantId, walletId, chain);');
	});
});
