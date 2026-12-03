import { db } from '@/lib/db';

/**
 * A simple distributed-ish lock in the `cache` table (the one database the app already has).
 * Prevents dogpiling: only one caller refreshes per lock window, and only one lifecycle rebuild
 * runs at a time for a tenant.
 *
 * The lock row's value carries a random token. A caller holds the lock only when the row it
 * reads back carries ITS token. Until Dec 2, 2026 the old version returned true to every caller
 * as long as an unexpired row existed, whoever had written it, so the lock never excluded anyone:
 * three lifecycle rebuilds could start during one Sync Tins and overwrite each other's groups,
 * which left 4,211 of 5,211 events pointing at groups that no longer existed.
 */

export type LockHandle = { key: string; token: string; expiresAt: number };

function lockValue(token: string): string {
	return JSON.stringify({ lock: true, token });
}

/**
 * Takes the lock when no one holds it, or when the holder's lease has expired. Returns the
 * handle to release with, or null when another caller holds an unexpired lease.
 */
export async function acquireLock(lockKey: string, ttlSeconds: number): Promise<LockHandle | null> {
	const now = Date.now();
	const expiresAt = now + ttlSeconds * 1000;
	const token = globalThis.crypto.randomUUID();
	const value = lockValue(token);

	try {
		// One statement for both cases: insert when absent, take over when expired. A live
		// lease held by someone else is left exactly as it is.
		await db.execute({
			sql: `INSERT INTO cache (cache_key, value_json, expires_at, updated_at)
			      VALUES (?, ?, ?, ?)
			      ON CONFLICT(cache_key) DO UPDATE SET
			        value_json = excluded.value_json,
			        expires_at = excluded.expires_at,
			        updated_at = excluded.updated_at
			      WHERE cache.expires_at IS NULL OR cache.expires_at <= ?`,
			args: [lockKey, value, expiresAt, now, now],
		});

		// Whoever's token is in the row holds the lock.
		const res = await db.execute({
			sql: `SELECT value_json FROM cache WHERE cache_key = ? LIMIT 1`,
			args: [lockKey],
		});
		const row = res.rows?.[0] as { value_json?: unknown } | undefined;
		const stored = typeof row?.value_json === 'string' ? row.value_json : JSON.stringify(row?.value_json ?? null);
		return stored === value ? { key: lockKey, token, expiresAt } : null;
	} catch {
		return null;
	}
}

/**
 * Frees the lock, but only if this handle still holds it: a lease that expired and was taken
 * over by someone else is left to its new holder.
 */
export async function releaseLock(handle: LockHandle): Promise<void> {
	try {
		await db.execute({
			sql: `DELETE FROM cache WHERE cache_key = ? AND value_json = ?`,
			args: [handle.key, lockValue(handle.token)],
		});
	} catch {
		// The lease expires on its own; a failed release costs at most one TTL.
	}
}

/**
 * Returns true if the lock was acquired, false if someone else holds it. Callers that never
 * release rely on the TTL to free the lock; use acquireLock/releaseLock to free it sooner.
 */
export async function tryAcquireLock(lockKey: string, ttlSeconds: number): Promise<boolean> {
	return (await acquireLock(lockKey, ttlSeconds)) !== null;
}
