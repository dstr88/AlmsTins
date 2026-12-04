/**
 * The account's record of "Find my other addresses": one row per suggested address
 * (own_address_suggestions), with the rule and evidence that found it and what the user did with
 * it: suggested, added, dismissed, or refused at the plan's tin limit (the Vault notice reads
 * those). Tenant-scoped (src/lib/accountDeleteTables.ts, the row-level policy in
 * src/scripts/sql/20261204_own_address_suggestions.sql). Created lazily here and mirrored in
 * migrations-pg/0083_own_address_suggestions.sql; tests/ownAddresses/store.test.ts keeps the two
 * identical.
 */

import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import type { UtxoChain } from '@/lib/sync/utxoChain';
import type { OwnAddressSuggestion, StoredSuggestion, SuggestionStatus } from './types';

export const OWN_ADDRESS_SUGGESTIONS_DDL: readonly string[] = [
	`CREATE TABLE IF NOT EXISTS own_address_suggestions (
    id               TEXT PRIMARY KEY,
    tenant_id        TEXT NOT NULL,
    chain            TEXT NOT NULL,
    address          TEXT NOT NULL,
    found_from       TEXT NOT NULL,
    rule             TEXT NOT NULL,
    confidence       TEXT NOT NULL,
    evidence_json    TEXT NOT NULL,
    hop              INTEGER NOT NULL,
    balance_sats     BIGINT,
    funded_count     INTEGER,
    status           TEXT NOT NULL,
    notice_closed_at TEXT,
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL,
    UNIQUE (tenant_id, chain, address)
  )`,
	`CREATE INDEX IF NOT EXISTS own_address_suggestions_status ON own_address_suggestions (tenant_id, status)`,
];

let ensurePromise: Promise<void> | null = null;
export function ensureOwnAddressSuggestionsTable(): Promise<void> {
	if (!ensurePromise) {
		ensurePromise = (async () => {
			for (const sql of OWN_ADDRESS_SUGGESTIONS_DDL) await db.execute({ sql, args: [] });
		})().catch((err) => {
			ensurePromise = null;
			throw err;
		});
	}
	return ensurePromise;
}

const nowIso = () => new Date().toISOString();

/**
 * Writes the walk's finds. A row already there keeps its status (added, dismissed, limit_refused)
 * and gets the fresh evidence and balance; a new find is `suggested`.
 */
export async function upsertSuggestions(tenantId: string, foundFromWalletId: string, suggestions: OwnAddressSuggestion[]): Promise<void> {
	if (suggestions.length === 0) return;
	await ensureOwnAddressSuggestionsTable();
	const now = nowIso();
	for (const s of suggestions) {
		await db.execute({
			sql: `INSERT INTO own_address_suggestions
			        (id, tenant_id, chain, address, found_from, rule, confidence, evidence_json, hop, balance_sats, funded_count, status, created_at, updated_at)
			      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'suggested', ?, ?)
			      ON CONFLICT (tenant_id, chain, address) DO UPDATE SET
			        rule = excluded.rule, confidence = excluded.confidence, evidence_json = excluded.evidence_json,
			        hop = excluded.hop, balance_sats = excluded.balance_sats, funded_count = excluded.funded_count,
			        updated_at = excluded.updated_at`,
			args: [randomUUID(), tenantId, s.chain, s.address, foundFromWalletId, s.rule, s.confidence, JSON.stringify(s.evidence), s.hop, s.balanceSats, s.fundedCount, now, now],
		});
	}
}

function rowToStored(row: Record<string, unknown>): StoredSuggestion {
	let evidence = { txid: '', at: null as string | null, through: '' };
	try { evidence = { ...evidence, ...JSON.parse(String(row.evidence_json ?? '{}')) }; } catch { /* keep the empty evidence */ }
	return {
		address: String(row.address),
		chain: String(row.chain) as UtxoChain,
		rule: String(row.rule) as StoredSuggestion['rule'],
		confidence: String(row.confidence) as StoredSuggestion['confidence'],
		evidence,
		hop: Number(row.hop ?? 0),
		balanceSats: row.balance_sats == null ? null : Number(row.balance_sats),
		fundedCount: row.funded_count == null ? null : Number(row.funded_count),
		status: String(row.status) as SuggestionStatus,
		foundFromWalletId: String(row.found_from),
		noticeClosedAt: row.notice_closed_at == null ? null : String(row.notice_closed_at),
		updatedAt: String(row.updated_at ?? ''),
	};
}

/** The account's rows for one chain, newest first. */
export async function listSuggestions(tenantId: string, chain: UtxoChain): Promise<StoredSuggestion[]> {
	await ensureOwnAddressSuggestionsTable();
	const r = await db.execute({
		sql: `SELECT * FROM own_address_suggestions WHERE tenant_id = ? AND chain = ? ORDER BY updated_at DESC`,
		args: [tenantId, chain],
	});
	return (r.rows as Record<string, unknown>[]).map(rowToStored);
}

export async function getSuggestion(tenantId: string, chain: UtxoChain, address: string): Promise<StoredSuggestion | null> {
	await ensureOwnAddressSuggestionsTable();
	const r = await db.execute({
		sql: `SELECT * FROM own_address_suggestions WHERE tenant_id = ? AND chain = ? AND address = ? LIMIT 1`,
		args: [tenantId, chain, address],
	});
	const row = r.rows[0] as Record<string, unknown> | undefined;
	return row ? rowToStored(row) : null;
}

/** Sets a row's status. `limit_refused` and `suggested` reopen the Vault notice; the rest close it. */
export async function setSuggestionStatus(tenantId: string, chain: UtxoChain, address: string, status: SuggestionStatus): Promise<void> {
	await ensureOwnAddressSuggestionsTable();
	await db.execute({
		sql: `UPDATE own_address_suggestions SET status = ?, notice_closed_at = NULL, updated_at = ? WHERE tenant_id = ? AND chain = ? AND address = ?`,
		args: [status, nowIso(), tenantId, chain, address],
	});
}

export async function closeLimitNotices(tenantId: string): Promise<void> {
	await ensureOwnAddressSuggestionsTable();
	await db.execute({
		sql: `UPDATE own_address_suggestions SET notice_closed_at = ?, updated_at = ? WHERE tenant_id = ? AND status = 'limit_refused' AND notice_closed_at IS NULL`,
		args: [nowIso(), nowIso(), tenantId],
	});
}

export interface LimitNotice {
	count: number;
	/** The first refused address and the wallet it was found from, for the notice's link back. */
	address: string;
	chain: UtxoChain;
	foundFromWalletId: string;
}

/** The refused adds whose Vault notice is still open, or null. */
export async function openLimitNotice(tenantId: string): Promise<LimitNotice | null> {
	await ensureOwnAddressSuggestionsTable();
	const r = await db.execute({
		sql: `SELECT address, chain, found_from FROM own_address_suggestions
		      WHERE tenant_id = ? AND status = 'limit_refused' AND notice_closed_at IS NULL
		      ORDER BY updated_at DESC`,
		args: [tenantId],
	});
	const rows = r.rows as Record<string, unknown>[];
	if (rows.length === 0) return null;
	return { count: rows.length, address: String(rows[0].address), chain: String(rows[0].chain) as UtxoChain, foundFromWalletId: String(rows[0].found_from) };
}

/**
 * The addresses the account holds as its own (wallets and own-wallet labels) and the ones labeled
 * as an exchange, both in addressKey form. The same two sets autoClassify builds.
 */
export async function ownAndExchangeSets(tenantId: string): Promise<{ own: Set<string>; exchange: Set<string> }> {
	const { addressKey } = await import('./rules');
	const [wallets, labels] = await Promise.all([
		db.execute({ sql: `SELECT address FROM wallets WHERE tenant_id = ?`, args: [tenantId] }),
		db.execute({ sql: `SELECT address, category FROM address_labels WHERE tenant_id = ?`, args: [tenantId] }),
	]);
	const own = new Set<string>();
	const exchange = new Set<string>();
	for (const row of wallets.rows as Record<string, unknown>[]) {
		const a = String(row.address ?? '').trim();
		if (a) own.add(addressKey(a));
	}
	for (const row of labels.rows as Record<string, unknown>[]) {
		const a = String(row.address ?? '').trim();
		if (!a || a.startsWith('cex:')) continue;
		const c = String(row.category ?? '');
		if (c === 'own_wallet' || c === 'personal') own.add(addressKey(a));
		else if (c === 'exchange') exchange.add(addressKey(a));
	}
	return { own, exchange };
}
