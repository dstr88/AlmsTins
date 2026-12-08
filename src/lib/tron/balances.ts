/**
 * A Tron address's balance from TronGrid's account answer (GET /v1/accounts/{address}):
 *
 *   TRX   liquid (`balance`) + staked (`frozenV2[].amount`, and the older `frozen[].frozen_balance`)
 *         + unstaking (`unfrozenV2[].unfreeze_amount`, still the owner's until it is withdrawn),
 *         all in sun.
 *   USDT  the `trc20` entry for Tether's contract (TRON_USDT_CONTRACT), in its 6 decimals.
 *   Other TRC-20 tokens: every other `trc20` entry, as the raw units the chain holds. The account
 *         answer does not say a token's symbol or decimals; the sync names and scales them from
 *         what the transfer history told it (src/lib/sync/syncTronAddress.ts).
 *
 * An address that has never received anything has no account on the chain yet: TronGrid answers
 * with an empty list, which is a real zero balance. A call that fails throws (TronUnavailableError)
 * and nothing is written.
 */

import { tronGet, type TronRequestOptions } from './client';
import { TRON_USDT_CONTRACT, TRON_USDT_DECIMALS, TRX_DECIMALS, unitsToAmount } from './assets';
import { isTronAddress } from '@/lib/addressFormats';

/** One TRC-20 balance other than USDT: the token's contract and the raw units held (no decimals applied). */
export interface TronTokenUnits {
	contract: string;
	units: string;
}

export interface TronBalances {
	/** TRX in all: liquid + staked + unstaking. */
	trx: number;
	liquid: number;
	staked: number;
	unstaking: number;
	usdt: number;
	/** Every other TRC-20 token with a balance above zero. */
	tokens: TronTokenUnits[];
	/** False when the chain has no account at this address yet (nothing ever received). */
	activated: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function sunSum(list: unknown, field: string): number {
	if (!Array.isArray(list)) return 0;
	let total = 0;
	for (const entry of list) {
		if (!isObj(entry)) continue;
		const n = unitsToAmount(entry[field] ?? '0', TRX_DECIMALS);
		if (n !== null) total += n;
	}
	return total;
}

/** The balances in one account answer. Pure, for tests. */
export function parseTronAccount(json: Record<string, unknown>): TronBalances {
	const data = json.data;
	if (!Array.isArray(data)) throw new Error('TronGrid account answer has no data list');
	const account = data.find(isObj);
	if (!account) return { trx: 0, liquid: 0, staked: 0, unstaking: 0, usdt: 0, tokens: [], activated: false };

	const liquid = unitsToAmount(account.balance ?? '0', TRX_DECIMALS) ?? 0;
	const staked = sunSum(account.frozenV2, 'amount') + sunSum(account.frozen, 'frozen_balance');
	const unstaking = sunSum(account.unfrozenV2, 'unfreeze_amount');

	let usdt = 0;
	const tokens: TronTokenUnits[] = [];
	if (Array.isArray(account.trc20)) {
		for (const entry of account.trc20) {
			if (!isObj(entry)) continue;
			for (const [contract, raw] of Object.entries(entry)) {
				if (contract === TRON_USDT_CONTRACT) {
					usdt = unitsToAmount(raw, TRON_USDT_DECIMALS) ?? 0;
					continue;
				}
				const units = typeof raw === 'string' ? raw.trim() : typeof raw === 'number' && Number.isSafeInteger(raw) ? String(raw) : '';
				if (!isTronAddress(contract) || !/^\d+$/.test(units) || /^0+$/.test(units)) continue;
				tokens.push({ contract, units });
			}
		}
	}
	const round = (n: number) => Number(n.toFixed(TRX_DECIMALS));
	return { trx: round(liquid + staked + unstaking), liquid: round(liquid), staked: round(staked), unstaking: round(unstaking), usdt, tokens, activated: true };
}

export async function fetchTronBalances(address: string, opts?: TronRequestOptions): Promise<TronBalances> {
	const json = await tronGet(`/v1/accounts/${encodeURIComponent(address)}`, opts);
	return parseTronAccount(json);
}
