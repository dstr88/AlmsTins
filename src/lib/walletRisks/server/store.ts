/**
 * wallet_risk_checks: one row per wallet, with the last result of each check (../rules.ts), the
 * answer to the old-wallet question, and which red risks an email already went out for. Kept per
 * account, removed with the wallet and with the account (src/lib/accountDeleteTables.ts), with a
 * row-level policy (src/scripts/sql/20261217_wallet_risk_checks.sql). Created lazily here and
 * mirrored in migrations-pg/0092_wallet_risk_checks.sql; tests/walletRisks/store.test.ts keeps the
 * two identical.
 *
 * Each part has its own columns and its own write, so the Bitcoin sync, the approvals check and an
 * answer given on the page never undo each other.
 */

import { db } from '@/lib/db';
import { DEMO_TENANT_ID } from '@/lib/demo';
import type { ApprovalsReport } from '@/lib/approvals/types';
import { approvalsFromReport, delegationsFromReport, EMPTY_RISK_STATE, type BrowserAnswer, type DelegationFact, type PerChain, type RiskState } from '../rules';

export const WALLET_RISK_CHECKS_DDL: readonly string[] = [
	`CREATE TABLE IF NOT EXISTS wallet_risk_checks (
    wallet_id        TEXT PRIMARY KEY,
    tenant_id        TEXT NOT NULL,
    delegations_json TEXT,
    delegations_at   TEXT,
    approvals_json   TEXT,
    approvals_at     TEXT,
    key_spent        INTEGER,
    balance_sats     BIGINT,
    key_at           TEXT,
    first_used_at    TEXT,
    browser_answer   TEXT,
    browser_at       TEXT,
    told_json        TEXT,
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL
  )`,
	`CREATE INDEX IF NOT EXISTS wallet_risk_checks_tenant ON wallet_risk_checks (tenant_id)`,
];

let ensurePromise: Promise<void> | null = null;
export function ensureWalletRiskTable(): Promise<void> {
	if (!ensurePromise) {
		ensurePromise = (async () => {
			for (const sql of WALLET_RISK_CHECKS_DDL) await db.execute({ sql, args: [] });
		})().catch((err) => {
			ensurePromise = null;
			throw err;
		});
	}
	return ensurePromise;
}

type Columns = Partial<Record<
	'delegations_json' | 'delegations_at' | 'approvals_json' | 'approvals_at' | 'key_spent' | 'balance_sats' | 'key_at' | 'browser_answer' | 'browser_at' | 'told_json',
	string | number | null
>>;

/** Writes these columns of the wallet's row and leaves the others alone. Never for the demo account. */
async function write(tenantId: string, walletId: string, columns: Columns): Promise<void> {
	if (tenantId === DEMO_TENANT_ID) return;
	await ensureWalletRiskTable();
	const names = Object.keys(columns) as (keyof Columns)[];
	const now = new Date().toISOString();
	await db.execute({
		sql: `INSERT INTO wallet_risk_checks (wallet_id, tenant_id, ${names.join(', ')}, created_at, updated_at)
		      VALUES (?, ?, ${names.map(() => '?').join(', ')}, ?, ?)
		      ON CONFLICT (wallet_id) DO UPDATE SET ${names.map((n) => `${n} = excluded.${n}`).join(', ')}, updated_at = excluded.updated_at
		      WHERE wallet_risk_checks.tenant_id = excluded.tenant_id`,
		args: [walletId, tenantId, ...names.map((n) => columns[n] ?? null), now, now],
	});
}

// ── Reading ───────────────────────────────────────────────────────────────────

function parsed<T>(value: unknown, fallback: T): T {
	if (typeof value !== 'string' || !value) return fallback;
	try {
		return (JSON.parse(value) as T) ?? fallback;
	} catch {
		return fallback;
	}
}
const text = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export function stateFromRow(row: Record<string, unknown> | undefined): RiskState {
	if (!row) return EMPTY_RISK_STATE;
	const keyAt = text(row.key_at);
	const told = parsed<unknown>(row.told_json, []);
	return {
		delegations: parsed(row.delegations_json, {}),
		delegationsAt: text(row.delegations_at),
		approvals: parsed(row.approvals_json, {}),
		approvalsAt: text(row.approvals_at),
		key: keyAt ? { at: keyAt, spent: Number(row.key_spent) === 1, balanceSats: Number(row.balance_sats ?? 0) } : null,
		firstUsedAt: text(row.first_used_at),
		browser: row.browser_answer === 'yes' || row.browser_answer === 'no' ? row.browser_answer : null,
		told: Array.isArray(told) ? told.map(String) : [],
	};
}

/** The stored state of each wallet that has one, for one account or (the scheduled check) all of them. */
export async function loadRiskStates(tenantId?: string): Promise<Map<string, RiskState>> {
	await ensureWalletRiskTable();
	const res = await db.execute({
		sql: `SELECT * FROM wallet_risk_checks${tenantId ? ' WHERE tenant_id = ?' : ''}`,
		args: tenantId ? [tenantId] : [],
	});
	return new Map((res.rows as Record<string, unknown>[]).map((r) => [String(r.wallet_id), stateFromRow(r)]));
}

export async function loadRiskState(tenantId: string, walletId: string): Promise<RiskState> {
	await ensureWalletRiskTable();
	const res = await db.execute({ sql: 'SELECT * FROM wallet_risk_checks WHERE wallet_id = ? AND tenant_id = ?', args: [walletId, tenantId] });
	return stateFromRow(res.rows[0] as Record<string, unknown> | undefined);
}

// ── Writing ───────────────────────────────────────────────────────────────────

export async function saveDelegations(tenantId: string, walletId: string, at: string, facts: PerChain<DelegationFact>): Promise<void> {
	await write(tenantId, walletId, { delegations_json: JSON.stringify(facts), delegations_at: at });
}

/** A finished approvals report, from the button, the scheduled check or the monthly check-up. */
export async function saveApprovalsReport(tenantId: string, walletId: string, report: ApprovalsReport): Promise<void> {
	const before = await loadRiskState(tenantId, walletId);
	await write(tenantId, walletId, {
		delegations_json: JSON.stringify(delegationsFromReport(report, before.delegations)),
		delegations_at: report.checkedAt,
		approvals_json: JSON.stringify(approvalsFromReport(report, before.approvals)),
		approvals_at: report.checkedAt,
	});
}

/** What a Bitcoin or Litecoin address's own balance read said. Nothing extra is looked up. */
export async function saveUtxoKey(tenantId: string, walletId: string, fact: { spent: boolean; balanceSats: number }): Promise<void> {
	await write(tenantId, walletId, { key_spent: fact.spent ? 1 : 0, balance_sats: Math.round(fact.balanceSats), key_at: new Date().toISOString() });
}

/** The oldest transaction a history read reached. A read that stopped early can't move the date later. */
export async function saveFirstUsed(tenantId: string, walletId: string, firstUsedAt: string): Promise<void> {
	if (tenantId === DEMO_TENANT_ID) return;
	await ensureWalletRiskTable();
	const now = new Date().toISOString();
	await db.execute({
		sql: `INSERT INTO wallet_risk_checks (wallet_id, tenant_id, first_used_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
		      ON CONFLICT (wallet_id) DO UPDATE SET first_used_at = excluded.first_used_at, updated_at = excluded.updated_at
		      WHERE wallet_risk_checks.tenant_id = excluded.tenant_id
		        AND (wallet_risk_checks.first_used_at IS NULL OR excluded.first_used_at < wallet_risk_checks.first_used_at)`,
		args: [walletId, tenantId, firstUsedAt, now, now],
	});
}

/** "Was this wallet made on a website or in a browser?" Null takes the answer back. */
export async function saveBrowserAnswer(tenantId: string, walletId: string, answer: BrowserAnswer | null): Promise<void> {
	await write(tenantId, walletId, { browser_answer: answer, browser_at: answer ? new Date().toISOString() : null });
}

export async function saveTold(tenantId: string, walletId: string, told: readonly string[]): Promise<void> {
	await write(tenantId, walletId, { told_json: JSON.stringify(told) });
}

/** Goes with the wallet. */
export async function deleteRiskCheck(tenantId: string, walletId: string): Promise<void> {
	await ensureWalletRiskTable();
	await db.execute({ sql: 'DELETE FROM wallet_risk_checks WHERE wallet_id = ? AND tenant_id = ?', args: [walletId, tenantId] });
}

/** For a caller whose own work must not fail over this: logged without the address. */
export async function keepRiskFact(what: string, save: () => Promise<void>): Promise<void> {
	try {
		await save();
	} catch (err) {
		console.warn(`[wallet-risks] ${what} not saved:`, err instanceof Error ? err.message.slice(0, 120) : 'unknown');
	}
}
