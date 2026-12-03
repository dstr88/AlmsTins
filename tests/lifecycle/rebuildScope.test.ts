import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * rebuildAssetLifecycles always rebuilds a tenant's whole history.
 *
 * It used to honor `year`: the two SELECTs read only that calendar year, but the two DELETEs that follow clear the
 * tenant's events and groups for EVERY year, so a year-scoped rebuild (the Sync buttons on Year Summary and Annual
 * Records) left only that year behind, and older lots vanished until the next full rebuild.
 *
 * Hermetic: the database and the lock are stubs that record what the rebuild sends. Every value is invented.
 */
const state = vi.hoisted(() => ({
	statements: [] as Array<{ sql: string; args: unknown[] }>,
	// Each db.batch call, as the list of statements it carried (also appended to `statements`).
	batches: [] as Array<Array<{ sql: string; args: unknown[] }>>,
	failBatch: false,
	lockGranted: true,
	lockEvents: [] as string[],
	orphans: 0,
}));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: { sql: string; args?: unknown[] }) => {
			state.statements.push({ sql: stmt.sql, args: stmt.args ?? [] });
			if (/AS orphans/.test(stmt.sql)) return { rows: [{ orphans: state.orphans }] };
			return { rows: [] };
		},
		batch: async (stmts: Array<{ sql: string; args?: unknown[] }>) => {
			const list = stmts.map((s) => ({ sql: s.sql, args: s.args ?? [] }));
			state.batches.push(list);
			state.statements.push(...list);
			if (state.failBatch) throw new Error('batch refused');
			return list.map(() => ({ rows: [] }));
		},
	},
}));
vi.mock('@/lib/cacheLock', () => ({
	acquireLock: async (key: string) => {
		state.lockEvents.push(`acquire ${key}`);
		return state.lockGranted ? { key, token: 'tok', expiresAt: 0 } : null;
	},
	releaseLock: async (handle: { key: string }) => {
		state.lockEvents.push(`release ${handle.key}`);
	},
	tryAcquireLock: async () => true,
}));

import { rebuildAssetLifecycles } from '../../src/lib/lifecycle';

const TENANT = 'tenant-a';

const selectsFrom = (table: string) =>
	state.statements.filter((s) => new RegExp(`FROM\\s+${table}\\b`).test(s.sql) && /^\s*SELECT/i.test(s.sql));
const deletes = () => state.statements.filter((s) => /^\s*DELETE FROM/i.test(s.sql));

beforeEach(() => {
	state.statements = [];
	state.batches = [];
	state.failBatch = false;
	state.lockGranted = true;
	state.lockEvents = [];
	state.orphans = 0;
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'info').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

/**
 * Dec 2, 2026: on the owner's account 4,211 of 5,211 events pointed at groups that no longer existed. The lock
 * admitted every caller, so rebuilds started by one Sync Tins interleaved, and each rebuild was thirteen separate
 * transactions, so one could delete another's groups between its inserts.
 */
describe('rebuildAssetLifecycles: one writer, one transaction', () => {
	it('writes the deletes and every insert through a single batch, deletes first', async () => {
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });

		expect(state.batches, 'exactly one batch carries the writes').toHaveLength(1);
		const [batch] = state.batches;
		expect(batch.map((s) => /asset_lifecycle_(\w+)/.exec(s.sql)?.[1])).toEqual(['events', 'groups']);
		expect(batch[0].sql).toMatch(/^\s*DELETE FROM asset_lifecycle_events/);
		expect(batch[1].sql).toMatch(/^\s*DELETE FROM asset_lifecycle_groups/);

		const outsideBatch = state.statements.filter(
			(s) => /asset_lifecycle_(events|groups)/.test(s.sql) && /^\s*(DELETE|INSERT)/i.test(s.sql),
		);
		expect(outsideBatch, 'no lifecycle write goes around the batch').toHaveLength(batch.length);
	});

	it('counts events with no group after the batch, scoped to the tenant', async () => {
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });
		const check = state.statements.find((s) => /AS orphans/.test(s.sql));
		expect(check).toBeDefined();
		expect(check!.sql).toMatch(/NOT EXISTS/);
		expect(check!.args).toEqual([TENANT]);
		const checkIndex = state.statements.indexOf(check!);
		const batchIndex = state.statements.findIndex((s) => /^\s*DELETE FROM asset_lifecycle_events/.test(s.sql));
		expect(checkIndex, 'the check runs after the writes').toBeGreaterThan(batchIndex);
	});

	it('logs a non-zero orphan count as an error', async () => {
		state.orphans = 4211;
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });
		expect(console.error).toHaveBeenCalledWith(
			'[lifecycle] rebuild left events with no group',
			expect.objectContaining({ tenantId: TENANT, orphans: 4211 }),
		);
	});

	it('takes the lock before reading and releases it when done', async () => {
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });
		expect(state.lockEvents).toEqual([
			`acquire lock:lifecycle:rebuild:${TENANT}`,
			`release lock:lifecycle:rebuild:${TENANT}`,
		]);
	});

	it('releases the lock even when the write fails', async () => {
		state.failBatch = true;
		await expect(rebuildAssetLifecycles(TENANT, { skipPricing: true })).rejects.toThrow('batch refused');
		expect(state.lockEvents.at(-1)).toBe(`release lock:lifecycle:rebuild:${TENANT}`);
	});

	it('does nothing when another rebuild holds the lock', async () => {
		state.lockGranted = false;
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });
		expect(state.statements).toEqual([]);
		expect(state.lockEvents).toEqual([`acquire lock:lifecycle:rebuild:${TENANT}`]);
	});
});

describe('rebuildAssetLifecycles: the scope of a rebuild', () => {
	it('reads the whole history of the tenant even when asked for one year', async () => {
		await rebuildAssetLifecycles(TENANT, { year: 2025, skipPricing: true });

		const [imports] = selectsFrom('import_transactions');
		const [onchain] = selectsFrom('transactions');
		expect(imports, 'the import rows were read').toBeDefined();
		expect(onchain, 'the on-chain rows were read').toBeDefined();
		for (const read of [imports, onchain]) {
			expect(read.sql).not.toMatch(/timestamp(_utc)?\s*(>=|<=|<|>)/i);
			expect(read.args).toEqual([TENANT]);
		}
	});

	it('replaces exactly what it reads: the tenant\'s events and groups for every year', async () => {
		await rebuildAssetLifecycles(TENANT, { year: 2025, skipPricing: true });

		const clears = deletes();
		expect(clears.map((d) => /asset_lifecycle_(\w+)/.exec(d.sql)?.[1]).sort()).toEqual(['events', 'groups']);
		for (const clear of clears) {
			expect(clear.sql).not.toMatch(/timestamp/i);
			expect(clear.args).toEqual([TENANT]);
		}
	});

	it('sends the same reads whether or not a year is given', async () => {
		await rebuildAssetLifecycles(TENANT, { skipPricing: true });
		const full = state.statements.map((s) => ({ sql: s.sql, args: s.args }));

		state.statements = [];
		await rebuildAssetLifecycles(TENANT, { year: 2025, skipPricing: true });
		const scoped = state.statements.map((s) => ({ sql: s.sql, args: s.args }));

		expect(scoped).toEqual(full);
	});
});
