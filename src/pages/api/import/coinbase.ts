/**
 * POST /api/import/coinbase — imports a Coinbase transaction history CSV.
 *
 * Every row carries a value in the account's own currency. A dollar file is stored as it always
 * was. A file in another currency keeps that currency and amount on each row, and the dollar
 * value is the amount at the European Central Bank's rate for the row's day
 * (src/lib/import/coinbaseFiat.ts). Importing a file again corrects rows an earlier import stored
 * with the foreign amount as dollars, or with no value because the amount carried a currency sign
 * (src/lib/import/server/storedValueCorrection.ts).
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
import { rebuildAssetLifecycles } from '@/lib/lifecycle';
import { getEcbRates } from '@/lib/fx/server/ecbDailyRates';
import { coinbaseTimestamp, coinbaseValue, isForeignRow } from '@/lib/import/coinbaseFiat';
import type { StoredValue } from '@/lib/import/fiatValue';
import { applyStoredValues, COINBASE_CORRECTION } from '@/lib/import/server/storedValueCorrection';

type CsvRow = Record<string, string>;

type NormalizedRow = {
	timestampUtc: string;
	description: string;
	currency: string;
	amount: number | null;
	toCurrency: string;
	toAmount: number | null;
	nativeCurrency: string;
	nativeAmount: number | null;
	nativeUsd: number | null;
	kind: string;
	txHash: string | null;
	direction: 'in' | 'out' | 'lost';
	assetSymbol: string | null;
};

// Strip Coinbase's preamble lines (e.g. "Transactions", "User,Name,UUID")
// so that parseCsv receives a clean CSV starting at the real header row.
const stripCoinbasePreamble = (input: string): string => {
	const lines = input.split(/\r?\n/);
	// The real header row contains both 'Timestamp' and 'Transaction Type'
	const headerIdx = lines.findIndex(
		(line) => line.includes('Timestamp') && line.includes('Transaction Type'),
	);
	if (headerIdx <= 0) return input; // no preamble found, leave as-is
	return lines.slice(headerIdx).join('\n');
};

const parseCsv = (input: string): CsvRow[] => {
	const cleaned = stripCoinbasePreamble(input);
	const rows: string[][] = [];
	let current: string[] = [];
	let field = '';
	let inQuotes = false;

	for (let i = 0; i < cleaned.length; i += 1) {
		const char = cleaned[i];
		const next = cleaned[i + 1];

		if (char === '"') {
			if (inQuotes && next === '"') {
				field += '"';
				i += 1;
			} else {
				inQuotes = !inQuotes;
			}
			continue;
		}

		if (char === ',' && !inQuotes) {
			current.push(field.trim());
			field = '';
			continue;
		}

		if ((char === '\n' || char === '\r') && !inQuotes) {
			if (char === '\r' && next === '\n') {
				i += 1;
			}
			current.push(field.trim());
			field = '';
			if (current.length > 1 || current.some((value) => value !== '')) {
				rows.push(current);
			}
			current = [];
			continue;
		}

		field += char;
	}

	if (field.length || current.length) {
		current.push(field.trim());
		if (current.length > 1 || current.some((value) => value !== '')) {
			rows.push(current);
		}
	}

	if (!rows.length) return [];
	const headers = rows.shift() ?? [];

	return rows.map((row) => {
		const record: CsvRow = {};
		headers.forEach((header, index) => {
			record[header] = (row[index] ?? '').trim();
		});
		return record;
	});
};

const parseNumber = (value: string | null | undefined) => {
	if (!value) return null;
	const cleaned = value.replace(/[$,]/g, '');
	const num = Number(cleaned);
	return Number.isFinite(num) ? num : null;
};

// Coinbase already puts a negative sign on every outflow (sends, converts,
// withdrawals, the "-" leg of staking-transfer pairs, etc.).
// Use the quantity sign as the primary signal; fall back to keyword matching
// only for "sell" rows that may have inconsistent signs.
const resolveDirection = (kind: string, quantity: number | null): 'in' | 'out' => {
	const normalized = kind.toLowerCase();
	// Explicit sell keyword → always out
	if (normalized.includes('sell')) return 'out';
	// Negative quantity → outflow (send, withdrawal, convert-from, staking-out leg, etc.)
	if (quantity !== null && quantity < 0) return 'out';
	return 'in';
};

const buildRowHash = (row: NormalizedRow) => {
	const payload = JSON.stringify([
		'coinbase',
		row.timestampUtc,
		row.description,
		row.currency,
		row.amount ?? '',
		row.toCurrency,
		row.toAmount ?? '',
		row.kind,
		row.txHash ?? '',
	]);
	return createHash('sha256').update(payload).digest('hex');
};

const buildGroupId = (source: string, assetSymbol: string | null, timestampUtc: string) => {
	if (!assetSymbol) return null;
	const datePart = timestampUtc.slice(0, 10);
	const payload = `${source}:${assetSymbol}:${datePart}`;
	return createHash('sha256').update(payload).digest('hex').slice(0, 16);
};

export const POST: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return new Response('Unauthorized', { status: 401 });
	const { tenantId } = session;
	const formData = await request.formData();
	const file = formData.get('file');
	const accountIdRaw = formData.get('accountId');

	if (!(file instanceof File)) {
		return new Response(JSON.stringify({ error: 'Missing file upload.' }), { status: 400 });
	}

	const accountId = typeof accountIdRaw === 'string' ? accountIdRaw.trim() : '';
	let resolvedAccountId = '';

	// If an accountId was provided, verify it exists for this tenant/source.
	// If it doesn't match (e.g. stale page after a delete), fall through and
	// pick the first existing account or create one — same as the no-ID path.
	if (accountId) {
		const accountResult = await db.execute({
			sql: `SELECT id FROM exchange_accounts
				WHERE id = ? AND tenant_id = ? AND source = 'coinbase' LIMIT 1`,
			args: [accountId, tenantId],
		});
		if (accountResult.rows?.length) {
			resolvedAccountId = accountId;
		}
	}

	if (!resolvedAccountId) {
		const existing = await db.execute({
			sql: `SELECT id FROM exchange_accounts
				WHERE tenant_id = ? AND source = 'coinbase'
				ORDER BY created_at ASC LIMIT 1`,
			args: [tenantId],
		});
		const existingId = String(existing.rows?.[0]?.id ?? '');
		if (existingId) {
			resolvedAccountId = existingId;
		} else {
			const newId = randomUUID();
			await db.execute({
				sql: `INSERT INTO exchange_accounts (id, tenant_id, source, name)
					VALUES (?, ?, 'coinbase', ?)`,
				args: [newId, tenantId, 'Account #1'],
			});
			resolvedAccountId = newId;
		}
	}

	await db.execute({
		sql: `UPDATE import_transactions
			SET account_id = ?
			WHERE tenant_id = ? AND source = 'coinbase' AND account_id IS NULL`,
		args: [resolvedAccountId, tenantId],
	});
	await db.execute({
		sql: `UPDATE import_raw_rows
			SET account_id = ?
			WHERE tenant_id = ? AND source = 'coinbase' AND account_id IS NULL`,
		args: [resolvedAccountId, tenantId],
	});

	const content = await file.text();
	const rows = parseCsv(content);
	const batchId = randomUUID();

	// The day's exchange rates, read only when the file is in another currency. Null when they
	// cannot be read: those rows are then stored without a dollar value.
	const rates = rows.some(isForeignRow) ? await getEcbRates() : null;

	const rawRows: RawImportRow[] = [];
	const txRows: ImportTxRow[] = [];
	const foreignValues: StoredValue[] = []; // rows valued in another currency, in txRows order
	const foreignIndex: number[] = [];

	for (const row of rows) {
		const timestampUtc = coinbaseTimestamp(row['Timestamp'] || '');
		if (!timestampUtc) continue;
		const kind = row['Transaction Type'] || '';
		const kindLower = kind.toLowerCase();
		const quantity = parseNumber(row['Quantity Transacted']);

		// ── Coinbase staking custody rows ────────────────────────────────────────
		// Coinbase records staking movements as paired +/- rows that net to zero.
		// Retail Staking Transfer: the POSITIVE row is the asset entering staking
		// custody; skip the negative (internal debit).
		// Retail Unstaking Transfer: the POSITIVE row is the asset returning to the
		// liquid wallet; skip the negative (internal staking-pool debit).
		// Both positive legs are stored so computeHoldings can separate liquid vs
		// staked balances using the kind field.
		if (kindLower.includes('retail unstaking transfer')) {
			if (quantity === null || quantity <= 0) continue; // skip negative/zero leg
			// fall through — positive leg is the asset returning from staking to liquid
		}
		if (kindLower.includes('retail staking transfer')) {
			if (quantity === null || quantity <= 0) continue; // skip negative/zero leg
			// fall through — positive leg is the asset entering staking custody
		}

		const direction = resolveDirection(kind, quantity);
		const signedAmount =
			quantity === null ? null : direction === 'out' ? -Math.abs(quantity) : Math.abs(quantity);
		const { value, convertible } = coinbaseValue(row, timestampUtc.slice(0, 10), rates);
		const normalized: NormalizedRow = {
			timestampUtc,
			description: row['Notes'] || row['Transaction Type'] || '',
			currency: row['Asset'] || '',
			amount: signedAmount,
			toCurrency: '',
			toAmount: null,
			nativeCurrency: value.nativeCurrency,
			nativeAmount: value.nativeAmount,
			nativeUsd: value.nativeUsd,
			kind: kind,
			txHash: null,
			direction,
			assetSymbol: row['Asset'] || null,
		};

		const rowHash = buildRowHash(normalized);
		const groupId = buildGroupId('coinbase', normalized.assetSymbol, normalized.timestampUtc);

		if (convertible) {
			foreignValues.push({ rowHash, value });
			foreignIndex.push(txRows.length);
		}
		rawRows.push({ rowJson: JSON.stringify(row), rowHash });
		txRows.push({
			timestampUtc: normalized.timestampUtc,
			description: normalized.description || null,
			currency: normalized.currency || null,
			amount: normalized.amount,
			toCurrency: normalized.toCurrency || null,
			toAmount: normalized.toAmount,
			nativeCurrency: normalized.nativeCurrency || null,
			nativeAmount: normalized.nativeAmount,
			nativeUsd: normalized.nativeUsd,
			kind: normalized.kind || null,
			txHash: normalized.txHash,
			direction: normalized.direction,
			assetSymbol: normalized.assetSymbol,
			groupId,
			rowHash,
		});
	}

	const { inserted, insertedRaw, insertedNormalized } = await insertImportBatch({
		tenantId, accountId: resolvedAccountId, source: 'coinbase', batchId, rawRows, rows: txRows,
	});

	const skippedDuplicates = rawRows.length - insertedRaw;

	// Rows valued in another currency: record how new rows were priced, and correct rows an
	// earlier import of this file stored as dollars or with no value.
	const correctedRows = await applyStoredValues(
		'coinbase',
		tenantId,
		resolvedAccountId,
		foreignValues.filter((_, i) => inserted[foreignIndex[i]]),
		foreignValues.filter((_, i) => !inserted[foreignIndex[i]]),
		COINBASE_CORRECTION,
	);
	// Cost basis was built from the wrong values; build it again from the corrected ones.
	if (correctedRows > 0) void rebuildAssetLifecycles(tenantId);

	void snapshotCexAccount(tenantId, resolvedAccountId, 'coinbase', 'Coinbase');
	void runTransferMatching(tenantId, resolvedAccountId);
	void autoClassifyOwnWalletTransfers(tenantId);
	logActivity(
		tenantId,
		'import',
		`${insertedNormalized} imported, ${skippedDuplicates} skipped${correctedRows ? `, ${correctedRows} corrected` : ''}`,
		{ inserted: insertedNormalized, skipped: skippedDuplicates, ...(correctedRows ? { corrected: correctedRows } : {}) },
		{ source: 'coinbase' },
	);

	return new Response(
		JSON.stringify({
			batchId,
			accountId: resolvedAccountId,
			insertedRaw,
			insertedNormalized,
			skippedDuplicates,
			// Present only when an earlier import's rows were corrected (see storedValueCorrection.ts).
			...(correctedRows ? { correctedRows } : {}),
		}),
		{ status: 200, headers: { 'Content-Type': 'application/json' } }
	);
};
