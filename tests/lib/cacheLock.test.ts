import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * The lock in src/lib/cacheLock.ts must actually exclude. Until Dec 2, 2026 it returned true to
 * every caller as long as an unexpired lock row existed, whoever had written it, so three
 * lifecycle rebuilds could run at once during one Sync Tins and orphan each other's events.
 *
 * Hermetic: the `cache` table is a Map that honours the three statements the lock sends (an
 * upsert that only takes over an expired row, a read-back, and a delete that matches the
 * holder's value). Every value is invented.
 */
type Row = { value_json: string; expires_at: number };

const state = vi.hoisted(() => ({
	table: new Map<string, { value_json: string; expires_at: number }>(),
	failNext: false,
}));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: { sql: string; args?: unknown[] }) => {
			if (state.failNext) {
				state.failNext = false;
				throw new Error('database away');
			}
			const sql = stmt.sql.replace(/\s+/g, ' ').trim();
			const args = stmt.args ?? [];
			if (/^INSERT INTO cache/i.test(sql)) {
				const [key, value, expiresAt, , now] = args as [string, string, number, number, number];
				const row = state.table.get(key);
				if (!row || row.expires_at <= now) state.table.set(key, { value_json: value, expires_at: expiresAt });
				return { rows: [], rowsAffected: row && row.expires_at > now ? 0 : 1 };
			}
			if (/^SELECT value_json FROM cache/i.test(sql)) {
				const row = state.table.get(args[0] as string);
				return { rows: row ? [{ value_json: row.value_json }] : [] };
			}
			if (/^DELETE FROM cache WHERE cache_key = \? AND value_json = \?/i.test(sql)) {
				const [key, value] = args as [string, string];
				const row = state.table.get(key);
				if (row && row.value_json === value) state.table.delete(key);
				return { rows: [], rowsAffected: row && row.value_json === value ? 1 : 0 };
			}
			throw new Error(`unexpected statement: ${sql}`);
		},
	},
}));

import { acquireLock, releaseLock, tryAcquireLock } from '../../src/lib/cacheLock';

const KEY = 'lock:lifecycle:rebuild:tenant-a';

beforeEach(() => {
	state.table.clear();
	state.failNext = false;
	vi.useRealTimers();
});

describe('acquireLock', () => {
	it('gives the lock to the first caller and refuses the second while the lease lives', async () => {
		const first = await acquireLock(KEY, 60);
		expect(first).not.toBeNull();
		expect(first?.key).toBe(KEY);

		const second = await acquireLock(KEY, 60);
		expect(second, 'a live lease held by someone else is refused').toBeNull();

		expect(await tryAcquireLock(KEY, 60)).toBe(false);
	});

	it('lets exactly one of two callers take over an expired lease', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-02T20:00:00Z'));
		const stale = await acquireLock(KEY, 60);
		expect(stale).not.toBeNull();

		vi.setSystemTime(new Date('2026-12-02T20:05:00Z'));
		const [a, b] = [await acquireLock(KEY, 60), await acquireLock(KEY, 60)];
		expect([a, b].filter(Boolean)).toHaveLength(1);
		expect(a?.token, 'the new holder has a token of its own').not.toBe(stale?.token);
	});

	it('answers null, never true, when the database is unreachable', async () => {
		state.failNext = true;
		expect(await acquireLock(KEY, 60)).toBeNull();
		expect(state.table.size).toBe(0);
	});

	it('keeps locks for different keys apart', async () => {
		expect(await acquireLock('lock:a', 60)).not.toBeNull();
		expect(await acquireLock('lock:b', 60)).not.toBeNull();
	});
});

describe('releaseLock', () => {
	it('frees the lock so the next caller gets it at once', async () => {
		const handle = await acquireLock(KEY, 60);
		expect(handle).not.toBeNull();
		await releaseLock(handle!);
		expect(state.table.has(KEY)).toBe(false);
		expect(await acquireLock(KEY, 60)).not.toBeNull();
	});

	it('leaves a lease that another caller took over after this one expired', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-02T20:00:00Z'));
		const old = await acquireLock(KEY, 60);

		vi.setSystemTime(new Date('2026-12-02T20:05:00Z'));
		const next = await acquireLock(KEY, 60);
		expect(next).not.toBeNull();

		await releaseLock(old!);
		const row = state.table.get(KEY) as Row | undefined;
		expect(row?.value_json, 'the new holder keeps its lease').toContain(next!.token);
	});

	it('swallows a database failure: the lease expires on its own', async () => {
		const handle = await acquireLock(KEY, 60);
		state.failNext = true;
		await expect(releaseLock(handle!)).resolves.toBeUndefined();
	});
});
