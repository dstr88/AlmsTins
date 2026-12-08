/**
 * POST /api/import/kraken
 *
 * Ingests a Kraken Ledger History CSV export.
 *
 * Kraken CSV columns (Ledger History):
 *   "txid","refid","time","type","subtype","aclass","asset","amount","fee","balance"
 *
 * Key normalisation steps:
 *  1. Strip vendor-prefixed asset symbols  (XXBT → BTC, XETH → ETH, ZUSD → USD)
 *  2. Pair trade rows by refid so the money side's value goes on the coin row. A trade paid in
 *     another currency keeps that currency and amount, and its US-dollar value is converted at
 *     the European Central Bank's rate for the day (src/lib/import/krakenFiat.ts). Importing a
 *     file again corrects rows an earlier import stored with the foreign amount as dollars
 *     (src/lib/import/server/krakenValueCorrection.ts).
 *  3. Derive direction from the amount sign (positive = in, negative = out)
 *  4. Map Kraken "type" to our internal kind string
 *  5. Store each row's fee as a transaction cost of its own (src/lib/costs/krakenCosts.ts). The
 *     movement's amount and value stay as the file wrote them. Importing a file again adds the
 *     costs of rows an earlier import stored without them, and never the same cost twice.
 */

import type { APIRoute } from 'astro';
import { createHash, randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { insertImportBatch, type ImportTxRow, type RawImportRow } from '@/lib/importRows';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { snapshotCexAccount } from '@/lib/cexSnapshot';
import { runTransferMatching } from '@/lib/transferMatcher';
import { autoClassifyOwnWalletTransfers } from '@/lib/autoClassify';
import { logActivity } from '@/lib/activityLog';
import { fiatLegsByRefid, isForeignLeg, nativeValue } from '@/lib/import/krakenFiat';
import { applyKrakenValues, type KrakenValue } from '@/lib/import/server/krakenValueCorrection';
import { getEcbRates } from '@/lib/fx/server/ecbDailyRates';
import { rebuildAssetLifecycles } from '@/lib/lifecycle';
import { hasForeignFee, isStoredKrakenRow, krakenCosts } from '@/lib/costs/krakenCosts';
import { storeKrakenCosts } from '@/lib/costs/server/krakenCostImport';

type CsvRow = Record<string, string>;

// ── CSV parser (identical to Coinbase — no preamble stripping needed) ─────────

const parseCsv = (input: string): CsvRow[] => {
	const rows: string[][] = [];
	let current: string[] = [];
	let field = '';
	let inQuotes = false;

	for (let i = 0; i < input.length; i++) {
		const char = input[i];
		const next = input[i + 1];

		if (char === '"') {
			if (inQuotes && next === '"') { field += '"'; i++; }
			else { inQuotes = !inQuotes; }
			continue;
		}
		if (char === ',' && !inQuotes) {
			current.push(field.trim()); field = ''; continue;
		}
		if ((char === '\n' || char === '\r') && !inQuotes) {
			if (char === '\r' && next === '\n') i++;
			current.push(field.trim()); field = '';
			if (current.length > 1 || current.some((v) => v !== '')) rows.push(current);
			current = []; continue;
		}
		field += char;
	}
	if (field.length || current.length) {
		current.push(field.trim());
		if (current.length > 1 || current.some((v) => v !== '')) rows.push(current);
	}

	if (!rows.length) return [];
	const headers = rows.shift() ?? [];
	return rows.map((row) => {
		const record: CsvRow = {};
		headers.forEach((h, i) => { record[h] = (row[i] ?? '').trim(); });
		return record;
	});
};

// ── Asset symbol normalisation ────────────────────────────────────────────────
// Kraken prefixes crypto with X (XXBT, XETH) and fiat with Z (ZUSD, ZEUR).
// Some newer assets have no prefix (SOL, DOT, USDC).

const KRAKEN_SYMBOL_MAP: Record<string, string> = {
	XXBT: 'BTC', XBT:  'BTC',
	XETH: 'ETH',
	XLTC: 'LTC',
	XXLM: 'XLM',
	XXRP: 'XRP',
	XZEC: 'ZEC',
	XXMR: 'XMR',
	XDAO: 'DAO',
	XICN: 'ICN',
	XMLN: 'MLN',
	XREP: 'REP',
	XREPV2: 'REPV2',
	ZUSD: 'USD',
	ZEUR: 'EUR',
	ZGBP: 'GBP',
	ZCAD: 'CAD',
	ZJPY: 'JPY',
	ZAUD: 'AUD',
};

const FIAT_SYMBOLS = new Set(['USD', 'EUR', 'GBP', 'CAD', 'JPY', 'AUD', 'CHF', 'SEK', 'NOK', 'DKK']);

function normalizeKrakenSymbol(raw: string): string {
	const upper = raw.trim().toUpperCase();
	if (KRAKEN_SYMBOL_MAP[upper]) return KRAKEN_SYMBOL_MAP[upper];
	// Generic X-prefix strip for unlisted coins (e.g. XETC → ETC)
	if (upper.startsWith('X') && upper.length <= 5 && upper.length > 1) return upper.slice(1);
	return upper;
}

function isFiat(symbol: string): boolean {
	return FIAT_SYMBOLS.has(symbol);
}

// ── Timestamp normalisation ───────────────────────────────────────────────────
// Kraken format: "2024-01-15 14:23:45" — no timezone (treat as UTC)

function normalizeTimestamp(raw: string): string {
	if (!raw) return '';
	// Replace space separator with T and append Z
	const iso = raw.replace(' ', 'T') + (raw.includes('T') || raw.includes('Z') ? '' : 'Z');
	const d = new Date(iso);
	return isNaN(d.getTime()) ? '' : d.toISOString();
}

// ── Number parsing ────────────────────────────────────────────────────────────

function parseNum(raw: string): number | null {
	if (!raw) return null;
	const n = Number(raw.replace(/[$,]/g, ''));
	return isFinite(n) ? n : null;
}

// ── Kind mapping ──────────────────────────────────────────────────────────────

function resolveKind(type: string, symbol: string): string {
	const t = type.toLowerCase().trim();
	if (t === 'staking')    return 'Staking Income';
	if (t === 'deposit')    return 'deposit';
	if (t === 'withdrawal') return 'withdrawal';
	if (t === 'trade')      return 'trade';
	if (t === 'transfer')   return 'transfer';
	if (t === 'spend')      return 'spend';
	if (t === 'receive')    return 'receive';
	if (t === 'margin')     return 'margin';
	if (t === 'rollover')   return 'rollover';
	if (t === 'settled')    return 'settled';
	if (t === 'adjustment') return 'adjustment';
	return t;
}

// ── Row hash ──────────────────────────────────────────────────────────────────

function buildRowHash(txid: string, refid: string, time: string, asset: string, amount: string): string {
	const payload = JSON.stringify(['kraken', txid, refid, time, asset, amount]);
	return createHash('sha256').update(payload).digest('hex');
}

function buildGroupId(symbol: string, dateStr: string): string {
	const payload = `kraken:${symbol}:${dateStr}`;
	return createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

// ── Main handler ──────────────────────────────────────────────────────────────

export const POST: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) {
		return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
	}
	const { tenantId } = session;

	const formData = await request.formData();
	const file = formData.get('file');
	const accountIdRaw = formData.get('accountId');

	if (!(file instanceof File)) {
		return new Response(JSON.stringify({ error: 'Missing file upload.' }), { status: 400 });
	}

	// ── Resolve exchange account ──────────────────────────────────────────────

	const accountId = typeof accountIdRaw === 'string' ? accountIdRaw.trim() : '';
	let resolvedAccountId = '';

	if (accountId) {
		const res = await db.execute({
			sql: `SELECT id FROM exchange_accounts WHERE id = ? AND tenant_id = ? AND source = 'kraken' LIMIT 1`,
			args: [accountId, tenantId],
		});
		if (res.rows?.length) resolvedAccountId = accountId;
	}

	if (!resolvedAccountId) {
		const existing = await db.execute({
			sql: `SELECT id FROM exchange_accounts WHERE tenant_id = ? AND source = 'kraken' ORDER BY created_at ASC LIMIT 1`,
			args: [tenantId],
		});
		const existingId = String(existing.rows?.[0]?.id ?? '');
		if (existingId) {
			resolvedAccountId = existingId;
		} else {
			const newId = randomUUID();
			await db.execute({
				sql: `INSERT INTO exchange_accounts (id, tenant_id, source, name) VALUES (?, ?, 'kraken', 'Account #1')`,
				args: [newId, tenantId],
			});
			resolvedAccountId = newId;
		}
	}

	// Migrate any orphaned rows to this account
	await db.execute({
		sql: `UPDATE import_transactions SET account_id = ? WHERE tenant_id = ? AND source = 'kraken' AND account_id IS NULL`,
		args: [resolvedAccountId, tenantId],
	});
	await db.execute({
		sql: `UPDATE import_raw_rows SET account_id = ? WHERE tenant_id = ? AND source = 'kraken' AND account_id IS NULL`,
		args: [resolvedAccountId, tenantId],
	});

	// ── Parse CSV ─────────────────────────────────────────────────────────────

	const content = await file.text();
	const csvRows = parseCsv(content);

	if (!csvRows.length) {
		return new Response(JSON.stringify({ error: 'No rows found in CSV.' }), { status: 400 });
	}

	// Validate we have the right CSV format
	const firstRow = csvRows[0];
	const hasKrakenHeaders =
		'txid' in firstRow || 'refid' in firstRow || 'type' in firstRow;
	if (!hasKrakenHeaders) {
		return new Response(
			JSON.stringify({
				error: 'This does not look like a Kraken Ledger CSV. Please export from Account → History → Ledgers and try again.',
			}),
			{ status: 400 },
		);
	}

	// ── First pass: collect all rows and group by refid ──────────────────────
	// We do this so trade pairs (coin side + money side) can cross-reference the
	// money side's value and attach it to the coin row.

	type ParsedRow = {
		txid:      string;
		refid:     string;
		time:      string;
		type:      string;
		asset:     string;     // raw Kraken symbol
		symbol:    string;     // normalised (BTC, ETH, …)
		amount:    number | null;
		fee:       number | null;
		rawRow:    CsvRow;
	};

	const parsed: ParsedRow[] = [];
	for (const row of csvRows) {
		const time = normalizeTimestamp(row['time'] || row['Time'] || '');
		if (!time) continue;

		const rawAsset = row['asset'] || row['Asset'] || '';
		const symbol   = normalizeKrakenSymbol(rawAsset);
		const amount   = parseNum(row['amount'] || row['Amount'] || '');
		const fee      = parseNum(row['fee']    || row['Fee']    || '');
		const txid     = row['txid']  || row['Txid']  || '';
		const refid    = row['refid'] || row['Refid'] || '';
		const type     = row['type']  || row['Type']  || '';

		parsed.push({ txid, refid, time, type, asset: rawAsset, symbol, amount, fee, rawRow: row });
	}

	// refid → the money side of each trade (its currency and absolute amount)
	const fiatLegs = fiatLegsByRefid(parsed, isFiat);

	// The day's exchange rates, read only when the file has a trade paid in another currency.
	// Null when they cannot be read: those rows are then stored without a dollar value.
	const hasForeignTrade = parsed.some((r) => !isFiat(r.symbol) && isForeignLeg(fiatLegs.get(r.refid)));
	// A fee paid in another currency needs the same rates.
	const rates = hasForeignTrade || hasForeignFee(parsed, isFiat) ? await getEcbRates() : null;

	// ── Second pass: build DB statements ─────────────────────────────────────

	const rawRows: RawImportRow[] = [];
	const txRows:  ImportTxRow[] = [];
	const foreignValues: KrakenValue[] = []; // coin rows whose money side is not in dollars, in txRows order
	const foreignIndex: number[] = [];
	const batchId = randomUUID();
	const rowHashOf = new Map<ParsedRow, string>(); // each stored movement's row_hash, for its costs

	for (const r of parsed) {
		// Skip fiat-only rows (USD deposits/withdrawals are not crypto events) and empty or
		// zero-amount rows. A fee on a skipped row is still stored, as a cost (below).
		if (!isStoredKrakenRow(r, isFiat) || r.amount === null) continue;

		const direction: 'in' | 'out' = r.amount > 0 ? 'in' : 'out';
		const absAmount = Math.abs(r.amount);

		const kind     = resolveKind(r.type, r.symbol);
		const rowHash  = buildRowHash(r.txid, r.refid, r.time, r.asset, String(r.amount ?? ''));
		rowHashOf.set(r, rowHash);
		const datePart = r.time.slice(0, 10);

		// The value from the trade's money side; none for staking, deposits and coin-for-coin trades.
		const leg   = r.refid ? fiatLegs.get(r.refid) : undefined;
		const value = nativeValue(leg, datePart, rates);
		if (isForeignLeg(leg)) {
			foreignValues.push({ rowHash, value });
			foreignIndex.push(txRows.length);
		}
		const groupId  = buildGroupId(r.symbol, datePart);

		rawRows.push({ rowJson: JSON.stringify(r.rawRow), rowHash });
		txRows.push({
			timestampUtc:   r.time,
			description:    r.type || null,
			currency:       r.symbol,
			amount:         direction === 'out' ? -absAmount : absAmount,  // signed
			toCurrency:     null,
			toAmount:       null,
			nativeCurrency: value.nativeCurrency,
			nativeAmount:   value.nativeAmount,
			nativeUsd:      value.nativeUsd,
			kind,
			txHash:         r.txid || null,   // Kraken txid serves as tx hash
			direction,
			assetSymbol:    r.symbol,
			groupId,
			rowHash,
		});
	}

	// ── Store (src/lib/importRows.ts) ─────────────────────────────────────────

	const { inserted, insertedRaw, insertedNormalized } = await insertImportBatch({
		tenantId, accountId: resolvedAccountId, source: 'kraken', batchId, rawRows, rows: txRows,
	});

	const skippedDuplicates = rawRows.length - insertedRaw;

	// Trades paid in another currency: record how new rows were priced, and correct rows an
	// earlier import of this file stored with the foreign amount as dollars.
	const correctedRows = await applyKrakenValues(
		tenantId,
		resolvedAccountId,
		foreignValues.filter((_, i) => inserted[foreignIndex[i]]),
		foreignValues.filter((_, i) => !inserted[foreignIndex[i]]),
	);
	// The fees: one cost per fee, tied to the movement it was charged for. Rows stored by an
	// earlier import get theirs now; a cost already stored is not stored again.
	const { costs, negativeFees } = krakenCosts(parsed, { isFiat, fiatLegs, rates });
	const costsAdded = await storeKrakenCosts({
		tenantId, accountId: resolvedAccountId, batchId, costs, rowHashOf,
	});
	if (negativeFees > 0) console.warn('[import:kraken] fees below zero left out', { count: negativeFees });

	// Cost basis was built from the wrong values, or without these costs: build it again.
	if (correctedRows > 0 || costsAdded > 0) void rebuildAssetLifecycles(tenantId);

	void snapshotCexAccount(tenantId, resolvedAccountId, 'kraken', 'Kraken');
	void runTransferMatching(tenantId, resolvedAccountId);
	void autoClassifyOwnWalletTransfers(tenantId);
	logActivity(
		tenantId,
		'import',
		`${insertedNormalized} imported, ${skippedDuplicates} skipped${correctedRows ? `, ${correctedRows} corrected` : ''}${costsAdded ? `, ${costsAdded} costs` : ''}`,
		{ inserted: insertedNormalized, skipped: skippedDuplicates, ...(correctedRows ? { corrected: correctedRows } : {}), ...(costsAdded ? { costs: costsAdded } : {}) },
		{ source: 'kraken' },
	);

	return new Response(
		JSON.stringify({
			batchId,
			accountId: resolvedAccountId,
			insertedRaw,
			insertedNormalized,
			skippedDuplicates,
			// Present only when an earlier import's rows were corrected (see krakenValueCorrection.ts).
			...(correctedRows ? { correctedRows } : {}),
			// Present only when this import stored fees as costs (src/lib/costs/krakenCosts.ts).
			...(costsAdded ? { costsAdded } : {}),
		}),
		{ status: 200, headers: { 'Content-Type': 'application/json' } },
	);
};
