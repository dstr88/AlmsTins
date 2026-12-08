/**
 * Stores the costs the Kraken import read from a file (src/lib/costs/krakenCosts.ts).
 *
 * A cost names its movement by the ledger row; the stored movement is found by that row's
 * row_hash, whether this import stored it or an earlier one did. A cost with no movement of its
 * own is filed under the import batch of the file's stored rows, so deleting that batch removes
 * it too. Never throws: a failure is logged and the import still succeeds, and importing the file
 * again stores what is missing.
 */

import { db } from '@/lib/db';
import type { KrakenCostDraft, KrakenLedgerRow } from '@/lib/costs/krakenCosts';
import { insertTransactionCosts, type NewTransactionCost } from '@/lib/costs/server/store';

const LOOKUP_CHUNK = 500;

type StoredRow = { id: string; batchId: string | null };

async function storedRowsByHash(tenantId: string, accountId: string, hashes: readonly string[]): Promise<Map<string, StoredRow>> {
	const out = new Map<string, StoredRow>();
	for (let i = 0; i < hashes.length; i += LOOKUP_CHUNK) {
		const slice = hashes.slice(i, i + LOOKUP_CHUNK);
		const res = await db.execute({
			sql: `/* costs:kraken-parents */ SELECT id, row_hash, import_batch_id
			        FROM import_transactions
			       WHERE tenant_id = ? AND source = 'kraken' AND account_id = ?
			         AND row_hash IN (${slice.map(() => '?').join(',')})`,
			args: [tenantId, accountId, ...slice],
		});
		for (const r of (res.rows ?? []) as Array<Record<string, unknown>>) {
			const hash = String(r.row_hash ?? '');
			if (hash) out.set(hash, { id: String(r.id ?? ''), batchId: r.import_batch_id == null ? null : String(r.import_batch_id) });
		}
	}
	return out;
}

export async function storeKrakenCosts<R extends KrakenLedgerRow>(input: {
	tenantId: string;
	accountId: string;
	batchId: string;
	costs: readonly KrakenCostDraft<R>[];
	/** Each stored movement's row_hash, by its ledger row. */
	rowHashOf: ReadonlyMap<R, string>;
}): Promise<number> {
	const { tenantId, accountId, batchId, costs, rowHashOf } = input;
	if (!costs.length) return 0;
	try {
		const stored = await storedRowsByHash(tenantId, accountId, [...new Set(rowHashOf.values())]);
		// The batch the file's movements are stored under: the same file imported again finds the first import's.
		const fileBatch = [...stored.values()].find((r) => r.batchId)?.batchId ?? batchId;

		const rows: NewTransactionCost[] = costs.flatMap((c) => {
			const hash = c.parent ? rowHashOf.get(c.parent) : undefined;
			const parent = hash ? stored.get(hash) : undefined;
			// Its movement should be stored and is not: leave the cost out, so a later import of the
			// file stores it with its movement rather than without one for good.
			if (c.parent && !parent?.id) return [];
			return [{
				fingerprintParts: c.fingerprintParts,
				source: 'kraken',
				accountId,
				importBatchId: parent?.batchId ?? fileBatch,
				parentType: parent?.id ? 'import' : null,
				parentId: parent?.id || null,
				assetSymbol: c.assetSymbol,
				amount: c.amount,
				timestampUtc: c.timestampUtc,
				usdValue: c.usdValue,
				usdSource: c.usdSource,
				charged: c.charged,
				reference: c.reference,
				kind: c.kind,
			}];
		});
		return await insertTransactionCosts(tenantId, rows);
	} catch (err) {
		console.error('[import:kraken] costs not stored', err instanceof Error ? err.message : String(err));
		return 0;
	}
}
