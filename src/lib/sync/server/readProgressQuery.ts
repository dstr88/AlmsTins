/**
 * The facts behind src/lib/sync/readProgress.ts, for one account: its wallets, each one's first
 * record and how far its history has been read. Server only.
 *
 * Read through, per wallet: the earliest over its chains of read_through_at, or last_run_at when a
 * sync left read_through_at empty (the EVM, Solana and Sui syncs always read to the present). A
 * wallet with no sync row falls back to its newest balance snapshot, the time an older Bitcoin,
 * Litecoin, Tron or XPR sync ran. First record: the wallet's oldest imported or on-chain row, or
 * the day it was added.
 *
 * Counted wallets: on-chain wallets the syncs read. A manual ('custom') wallet and an exchange
 * account's mirror wallet (`cex:` address) have no chain to read, so they are left out.
 */

import { db } from '@/lib/db';
import { syncRunAtSql, parseSyncRunAt } from '@/lib/sync/syncRunAt';
import { ensureReadThroughColumn } from '@/lib/sync/server/readThroughColumn';
import type { WalletReadInput } from '@/lib/sync/readProgress';

const ms = (v: unknown): number | null => {
	if (v == null || v === '') return null;
	const n = parseSyncRunAt(v);
	return Number.isFinite(n) ? n : null;
};

export async function walletReadInputs(tenantId: string): Promise<WalletReadInput[]> {
	await ensureReadThroughColumn().catch(() => {});
	const result = await db.execute({
		sql: `SELECT w.id, w.label, w.address, w.created_at,
		             (SELECT MIN(${syncRunAtSql('COALESCE(s.read_through_at, s.last_run_at)')})
		                FROM wallet_sync_state s
		               WHERE s.wallet_id = w.id AND s.tenant_id = w.tenant_id) AS read_through,
		             (SELECT MAX(ws.captured_at) FROM wallet_snapshots ws
		               WHERE ws.wallet_id = w.id AND ws.tenant_id = w.tenant_id) AS last_snapshot,
		             (SELECT MIN(CAST(it.timestamp_utc AS TEXT)) FROM import_transactions it
		               WHERE it.wallet_id = w.id AND it.tenant_id = w.tenant_id) AS first_import,
		             (SELECT MIN(CAST(t.timestamp AS TEXT)) FROM transactions t
		               WHERE t.wallet_id = w.id AND t.tenant_id = w.tenant_id) AS first_onchain
		        FROM wallets w
		       WHERE w.tenant_id = ?
		         AND (w.wallet_type = 'onchain' OR w.wallet_type IS NULL)
		         AND w.address NOT LIKE 'cex:%'
		         AND w.address NOT LIKE 'custom\\_%'
		       ORDER BY w.created_at`,
		args: [tenantId],
	});
	return (result.rows as Array<Record<string, unknown>>).map((r) => {
		const firsts = [ms(r.first_import), ms(r.first_onchain)].filter((n): n is number => n !== null);
		const added = ms(r.created_at);
		return {
			id: String(r.id ?? ''),
			name: String(r.label || r.address || r.id || ''),
			firstMs: firsts.length ? Math.min(...firsts) : added,
			readThroughMs: ms(r.read_through) ?? ms(r.last_snapshot),
		};
	});
}
