/**
 * The facts behind src/lib/sync/balanceCheck.ts, for one account: per wallet, the sum of its stored
 * history per asset and its latest balance snapshot, for the chains whose history is stored per
 * wallet. Server only.
 */

import { db } from '@/lib/db';
import { BALANCE_CHECK_SOURCES, compareBalances, snapshotAmounts, type BalanceCheck } from '@/lib/sync/balanceCheck';

export async function walletBalanceChecks(tenantId: string): Promise<Record<string, BalanceCheck>> {
	const placeholders = BALANCE_CHECK_SOURCES.map(() => '?').join(', ');
	const [sums, snaps] = await Promise.all([
		db.execute({
			sql: `SELECT wallet_id, source, asset_symbol, SUM(CAST(amount AS DOUBLE PRECISION)) AS total
			        FROM import_transactions
			       WHERE tenant_id = ? AND wallet_id IS NOT NULL AND source IN (${placeholders})
			       GROUP BY wallet_id, source, asset_symbol`,
			args: [tenantId, ...BALANCE_CHECK_SOURCES],
		}),
		db.execute({
			sql: `SELECT DISTINCT ON (wallet_id, chain) wallet_id, chain, payload_json
			        FROM wallet_snapshots
			       WHERE tenant_id = ? AND chain IN (${placeholders})
			       ORDER BY wallet_id, chain, captured_at DESC`,
			args: [tenantId, ...BALANCE_CHECK_SOURCES],
		}),
	]);
	const history = new Map<string, Map<string, number>>();
	for (const r of sums.rows as Array<Record<string, unknown>>) {
		const key = `${r.wallet_id}|${r.source}`;
		const m = history.get(key) ?? new Map<string, number>();
		m.set(String(r.asset_symbol ?? ''), Number(r.total ?? 0));
		history.set(key, m);
	}
	const out: Record<string, BalanceCheck> = {};
	for (const r of snaps.rows as Array<Record<string, unknown>>) {
		const chain = String(r.chain ?? '');
		const h = history.get(`${r.wallet_id}|${chain}`);
		if (!h) continue;
		out[String(r.wallet_id)] = compareBalances(chain, h, snapshotAmounts(r.payload_json));
	}
	return out;
}
