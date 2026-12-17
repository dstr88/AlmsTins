/**
 * Tron sync: an address's balance snapshot (TRX and USDT) and its transfer history. Shared by the
 * bulk /api/import/tron-sync route (Sync Tins), the hourly wallet update and the wallet's own sync
 * (POST /api/wallets/{id}/sync), the way src/lib/sync/syncXprAddress.ts serves XPR Network.
 *
 * Reads TronGrid (src/lib/tron/client.ts). A balance that cannot be read writes no snapshot (the
 * last one stands, the sync reports it unavailable), so an outage never reads as zero. History rows
 * go through the shared import writer (src/lib/importRows.ts) under source 'tron', with the other
 * address as the counterparty on every row. The rows sit under one exchange_accounts row whose
 * source is in ON_CHAIN_IMPORT_SOURCES (src/lib/chains.ts), so neither that account nor its mirror
 * wallet is valued: the coins are counted once, at the wallet's snapshot.
 *
 * The history is read incrementally, oldest first, one page at a time: each page is stored before
 * the next is read. How far each list (USDT, TRX) was read is remembered per wallet, so a sync that
 * runs out of its time budget keeps what it stored and the next one continues; stored rows are
 * skipped by their hash. The first sync of a busy address may take several runs.
 *
 * Every TRC-20 token is read. Tether's own contract is USDT, valued at $1; TRX is valued at its UTC
 * day's price; every other token is stored as 'SYMBOL@contract' (src/lib/tron/assets.ts) and left
 * unpriced, so it is counted but never valued, and a token that calls itself USDT is never USDT.
 * A zero-value transfer, and TRX worth under a cent (isTronDust), is stored with the category
 * 'dust': it moves nothing, but it is the usual
 * shape of address poisoning, and the poisoning rules read it from the history
 * (src/lib/poisoningFlags.ts). A token whose name carries a link, or that claims a ticker it does
 * not own (classifyContract), is left out of the balance snapshot, the way EVM wallets drop them;
 * its transfers stay in the history, where they feed the same rules.
 *
 * Network fees (TRX burned for bandwidth and energy, read from the TRX list, src/lib/tron/history.ts)
 * are stored as rows of their own: kind 'Network Fee', category 'fee', TRX out, valued at the day's
 * price, out of Needs Attention. With them, a wallet's TRX history adds up to its balance unless it
 * received TRX from a smart contract or claimed staking rewards, which are not read yet.
 */

import { createHash, randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { recordSyncRun } from '@/lib/sync/syncRunAt';
import { getCache, setCache } from '@/lib/tursoCache';
import { forgetNetworthSummary } from '@/lib/networth/summaryCache';
import { runTransferMatching } from '@/lib/transferMatcher';
import { autoClassifyOwnWalletTransfers } from '@/lib/autoClassify';
import { logActivity } from '@/lib/activityLog';
import { insertImportBatch, type ImportTxRow } from '@/lib/importRows';
import { priceDays, usdAt, utcDay, coingeckoReachesDay, MAX_PRICE_DAYS_PER_SYNC, type DayPrice } from '@/lib/sync/utxoHistoricalPrice';
import { recordRowPrices } from '@/lib/sync/syncBtcAddress';
import { safeParseChains } from '@/lib/wallets-service';
import { isTronAddress } from '@/lib/addressFormats';
import { shortenAddress } from '@/lib/addressDisplay';
import { CHAINS, normalizeChain } from '@/lib/chains';
import { normalizeTronAddress } from '@/lib/tron/address';
import { fetchTronBalances, type TronBalances } from '@/lib/tron/balances';
import { readTronHistory, type TronStream, type TronTransfer } from '@/lib/tron/history';
import { TRON_USDT_CONTRACT, TRON_USDT_SYMBOL, TRX_SYMBOL, tokenDecimals, tronTokenAsset, unitsToAmount } from '@/lib/tron/assets';
import { classifyContract, isSpamToken } from '@/lib/knownContracts';
import { fetchTrxPriceUsd, TRON_USDT_PRICE_USD } from '@/lib/tron/price';
import type { TronRequestOptions } from '@/lib/tron/client';
import type { WalletSyncStats } from '@/lib/sync/syncTransactions';

const SOURCE = 'tron';

/** TRX below this many coins counts as dust when its day price is not known (0.01 TRX is well under a cent). */
export const TRX_DUST_MAX_AMOUNT = 0.01;

/**
 * Dust: a transfer that moved nothing worth recording. Any zero-value transfer (the poisoning
 * kind), and TRX worth under a cent: 0.000001 TRX, the smallest amount Tron allows, is sent to
 * plant look-alike addresses and rounds to $0.00, which the bar once read as a missing price.
 */
export function isTronDust(asset: string, amount: number, nativeUsd: number | null): boolean {
	if (amount === 0) return true;
	if (asset !== TRX_SYMBOL) return false;
	return nativeUsd !== null ? nativeUsd < 0.01 : Math.abs(amount) < TRX_DUST_MAX_AMOUNT;
}

/**
 * Marks the wallet's stored TRX rows under TRX_DUST_MAX_AMOUNT as dust (rows stored before the
 * rule, Dec 2026). Leaves a row the user or another rule already categorised. Best-effort.
 */
async function markStoredTronDust(tenantId: string, walletId: string): Promise<void> {
	await db.execute({
		sql: `UPDATE import_transactions SET category = 'dust'
		      WHERE tenant_id = ? AND wallet_id = ? AND source = ? AND asset_symbol = ?
		        AND ABS(CAST(amount AS DOUBLE PRECISION)) < ?
		        AND (category IS NULL OR category = '')`,
		args: [tenantId, walletId, SOURCE, TRX_SYMBOL, TRX_DUST_MAX_AMOUNT],
	}).catch((err) => console.warn('[tron-sync] could not mark stored dust', err instanceof Error ? err.message : err));
}

/**
 * A sync stops starting new pages after this long. A web request must answer within Render's 30
 * seconds: one page can take up to two calls of 12 s each plus a pause, so the last page starts
 * well inside the limit only when the budget leaves room for it.
 */
export const TRON_SYNC_BUDGET_MS = 15_000;

/** How far back an incremental read starts before where a list was last read (confirmed blocks only). */
const OVERLAP_MS = 60 * 60 * 1000;

/** How long the "read up to here" mark of a list is kept. */
const CURSOR_TTL_SECONDS = 400 * 24 * 60 * 60;

/** SQL filter for a wallets row tagged with the Tron chain. */
export const TRON_WALLET_SQL = `chains LIKE '%"tron"%'`;

/** True when a wallet's chains list names Tron. */
export function isTronWallet(chains: unknown): boolean {
	const list = Array.isArray(chains) ? chains.map(String) : safeParseChains(chains);
	return list.some((c) => normalizeChain(c) === 'tron');
}

/**
 * True when a wallet is a Tron wallet: tagged Tron, or (a wallet stored before Tron was read) a
 * Tron-shaped address. A Tron address is never read as Solana.
 */
export function isTronWalletRow(chains: unknown, address: unknown): boolean {
	return isTronWallet(chains) || isTronAddress(address);
}

// ── Balance snapshot ─────────────────────────────────────────────────────────

/** What a TRC-20 contract says about its token: learned from the transfer history, kept for every account. */
export interface TronTokenMeta {
	symbol: string;
	decimals: number;
	name: string | null;
}

/** How long what a token contract says about itself is kept. */
const TOKEN_META_TTL_SECONDS = 400 * 24 * 60 * 60;

/** The cache key of a token contract's symbol, name and decimals. Public chain data, not an account's, so not tenant-scoped. */
export function tronTokenMetaKey(contract: string): string {
	return `tron:token:v1:${contract}`;
}

/** True for a token that is spam by its own words (a link in its name) or that claims a ticker it does not own. */
export function isTronSpamToken(meta: Pick<TronTokenMeta, 'symbol' | 'name'>, contract: string): boolean {
	return isSpamToken(meta.symbol, meta.name) || classifyContract('tron', meta.symbol, contract) === 'scam';
}

async function readTokenMeta(contracts: readonly string[]): Promise<Map<string, TronTokenMeta>> {
	const out = new Map<string, TronTokenMeta>();
	await Promise.all(contracts.map(async (c) => {
		try {
			const v = await getCache<TronTokenMeta>(tronTokenMetaKey(c));
			if (v && typeof v.symbol === 'string' && tokenDecimals(v.decimals) !== null) out.set(c, v);
		} catch {
			// unknown: the token is left out of the snapshot until a sync learns its name
		}
	}));
	return out;
}

/** The token-contract facts a page of transfers carries, keyed by contract. */
function tokenMetaOf(transfers: readonly TronTransfer[]): Map<string, TronTokenMeta> {
	const out = new Map<string, TronTokenMeta>();
	for (const t of transfers) {
		if (!t.contract || t.contract === TRON_USDT_CONTRACT || out.has(t.contract)) continue;
		out.set(t.contract, { symbol: t.tokenSymbol ?? '', decimals: t.decimals, name: t.tokenName });
	}
	return out;
}

/**
 * The snapshot's token list: TRX (priced when CoinGecko answers), USDT at $1, and every other
 * TRC-20 token whose name and decimals are known, unpriced, as 'SYMBOL@contract'. A spam token
 * (isTronSpamToken) is left out.
 */
export function tronSnapshotTokens(balances: TronBalances, trxPriceUsd: number | null, tokenMeta: ReadonlyMap<string, TronTokenMeta> = new Map()) {
	const trx = {
		symbol: TRX_SYMBOL,
		amount: balances.trx,
		priceUsd: trxPriceUsd,
		valueUsd: trxPriceUsd !== null ? balances.trx * trxPriceUsd : null,
		tokenAddress: null,
		liquid: balances.liquid,
		staked: balances.staked,
		unstaking: balances.unstaking,
	};
	const usdt = {
		symbol: TRON_USDT_SYMBOL,
		amount: balances.usdt,
		priceUsd: TRON_USDT_PRICE_USD,
		valueUsd: balances.usdt * TRON_USDT_PRICE_USD,
		tokenAddress: TRON_USDT_CONTRACT,
	};
	const others: Array<{ symbol: string; amount: number; priceUsd: null; valueUsd: null; tokenAddress: string }> = [];
	for (const held of balances.tokens ?? []) {
		const meta = tokenMeta.get(held.contract);
		if (!meta || isTronSpamToken(meta, held.contract)) continue;
		const symbol = tronTokenAsset(meta.symbol, held.contract);
		const amount = unitsToAmount(held.units, meta.decimals);
		if (!symbol || amount === null || amount <= 0) continue;
		others.push({ symbol, amount, priceUsd: null, valueUsd: null, tokenAddress: held.contract });
	}
	const tokens: Array<Record<string, unknown>> = [];
	if (balances.trx > 0 || (balances.usdt <= 0 && !others.length)) tokens.push(trx);
	if (balances.usdt > 0) tokens.push(usdt);
	tokens.push(...others);
	return tokens;
}

export async function writeTronSnapshot(
	tenantId: string,
	walletId: string,
	balances: TronBalances,
	trxPriceUsd: number | null,
	tokenMeta: ReadonlyMap<string, TronTokenMeta> = new Map(),
): Promise<void> {
	const tokens = tronSnapshotTokens(balances, trxPriceUsd, tokenMeta);
	const totalUsd = tokens.reduce((sum, t) => sum + (typeof t.valueUsd === 'number' ? t.valueUsd : 0), 0);
	await db.execute({
		sql: `INSERT INTO wallet_snapshots
		        (tenant_id, wallet_id, chain, totals_usd,
		         collateral_usd, debt_usd, collateral_apy_pct,
		         borrow_apy_pct, net_rate_pct, payload_json, captured_at)
		      VALUES (?, ?, ?, ?, 0, 0, NULL, NULL, 0, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`,
		args: [tenantId, walletId, 'tron', totalUsd, JSON.stringify(tokens)],
	});
	await forgetNetworthSummary(tenantId);
}

/**
 * Reads the address's balances and stores them as the wallet's snapshot. Returns false (and writes
 * nothing) when the balance cannot be read, so an outage never reads as a zero balance.
 */
export async function snapshotTronBalance(
	tenantId: string,
	walletId: string,
	address: string,
	trxPriceUsd?: number | null,
	opts?: TronRequestOptions,
): Promise<boolean> {
	return (await readAndSnapshot(tenantId, walletId, address, trxPriceUsd, opts)) !== null;
}

type Snapshotted = { balances: TronBalances; price: number | null; unnamed: string[] };

/** Reads and stores the balance; null (nothing written) when it cannot be read. `unnamed`: held tokens whose name is not known yet. */
async function readAndSnapshot(
	tenantId: string,
	walletId: string,
	address: string,
	trxPriceUsd?: number | null,
	opts?: TronRequestOptions,
): Promise<Snapshotted | null> {
	try {
		const [balances, price] = await Promise.all([fetchTronBalances(address, opts), trxPriceUsd !== undefined ? trxPriceUsd : fetchTrxPriceUsd()]);
		const meta = await readTokenMeta((balances.tokens ?? []).map((t) => t.contract));
		await writeTronSnapshot(tenantId, walletId, balances, price, meta);
		return { balances, price, unnamed: (balances.tokens ?? []).map((t) => t.contract).filter((c) => !meta.has(c)) };
	} catch (err) {
		console.error('[tron-sync] balance unavailable', err instanceof Error ? err.message : err);
		return null;
	}
}

// ── Wallet and account rows ──────────────────────────────────────────────────

export async function ensureTronWallet(tenantId: string, address: string): Promise<string> {
	const existing = await db.execute({
		sql: `SELECT id FROM wallets WHERE tenant_id = ? AND address = ? LIMIT 1`,
		args: [tenantId, address],
	});
	if (existing.rows?.length) return String(existing.rows[0].id ?? '');
	const id = randomUUID();
	await db.execute({
		sql: `INSERT INTO wallets (id, tenant_id, address, label, chains, is_default, wallet_type)
		      VALUES (?, ?, ?, ?, ?, 0, 'onchain')
		      ON CONFLICT DO NOTHING`,
		args: [id, tenantId, address, `${CHAINS.tron.name} Wallet (${shortenAddress(address)})`, JSON.stringify(['tron'])],
	});
	return id;
}

async function ensureTronExchangeAccount(tenantId: string): Promise<string> {
	const found = await db.execute({
		sql: `SELECT id FROM exchange_accounts WHERE tenant_id = ? AND source = ? LIMIT 1`,
		args: [tenantId, SOURCE],
	});
	const existing = String(found.rows[0]?.id ?? '');
	if (existing) return existing;
	const id = randomUUID();
	await db.execute({
		sql: `INSERT INTO exchange_accounts (id, tenant_id, source, name) VALUES (?, ?, ?, ?)`,
		args: [id, tenantId, SOURCE, `${CHAINS.tron.name} Wallets`],
	});
	return id;
}

// ── Where each list was read up to ───────────────────────────────────────────

/** The cache key of how far one list of one wallet was read. Tenant-scoped, like every cache key of an account. */
export function tronCursorKey(tenantId: string, walletId: string, stream: TronStream): string {
	return `t:${tenantId}:tron:cursor:${walletId}:${stream === 'trx' ? TRX_FEES_MARK : stream}`;
}

/**
 * The TRX list's read mark since network fees are read (Dec 7, 2026). A wallet synced before has no
 * mark under this name, so its TRX list is read once from the start and the fees of transactions
 * already stored are picked up; rows already stored are not added twice (row_hash).
 */
const TRX_FEES_MARK = 'trx-fees';

async function readCursor(tenantId: string, walletId: string, stream: TronStream): Promise<number | null> {
	try {
		const v = await getCache<number>(tronCursorKey(tenantId, walletId, stream));
		return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
	} catch {
		return null;
	}
}

async function writeCursor(tenantId: string, walletId: string, stream: TronStream, ms: number): Promise<void> {
	await setCache(tronCursorKey(tenantId, walletId, stream), ms, CURSOR_TTL_SECONDS).catch(() => {});
}

/** Where a list's next read starts: the later of its mark and its newest stored row, less the overlap; null reads from the start. */
export function tronReadFrom(cursorMs: number | null, newestStoredMs: number | null): string | null {
	const from = Math.max(cursorMs ?? 0, newestStoredMs ?? 0);
	return from > 0 ? new Date(Math.max(0, from - OVERLAP_MS)).toISOString() : null;
}

// ── Rows ─────────────────────────────────────────────────────────────────────

/** One transfer seen from one address: unique by transaction, asset, sides and amount. */
export function tronRowHash(address: string, t: TronTransfer): string {
	return createHash('sha256')
		.update(JSON.stringify(t.fee ? [SOURCE, t.txId, address, 'fee', t.asset, t.units] : [SOURCE, t.txId, address, t.direction, t.asset, t.from, t.to, t.units]))
		.digest('hex');
}

/** The row's amount in the asset's own decimals. */
const roundTo = (n: number, decimals: number) => Number(n.toFixed(Math.min(Math.max(decimals, 0), 12)));

export type TronSyncResult = {
	inserted: number;
	skipped: number;
	/** Transfers read (every stored row and every one skipped as already stored). */
	txCount: number;
	snapshotWritten: boolean;
	/** False when the time budget stopped the read: the next sync continues. */
	complete: boolean;
};

export interface TronSyncOptions extends TronRequestOptions {
	budgetMs?: number;
}

async function newestStoredMs(tenantId: string, walletId: string, asset: string): Promise<number | null> {
	const res = await db.execute({
		sql: `SELECT MAX(timestamp_utc) AS newest FROM import_transactions WHERE tenant_id = ? AND source = ? AND wallet_id = ? AND asset_symbol = ?`,
		args: [tenantId, SOURCE, walletId, asset],
	});
	const ms = Date.parse(String((res.rows[0] as { newest?: unknown } | undefined)?.newest ?? ''));
	return Number.isFinite(ms) ? ms : null;
}

/**
 * Stores an address's balance snapshot, then imports its transfer history. Throws when the address
 * is not a valid Tron address, or when TronGrid cannot answer the history (rows stored before the
 * failure stay, the snapshot is already written).
 */
export async function syncTronAddress(tenantId: string, rawAddress: string, knownWalletId?: string, opts: TronSyncOptions = {}): Promise<TronSyncResult> {
	const address = normalizeTronAddress(rawAddress);
	if (!address) throw new Error('not a Tron address');
	const walletId = knownWalletId || (await ensureTronWallet(tenantId, address));
	const accountId = await ensureTronExchangeAccount(tenantId);
	const batchId = randomUUID();

	// Balance first: a failure reading the history must never cost the wallet its balance.
	const snap = await readAndSnapshot(tenantId, walletId, address, undefined, opts);
	const snapshotWritten = snap !== null;
	const learned = new Map<string, TronTokenMeta>();

	// The token list keeps its own read mark only: the newest stored USDT row says nothing about
	// how far the other tokens were read.
	const [trc20Cursor, trxCursor, trxNewestStored] = await Promise.all([
		readCursor(tenantId, walletId, 'trc20'),
		readCursor(tenantId, walletId, 'trx'),
		newestStoredMs(tenantId, walletId, TRX_SYMBOL),
	]);
	// Without the fees mark the TRX list is read from the start, whatever is already stored.
	const trxNewest = trxCursor === null ? null : trxNewestStored;

	let inserted = 0;
	let txCount = 0;
	// Day prices already looked up this sync, and how many of CoinGecko's reachable days are left to look up.
	const dayCache = new Map<string, DayPrice | null>();
	let dayBudget = MAX_PRICE_DAYS_PER_SYNC;

	// How far each list has been read: this run's last page, else the mark an earlier sync left.
	const reached: Record<TronStream, number | null> = { trc20: trc20Cursor, trx: trxCursor };

	const read = await readTronHistory(address, {
		...opts,
		after: { trc20: tronReadFrom(trc20Cursor, null), trx: tronReadFrom(trxCursor, trxNewest) },
		budgetMs: opts.budgetMs ?? TRON_SYNC_BUDGET_MS,
		onPage: async ({ transfers, stream, lastSeenMs }) => {
			if (transfers.length) {
				for (const [contract, meta] of tokenMetaOf(transfers)) {
					if (learned.has(contract)) continue;
					learned.set(contract, meta);
					await setCache(tronTokenMetaKey(contract), meta, TOKEN_META_TTL_SECONDS).catch(() => {});
				}
				const rows = transfers.map((t) => ({ transfer: t, rowHash: tronRowHash(address, t) }));
				txCount += rows.length;

				// Stored rows of this page: their hash and whether their value is still empty.
				const stored = new Map<string, unknown>();
				for (let i = 0; i < rows.length; i += 500) {
					const chunk = rows.slice(i, i + 500);
					const res = await db.execute({
						sql: `SELECT row_hash, native_usd FROM import_transactions
						      WHERE tenant_id = ? AND source = ? AND account_id = ? AND row_hash IN (${chunk.map(() => '?').join(', ')})`,
						args: [tenantId, SOURCE, accountId, ...chunk.map((r) => r.rowHash)],
					});
					for (const r of res.rows) stored.set(String((r as { row_hash?: unknown }).row_hash ?? ''), (r as { native_usd?: unknown }).native_usd ?? null);
				}

				// TRX is valued at its UTC day's price; USDT at $1; any other token is left unpriced.
				const toPrice = rows.filter((r) => r.transfer.asset === TRX_SYMBOL && stored.get(r.rowHash) == null);
				const days = [...new Set(toPrice.flatMap((r) => utcDay(r.transfer.timestamp) ?? []))].filter((d) => !dayCache.has(d));
				const looked = await priceDays(TRX_SYMBOL, days, { max: dayBudget });
				for (const [day, price] of looked) {
					dayCache.set(day, price);
					if (coingeckoReachesDay(day)) dayBudget -= 1;
				}
				const priced = new Map<string, DayPrice>();
				const normRows = rows.map((r) => {
					const t = r.transfer;
					if (t.asset === TRON_USDT_SYMBOL) return { ...r, nativeUsd: usdAt(t.amount, TRON_USDT_PRICE_USD) };
					if (t.asset !== TRX_SYMBOL) return { ...r, nativeUsd: null };
					const day = utcDay(t.timestamp);
					const p = stored.get(r.rowHash) == null && day ? dayCache.get(day) : null;
					if (p) priced.set(r.rowHash, p);
					return { ...r, nativeUsd: p ? usdAt(t.amount, p.unitPriceUsd) : null };
				});

				const importRows: ImportTxRow[] = normRows.map((r) => {
					const t = r.transfer;
					const amount = roundTo(t.amount, t.decimals);
					if (t.fee) {
						// The TRX the wallet burned for bandwidth and energy: a fee, never a transfer to
						// review, so it is out of Needs Attention from the start.
						return {
							timestampUtc: t.timestamp,
							description: 'network fee',
							currency: t.asset,
							amount: -amount,
							nativeCurrency: 'USD',
							nativeUsd: r.nativeUsd,
							kind: 'Network Fee',
							txHash: t.txId,
							direction: 'out',
							assetSymbol: t.asset,
							category: 'fee',
							notes: null,
							rowHash: r.rowHash,
							counterparty: null,
						};
					}
					return {
						timestampUtc: t.timestamp,
						// The plain word: the other address is in counterparty_address.
						description: t.direction === 'in' ? 'receive' : 'send',
						currency: t.asset,
						amount: t.direction === 'out' && amount !== 0 ? -amount : amount,
						nativeCurrency: 'USD',
						nativeUsd: r.nativeUsd,
						kind: t.direction === 'in' ? 'receive' : 'send',
						txHash: t.txId,
						direction: t.direction,
						assetSymbol: t.asset,
						// A zero-value transfer, or TRX worth under a cent, moved nothing that counts: it is
						// kept for the poisoning rules, out of Needs Attention like any other dust.
						category: isTronDust(t.asset, t.amount, r.nativeUsd) ? 'dust' : null,
						notes: null,
						rowHash: r.rowHash,
						counterparty: t.counterparty,
					};
				});
				const result = await insertImportBatch({
					tenantId, accountId, walletId, source: SOURCE, batchId,
					rawRows: normRows.map((r) => ({ rowJson: JSON.stringify({ ...r.transfer, address }), rowHash: r.rowHash })),
					rows: importRows,
				});
				inserted += result.insertedNormalized;

				await recordRowPrices({
					tenantId, chain: SOURCE, accountId,
					rows: normRows.map((r) => ({ rowHash: r.rowHash, nativeUsd: r.nativeUsd })),
					inserted: result.inserted, storedUsd: stored, priced,
				});
			}
			// Only after the page is stored: the next sync starts from here.
			if (lastSeenMs !== null) {
				await writeCursor(tenantId, walletId, stream, lastSeenMs);
				reached[stream] = lastSeenMs;
			}
		},
	});

	// A held token the snapshot could not name before this read: store the snapshot again with what
	// the history taught it (the balance just read, no second call).
	if (snap && snap.unnamed.some((c) => learned.has(c))) {
		const meta = await readTokenMeta(snap.balances.tokens.map((t) => t.contract));
		for (const [c, m] of learned) if (!meta.has(c)) meta.set(c, m);
		await writeTronSnapshot(tenantId, walletId, snap.balances, snap.price, meta).catch((err) => {
			console.error('[tron-sync] snapshot rewrite failed', err instanceof Error ? err.message : err);
		});
	}

	await markStoredTronDust(tenantId, walletId);

	// The history read did not fail (a failed page throws above): record the sync time.
	// Read through now when both lists reached the present, else through the older of the two
	// marks (null when a list has none yet: nothing to claim).
	const partialThrough = reached.trc20 !== null && reached.trx !== null ? new Date(Math.min(reached.trc20, reached.trx)).toISOString() : null;
	await recordSyncRun(tenantId, walletId, 'tron', read.complete ? undefined : partialThrough);

	return { inserted, skipped: txCount - inserted, txCount, snapshotWritten, complete: read.complete };
}

// ── Sync a wallet: the WalletSyncStats shape the wallet routes return ────────

export async function syncTronWallet(tenantId: string, walletId: string, address: string, opts?: TronSyncOptions, followUp = true): Promise<WalletSyncStats> {
	const result = await syncTronAddress(tenantId, address, walletId, opts);

	if (followUp) {
		void runTransferMatching(tenantId);
		void autoClassifyOwnWalletTransfers(tenantId);
		logActivity(
			tenantId,
			'import',
			`${result.inserted} imported, ${result.skipped} skipped`,
			{ walletId, inserted: result.inserted, skipped: result.skipped, complete: result.complete },
			{ source: 'tron_sync', chain: 'tron' },
		);
	}

	return {
		walletId,
		totalInserted: result.inserted,
		totalSkipped: result.skipped,
		chains: [{
			walletId,
			chain: 'tron',
			fetched: result.txCount,
			fetchedNative: result.txCount,
			fetchedToken: 0,
			inserted: result.inserted,
			skipped: result.skipped,
			highestBlock: 0,
			highestTimestamp: null,
			ok: result.snapshotWritten,
			complete: result.complete,
		}],
	};
}
