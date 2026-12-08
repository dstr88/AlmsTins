import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const executed: Array<{ sql: string; args: unknown[] }> = [];
vi.mock('@/lib/db', () => ({
	db: {
		execute: async (q: { sql: string; args: unknown[] }) => { executed.push(q); return { rows: [] }; },
		batch: async () => [],
	},
}));

import { forgetNetworthSummary, networthSummaryMemCache, networthSummaryMemKey } from '@/lib/networth/summaryCache';
import { networthSummaryCacheKey } from '@/lib/snapshotRows';

describe('forgetNetworthSummary', () => {
	beforeEach(() => { executed.length = 0; networthSummaryMemCache.clear(); });

	it('drops the in-memory copy and the cache table row', async () => {
		networthSummaryMemCache.set(networthSummaryMemKey('t1'), { data: { ok: true }, expiresAt: Date.now() + 90_000 });
		networthSummaryMemCache.set(networthSummaryMemKey('t2'), { data: { ok: true }, expiresAt: Date.now() + 90_000 });
		await forgetNetworthSummary('t1');
		expect(networthSummaryMemCache.has(networthSummaryMemKey('t1'))).toBe(false);
		expect(networthSummaryMemCache.has(networthSummaryMemKey('t2'))).toBe(true);
		expect(executed).toEqual([{ sql: 'DELETE FROM cache WHERE cache_key = ?', args: [networthSummaryCacheKey('t1')] }]);
	});
});

const read = (p: string) => readFileSync(p, 'utf8');
function filesUnder(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name);
		return statSync(p).isDirectory() ? filesUnder(p) : /\.(ts|tsx|astro|mjs)$/.test(name) ? [p] : [];
	});
}

describe('every writer clears both copies', () => {
	it('the summary endpoint reads the shared in-memory copy', () => {
		const src = read('src/pages/api/networth/summary.ts');
		expect(src).toContain('networthSummaryMemCache');
		expect(src).not.toMatch(/new Map<string, \{ data: object; expiresAt: number \}>/);
	});

	it('no file outside the endpoint, the helper and the demo reset deletes the summary row itself', () => {
		const allowed = new Set(['src/lib/networth/summaryCache.ts', 'src/lib/snapshotRows.ts', 'src/pages/api/networth/summary.ts', 'src/pages/api/demo/start.ts']);
		for (const file of filesUnder('src')) {
			if (allowed.has(file)) continue;
			expect(read(file), file).not.toContain('networthSummaryCacheKey(');
		}
	});

	it('the snapshot writers call the helper', () => {
		for (const file of [
			'src/lib/networth.ts',
			'src/lib/cexSnapshot.ts',
			'src/lib/repriceMissingWalletTokens.ts',
			'src/lib/sync/syncBtcAddress.ts',
			'src/lib/sync/syncTronAddress.ts',
			'src/lib/sync/syncXprAddress.ts',
		]) {
			expect(read(file), file).toContain('forgetNetworthSummary(');
		}
		expect(read('src/pages/api/demo/start.ts')).toContain('networthSummaryMemCache.delete(');
	});
});
