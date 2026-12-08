/**
 * transaction_costs: one row per cost an exchange or a network charged (src/lib/costs/rules.ts
 * says what a cost is and what it does). The movement it belongs to is never changed; the cost
 * points at it (parent_type, parent_id), or at nothing when it stands on its own.
 *
 * A cost is found again by its fingerprint, so importing the same file twice stores it once.
 * Tenant-scoped: every statement here names tenant_id, the table is deleted with the account
 * (src/lib/accountDeleteTables.ts) and has a row-level policy
 * (src/scripts/sql/20261208_transaction_costs.sql). Created lazily here and mirrored in
 * migrations-pg/0086_transaction_costs.sql; tests/costs/store.test.ts keeps the two identical.
 */

import { createHash, randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import type { CostCharged, CostParentType, TransactionCost } from '@/lib/costs/rules';

export const TRANSACTION_COSTS_DDL: readonly string[] = [
	`CREATE TABLE IF NOT EXISTS transaction_costs (
    id              TEXT PRIMARY KEY,
    tenant_id       TEXT NOT NULL,
    source          TEXT NOT NULL,
    account_id      TEXT,
    import_batch_id TEXT,
    parent_type     TEXT,
    parent_id       TEXT,
    asset_symbol    TEXT NOT NULL,
    amount          DOUBLE PRECISION NOT NULL,
    timestamp_utc   TEXT NOT NULL,
    usd_value       DOUBLE PRECISION,
    usd_source      TEXT,
    charged         TEXT NOT NULL,
    reference       TEXT,
    kind            TEXT,
    fingerprint     TEXT NOT NULL,
    created_at      TEXT NOT NULL,
    UNIQUE (tenant_id, fingerprint)
  )`,
	`CREATE INDEX IF NOT EXISTS transaction_costs_parent ON transaction_costs (tenant_id, parent_id)`,
	`CREATE INDEX IF NOT EXISTS transaction_costs_account ON transaction_costs (tenant_id, account_id)`,
];

let ensurePromise: Promise<void> | null = null;
export function ensureTransactionCostsTable(): Promise<void> {
	if (!ensurePromise) {
		ensurePromise = (async () => {
			for (const sql of TRANSACTION_COSTS_DDL) await db.execute({ sql, args: [] });
		})().catch((err) => {
			ensurePromise = null;
			throw err;
		});
	}
	return ensurePromise;
}

/** A cost to store. The fingerprint is the hash of `fingerprintParts`. */
export interface NewTransactionCost {
	fingerprintParts: readonly string[];
	source: string;
	accountId: string | null;
	importBatchId: string | null;
	parentType: CostParentType | null;
	parentId: string | null;
	assetSymbol: string;
	amount: number;
	timestampUtc: string;
	usdValue: number | null;
	usdSource: string | null;
	charged: CostCharged;
	reference: string | null;
	kind: string | null;
}

export const costFingerprint = (parts: readonly string[]): string =>
	createHash('sha256').update(JSON.stringify(['cost', ...parts])).digest('hex');

const INSERT_SQL = `INSERT INTO transaction_costs
	(id, tenant_id, source, account_id, import_batch_id, parent_type, parent_id, asset_symbol, amount,
	 timestamp_utc, usd_value, usd_source, charged, reference, kind, fingerprint, created_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?,  ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (tenant_id, fingerprint) DO NOTHING`;

const INSERT_CHUNK = 100;

/**
 * Stores the costs it is given and returns how many were new. A cost already stored (same
 * fingerprint) is left exactly as it is.
 */
export async function insertTransactionCosts(tenantId: string, costs: readonly NewTransactionCost[]): Promise<number> {
	if (!tenantId) throw new Error('[costs] tenantId is required');
	const usable = costs.filter((c) => c.assetSymbol && Number.isFinite(c.amount) && c.amount > 0 && c.timestampUtc);
	if (!usable.length) return 0;
	await ensureTransactionCostsTable();
	const now = new Date().toISOString();
	let inserted = 0;
	for (let i = 0; i < usable.length; i += INSERT_CHUNK) {
		const stmts = usable.slice(i, i + INSERT_CHUNK).map((c) => ({
			sql: INSERT_SQL,
			args: [
				randomUUID(), tenantId, c.source, c.accountId, c.importBatchId, c.parentId ? c.parentType : null, c.parentId,
				c.assetSymbol.trim().toUpperCase(), c.amount, c.timestampUtc, c.usdValue, c.usdSource, c.charged, c.reference, c.kind,
				costFingerprint(c.fingerprintParts), now,
			] as Array<string | number | null>,
		}));
		const res = await db.batch(stmts, 'write');
		for (const r of res) if ((r.rowsAffected ?? 0) > 0) inserted += 1;
	}
	return inserted;
}

type Row = Record<string, unknown>;
const textOrNull = (v: unknown): string | null => (v == null || v === '' ? null : String(v));
const numOrNull = (v: unknown): number | null => {
	if (v == null || v === '') return null;
	const n = Number(v);
	return Number.isFinite(n) ? n : null;
};

export function toTransactionCost(r: Row): TransactionCost {
	const parentType = textOrNull(r.parent_type);
	return {
		id: String(r.id ?? ''),
		source: String(r.source ?? ''),
		accountId: textOrNull(r.account_id),
		parentType: parentType === 'import' || parentType === 'onchain' ? parentType : null,
		parentId: textOrNull(r.parent_id),
		assetSymbol: String(r.asset_symbol ?? '').toUpperCase(),
		amount: Math.abs(numOrNull(r.amount) ?? 0),
		timestampUtc: String(r.timestamp_utc ?? ''),
		usdValue: numOrNull(r.usd_value),
		usdSource: textOrNull(r.usd_source),
		charged: r.charged === 'included' ? 'included' : 'on_top',
		reference: textOrNull(r.reference),
		kind: textOrNull(r.kind),
	};
}

const SELECT_COLUMNS = `id, source, account_id, parent_type, parent_id, asset_symbol, amount, timestamp_utc,
	usd_value, usd_source, charged, reference, kind`;

/** Every cost of the tenant, or of one of its exchange accounts, oldest first. */
export async function loadTransactionCosts(tenantId: string, opts: { accountId?: string } = {}): Promise<TransactionCost[]> {
	await ensureTransactionCostsTable();
	const byAccount = opts.accountId !== undefined;
	const res = await db.execute({
		sql: `/* costs:list */ SELECT ${SELECT_COLUMNS}
		        FROM transaction_costs
		       WHERE tenant_id = ?${byAccount ? ' AND account_id = ?' : ''}
		       ORDER BY timestamp_utc ASC, id ASC`,
		args: byAccount ? [tenantId, opts.accountId as string] : [tenantId],
	});
	return ((res.rows ?? []) as Row[]).map(toTransactionCost).filter((c) => c.id && c.amount > 0);
}

/**
 * The same list for a reader that must not fail because of it (a page that shows balances): a
 * failure is logged and read as no costs.
 */
export async function loadTransactionCostsSafe(tenantId: string, opts: { accountId?: string } = {}): Promise<TransactionCost[]> {
	try {
		return await loadTransactionCosts(tenantId, opts);
	} catch (err) {
		console.error('[costs] could not read transaction costs', err instanceof Error ? err.message : String(err));
		return [];
	}
}

/** Removes an exchange account's costs: its movements are being deleted. */
export async function deleteAccountCosts(tenantId: string, accountId: string): Promise<void> {
	if (!tenantId || !accountId) return;
	await ensureTransactionCostsTable();
	await db.execute({ sql: `DELETE FROM transaction_costs WHERE tenant_id = ? AND account_id = ?`, args: [tenantId, accountId] });
}

/**
 * Removes the costs of one import batch: those the batch stored, and those charged for a movement
 * the batch stored (a later import of the same file may have added them).
 */
export async function deleteBatchCosts(tenantId: string, batchId: string, movementIds: readonly string[]): Promise<void> {
	if (!tenantId || !batchId) return;
	await ensureTransactionCostsTable();
	await db.execute({ sql: `DELETE FROM transaction_costs WHERE tenant_id = ? AND import_batch_id = ?`, args: [tenantId, batchId] });
	for (let i = 0; i < movementIds.length; i += 500) {
		const slice = movementIds.slice(i, i + 500);
		await db.execute({
			sql: `DELETE FROM transaction_costs WHERE tenant_id = ? AND parent_type = 'import' AND parent_id IN (${slice.map(() => '?').join(',')})`,
			args: [tenantId, ...slice],
		});
	}
}
