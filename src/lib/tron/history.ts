/**
 * A Tron address's transfer history from TronGrid, in two lists, TRC-20 tokens first, then TRX:
 *
 *   TRX     GET /v1/accounts/{address}/transactions: every transaction the address took part in.
 *           Only plain TRX transfers (TransferContract) that succeeded are kept; the amount is in
 *           sun and the two sides are hex addresses (41…), turned into the usual T… form.
 *   TRC-20  GET /v1/accounts/{address}/transactions/trc20: every transfer of any TRC-20 token to or
 *           from the address, already in T… form. Tether's own contract is USDT; every other token
 *           is 'SYMBOL@contract' (src/lib/tron/assets.ts), so a token that calls itself USDT is
 *           never read as USDT.
 *
 * Zero-value transfers are kept. They move nothing, but they are the usual shape of address
 * poisoning on Tron (a scammer makes a 0 USDT transfer appear between the victim and a look-alike
 * address), and the poisoning rules (src/lib/addressPoisoning.ts) need to see them.
 *
 * Both are read oldest first (order_by=block_timestamp,asc), confirmed blocks only, 200 to a page,
 * from `after` (min_timestamp) on, following TronGrid's `fingerprint` to the next page. Each page
 * goes to `onPage` before the next is read, so a read that runs out of its time budget keeps what
 * it stored and the next sync continues. A page that cannot be read throws
 * (TronUnavailableError); pages handed over before it stay stored.
 *
 * Network fees: every transaction in the TRX list says how much TRX it burned for bandwidth and
 * energy (ret[0].fee, in sun, a new account's activation fee included), failed ones too. When the
 * address sent the transaction, that fee is read as a TRX transfer of its own, marked `fee`.
 *
 * Not read yet: TRC-10 tokens and TRX moved by a smart contract (internal transactions).
 */

import { tronGet, type TronRequestOptions } from './client';
import { tronAddressFromHex } from './address';
import { tokenDecimals, tronTokenAsset, TRX_DECIMALS, TRX_SYMBOL, unitsToAmount } from './assets';

export interface TronTransfer {
	/** The transaction id: 64 lowercase hex digits. */
	txId: string;
	/** ISO time of the block. */
	timestamp: string;
	blockTimestampMs: number;
	/** 'TRX', 'USDT' (Tether's contract only) or 'SYMBOL@contract' for any other TRC-20 token. */
	asset: string;
	/** Amount in coins: zero for a zero-value transfer, else positive. */
	amount: number;
	/** The asset's decimals (6 for TRX and USDT; a token's own for any other). */
	decimals: number;
	/** The base units as the chain wrote them (sun for TRX). */
	units: string;
	direction: 'in' | 'out';
	/** The other side's address (T…). */
	counterparty: string;
	from: string;
	to: string;
	/** For a TRC-20 token: its contract. Null for TRX. */
	contract: string | null;
	/** For a TRC-20 token: the symbol and name its contract gives itself (spam often puts a link here). */
	tokenSymbol: string | null;
	tokenName: string | null;
	/** True for the network fee the address paid on a transaction it sent (TRX burned; no other side). */
	fee?: boolean;
}

export const TRON_PAGE_SIZE = 200;

/** Never more pages than this in one read, whatever the budget says. */
const MAX_PAGES = 200;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const isTxId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-fA-F]{64}$/.test(v.trim());

/** The plain TRX transfer in one transaction of the /transactions list, seen from `address`; null for anything else. */
export function trxTransferOf(address: string, tx: unknown): TronTransfer | null {
	if (!isObj(tx) || !isTxId(tx.txID)) return null;
	const ret = Array.isArray(tx.ret) ? tx.ret[0] : null;
	if (!isObj(ret) || ret.contractRet !== 'SUCCESS') return null;
	const raw = isObj(tx.raw_data) ? tx.raw_data : null;
	const contracts = raw && Array.isArray(raw.contract) ? raw.contract : [];
	const c = contracts[0];
	if (contracts.length !== 1 || !isObj(c) || c.type !== 'TransferContract') return null;
	const value = isObj(c.parameter) && isObj(c.parameter.value) ? c.parameter.value : null;
	if (!value) return null;
	const from = tronAddressFromHex(value.owner_address);
	const to = tronAddressFromHex(value.to_address);
	const units = typeof value.amount === 'number' && Number.isSafeInteger(value.amount) ? String(value.amount) : typeof value.amount === 'string' ? value.amount : '';
	const amount = unitsToAmount(units, TRX_DECIMALS);
	const ms = Number(tx.block_timestamp);
	// The chain refuses a TRX transfer of 0, so a zero amount here is a malformed answer.
	if (!from || !to || amount === null || amount <= 0 || !Number.isFinite(ms) || ms <= 0) return null;
	if (from === to) return null; // a send to itself moves nothing
	const direction = from === address ? 'out' : to === address ? 'in' : null;
	if (!direction) return null;
	return {
		txId: String(tx.txID).trim().toLowerCase(),
		timestamp: new Date(ms).toISOString(),
		blockTimestampMs: ms,
		asset: TRX_SYMBOL,
		amount,
		decimals: TRX_DECIMALS,
		units,
		direction,
		counterparty: direction === 'out' ? to : from,
		from,
		to,
		contract: null,
		tokenSymbol: null,
		tokenName: null,
	};
}

/**
 * The network fee `address` paid on one transaction of the /transactions list, as a TRX transfer
 * out with no other side; null when the address did not send it or it burned nothing (bandwidth
 * covered by the free daily allowance or by staked TRX). A failed transaction still burns its fee.
 */
export function trxFeeOf(address: string, tx: unknown): TronTransfer | null {
	if (!isObj(tx) || !isTxId(tx.txID)) return null;
	const ret = Array.isArray(tx.ret) ? tx.ret[0] : null;
	const fee = isObj(ret) ? ret.fee : undefined;
	const units = typeof fee === 'number' && Number.isSafeInteger(fee) ? String(fee) : typeof fee === 'string' && /^\d+$/.test(fee) ? fee : '';
	const amount = unitsToAmount(units, TRX_DECIMALS);
	if (amount === null || amount <= 0) return null;
	const raw = isObj(tx.raw_data) ? tx.raw_data : null;
	const contracts = raw && Array.isArray(raw.contract) ? raw.contract : [];
	const c = contracts[0];
	const value = isObj(c) && isObj(c.parameter) && isObj(c.parameter.value) ? c.parameter.value : null;
	if (!value || tronAddressFromHex(value.owner_address) !== address) return null;
	const ms = Number(tx.block_timestamp);
	if (!Number.isFinite(ms) || ms <= 0) return null;
	return {
		txId: String(tx.txID).trim().toLowerCase(),
		timestamp: new Date(ms).toISOString(),
		blockTimestampMs: ms,
		asset: TRX_SYMBOL,
		amount,
		decimals: TRX_DECIMALS,
		units,
		direction: 'out',
		counterparty: '',
		from: address,
		to: '',
		contract: null,
		tokenSymbol: null,
		tokenName: null,
		fee: true,
	};
}

/**
 * One entry of the /transactions/trc20 list as a token transfer seen from `address`; null for
 * anything else. Any TRC-20 token is read; only Tether's own contract is USDT. A zero-value
 * transfer is kept (amount 0).
 */
export function trc20TransferOf(address: string, entry: unknown): TronTransfer | null {
	if (!isObj(entry) || !isTxId(entry.transaction_id)) return null;
	const info = isObj(entry.token_info) ? entry.token_info : null;
	if (!info) return null;
	const asset = tronTokenAsset(info.symbol, info.address);
	const decimals = tokenDecimals(info.decimals);
	if (!asset || decimals === null) return null;
	if (entry.type !== undefined && entry.type !== 'Transfer') return null;
	const from = typeof entry.from === 'string' ? entry.from.trim() : '';
	const to = typeof entry.to === 'string' ? entry.to.trim() : '';
	const units = typeof entry.value === 'string' ? entry.value.trim() : '';
	const amount = unitsToAmount(units, decimals);
	const ms = Number(entry.block_timestamp);
	if (!from || !to || amount === null || amount < 0 || !Number.isFinite(ms) || ms <= 0) return null;
	if (from === to) return null;
	const direction = from === address ? 'out' : to === address ? 'in' : null;
	if (!direction) return null;
	const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null);
	return {
		txId: String(entry.transaction_id).trim().toLowerCase(),
		timestamp: new Date(ms).toISOString(),
		blockTimestampMs: ms,
		asset,
		amount,
		decimals,
		units,
		direction,
		counterparty: direction === 'out' ? to : from,
		from,
		to,
		contract: String(info.address).trim(),
		tokenSymbol: text(info.symbol),
		tokenName: text(info.name),
	};
}

/**
 * The two lists. 'trc20' replaced the USDT-only list ('usdt') on December 7, 2026: its read mark is
 * kept under its own name, so a wallet synced before reads every token from the start once.
 */
export type TronStream = 'trx' | 'trc20';

export interface TronHistoryOptions extends TronRequestOptions {
	/** ISO time per list: read only from this time on (min_timestamp). Missing means from the start. */
	after?: Partial<Record<TronStream, string | null>>;
	/** Stop starting new pages after this long. */
	budgetMs?: number;
	now?: () => number;
	/**
	 * Called once per page read, transfers or not. `lastSeenMs` is the newest block time on the page
	 * (every entry counts, kept or not), so a caller can remember how far a list was read even when a
	 * page held no transfer it keeps (the TRX list also lists every USDT transaction).
	 */
	onPage: (page: { transfers: TronTransfer[]; stream: TronStream; lastSeenMs: number | null }) => Promise<void>;
}

export interface TronHistoryResult {
	/** False when the budget stopped the read before both lists were read to their end. */
	complete: boolean;
	pages: number;
}

type Stream = { name: TronStream; path: string; parse: (address: string, item: unknown) => TronTransfer[] };

const present = (...ts: Array<TronTransfer | null>): TronTransfer[] => ts.filter((t): t is TronTransfer => t !== null);

function listParams(after: string | null | undefined): URLSearchParams {
	const params = new URLSearchParams({ only_confirmed: 'true', order_by: 'block_timestamp,asc', limit: String(TRON_PAGE_SIZE) });
	const afterMs = after ? Date.parse(after) : NaN;
	if (Number.isFinite(afterMs) && afterMs > 0) params.set('min_timestamp', String(Math.floor(afterMs)));
	return params;
}

function streams(address: string, after: TronHistoryOptions['after']): Stream[] {
	const a = encodeURIComponent(address);
	// Tokens first: USDT is what most Tron wallets hold, and the TRX list is the longer one (it lists
	// every token transaction too).
	return [
		{ name: 'trc20', path: `/v1/accounts/${a}/transactions/trc20?${listParams(after?.trc20)}`, parse: (addr, item) => present(trc20TransferOf(addr, item)) },
		// A transaction in the TRX list can give a TRX transfer, the fee the address paid, both or neither.
		{ name: 'trx', path: `/v1/accounts/${a}/transactions?${listParams(after?.trx)}`, parse: (addr, item) => present(trxTransferOf(addr, item), trxFeeOf(addr, item)) },
	];
}

/** The newest block time among a page's entries, kept or not; null when none has one. */
function newestBlockMs(data: unknown[]): number | null {
	let newest: number | null = null;
	for (const item of data) {
		const ms = isObj(item) ? Number(item.block_timestamp) : NaN;
		if (Number.isFinite(ms) && ms > 0 && (newest === null || ms > newest)) newest = ms;
	}
	return newest;
}

/** The next page's path, from the answer's fingerprint; null on the last page. */
function nextPath(path: string, json: Record<string, unknown>): string | null {
	const meta = isObj(json.meta) ? json.meta : null;
	const fingerprint = meta && typeof meta.fingerprint === 'string' ? meta.fingerprint : '';
	if (!fingerprint) return null;
	const [base, query = ''] = path.split('?');
	const params = new URLSearchParams(query);
	params.set('fingerprint', fingerprint);
	return `${base}?${params}`;
}

/** Reads both streams, oldest first, handing each page to `onPage`. */
export async function readTronHistory(address: string, opts: TronHistoryOptions): Promise<TronHistoryResult> {
	const now = opts.now ?? Date.now;
	const started = now();
	const budget = opts.budgetMs ?? Infinity;
	let pages = 0;
	let complete = true;

	// The caller remembers how far each list got (onPage's lastSeenMs), so a list the budget cut
	// short continues from there on the next sync.
	for (const stream of streams(address, opts.after)) {
		let path: string | null = stream.path;
		while (path) {
			if (now() - started >= budget || pages >= MAX_PAGES) {
				complete = false;
				break;
			}
			const json = await tronGet(path, opts);
			pages += 1;
			const data = Array.isArray(json.data) ? json.data : [];
			const transfers = data.flatMap((item) => stream.parse(address, item));
			await opts.onPage({ transfers, stream: stream.name, lastSeenMs: newestBlockMs(data) });
			path = data.length >= TRON_PAGE_SIZE ? nextPath(path, json) : null;
		}
	}
	return { complete, pages };
}
