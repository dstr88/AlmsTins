/**
 * The warnings as a page shows them, for every wallet of one account: the stored checks plus what
 * the wallet held when its balance was last read. Reads the database only; no outside service.
 */

import { db } from '@/lib/db';
import { DEMO_TENANT_ID } from '@/lib/demo';
import { isEvmAddress } from '@/lib/addressFormats';
import { EMPTY_RISK_STATE, isUtxoAddress, viewOf, type WalletRiskView } from '../rules';
import { loadRiskStates } from './store';
import { demoRiskState } from '@/lib/demoAddressBook';

/** Almstins has risk checks for these networks; the others are told so instead of being left blank. */
export const hasRiskChecks = (address: string): boolean => isEvmAddress(address) || isUtxoAddress(address);

/** Dollars at each wallet when its newest balance on each chain was read. */
export async function fundsByWallet(tenantId?: string): Promise<Map<string, number>> {
	const res = await db.execute({
		sql: `SELECT wallet_id, SUM(totals_usd) AS usd
		        FROM (SELECT DISTINCT ON (wallet_id, chain) wallet_id, chain, totals_usd
		                FROM wallet_snapshots
		               ${tenantId ? 'WHERE tenant_id = ?' : ''}
		               ORDER BY wallet_id, chain, captured_at DESC) newest
		       GROUP BY wallet_id`,
		args: tenantId ? [tenantId] : [],
	});
	return new Map((res.rows as Record<string, unknown>[]).map((r) => [String(r.wallet_id), Number(r.usd ?? 0)]));
}

export async function loadWalletRisks(tenantId: string): Promise<WalletRiskView[]> {
	// The demo reads sample results for its own wallets (src/lib/demoAddressBook.ts), never the chain.
	const demo = tenantId === DEMO_TENANT_ID;
	const [wallets, states, funds] = await Promise.all([
		db.execute({
			sql: `SELECT id, address, label FROM wallets
			       WHERE tenant_id = ? AND (wallet_type = 'onchain' OR wallet_type IS NULL)
			         AND address NOT LIKE 'cex:%' AND address NOT LIKE 'custom\\_%'
			       ORDER BY created_at ASC`,
			args: [tenantId],
		}),
		demo ? new Map() : loadRiskStates(tenantId),
		fundsByWallet(tenantId),
	]);
	return (wallets.rows as Record<string, unknown>[])
		.map((r) => ({ id: String(r.id), address: String(r.address ?? ''), label: r.label ? String(r.label) : null }))
		.filter((w) => hasRiskChecks(w.address))
		.map((w) => viewOf(w, (demo ? demoRiskState(w.address) : states.get(w.id)) ?? EMPTY_RISK_STATE, funds.get(w.id) ?? null));
}

/** For a page that must still draw when this can't be read: null, and the page says so. */
export async function loadWalletRisksOrNull(tenantId: string): Promise<WalletRiskView[] | null> {
	try {
		return await loadWalletRisks(tenantId);
	} catch (err) {
		console.error('[wallet-risks] load:', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
		return null;
	}
}
