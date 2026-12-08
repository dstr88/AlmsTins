/**
 * Recorded-shape TronGrid answers with invented addresses and amounts. The addresses are made from
 * invented 20-byte ids (tronAddressFromHex), so their checksums are right but no one holds them.
 * Tether's USDT contract is the one real value: it is a public token contract, not a person.
 */

import { tronAddressFromHex } from '@/lib/tron/address';
import { TRON_USDT_CONTRACT } from '@/lib/tron/assets';

export const HEX_ALICE = '41' + '11'.repeat(20);
export const HEX_BOB = '41' + '22'.repeat(20);
export const HEX_CAROL = '41' + '33'.repeat(20);
export const ALICE = tronAddressFromHex(HEX_ALICE)!;
export const BOB = tronAddressFromHex(HEX_BOB)!;
export const CAROL = tronAddressFromHex(HEX_CAROL)!;
/** An invented token contract (a TRC-20 token no one deployed). */
export const HEX_TOKEN = '41' + '44'.repeat(20);
export const TOKEN = tronAddressFromHex(HEX_TOKEN)!;
export const USDT = TRON_USDT_CONTRACT;

/** A transaction id: 64 hex digits made from a number. */
export const TXID = (n: number) => n.toString(16).padStart(64, 'a');

/** Block times: 2026-11-01 00:00 UTC plus n hours. */
export const AT = (n: number) => Date.UTC(2026, 10, 1) + n * 3_600_000;

/** One entry of GET /v1/accounts/{address}/transactions holding a plain TRX transfer. */
/** `fee`: the sun the transaction burned (ret[0].fee); 0 by default (free bandwidth). */
export function trxTx(n: number, fromHex: string, toHex: string, sun: number, opts: { result?: string; fee?: number } = {}) {
	return {
		ret: [{ contractRet: opts.result ?? 'SUCCESS', fee: opts.fee ?? 0 }],
		signature: ['00'],
		txID: TXID(n),
		net_usage: 268,
		raw_data_hex: '0a',
		net_fee: 0,
		energy_usage: 0,
		blockNumber: 70_000_000 + n,
		block_timestamp: AT(n),
		energy_fee: 0,
		energy_usage_total: 0,
		raw_data: {
			contract: [
				{
					parameter: {
						value: { amount: sun, owner_address: fromHex, to_address: toHex },
						type_url: 'type.googleapis.com/protocol.TransferContract',
					},
					type: 'TransferContract',
				},
			],
			ref_block_bytes: '0000',
			ref_block_hash: '00',
			expiration: AT(n) + 60_000,
			timestamp: AT(n),
		},
		internal_transactions: [],
	};
}

/** A smart-contract call in the same list (a USDT transfer looks like this there): never a TRX transfer. */
export function contractCallTx(n: number, fromHex: string, fee = 0) {
	return {
		...trxTx(n, fromHex, HEX_CAROL, 0, { fee }),
		raw_data: {
			contract: [
				{
					parameter: { value: { data: 'a9059cbb', owner_address: fromHex, contract_address: '41a614f803b6fd780986a42c78ec9c7f77e6ded13c' }, type_url: 'type.googleapis.com/protocol.TriggerSmartContract' },
					type: 'TriggerSmartContract',
				},
			],
			timestamp: AT(n),
		},
	};
}

/** One entry of GET /v1/accounts/{address}/transactions/trc20. */
export function usdtTx(n: number, from: string, to: string, units: string, contract = USDT) {
	return tokenTx(n, from, to, units, { contract, symbol: 'USDT', decimals: 6, name: 'Tether USD' });
}

/** The same list's entry for any TRC-20 token. */
export function tokenTx(n: number, from: string, to: string, units: string, token: { contract: string; symbol: string; decimals: number | string; name?: string }) {
	return {
		transaction_id: TXID(n),
		token_info: { symbol: token.symbol, address: token.contract, decimals: token.decimals, name: token.name ?? token.symbol },
		block_timestamp: AT(n),
		from,
		to,
		type: 'Transfer',
		value: units,
	};
}

export function page(data: unknown[], fingerprint?: string) {
	return { data, success: true, meta: { at: AT(1000), page_size: data.length, ...(fingerprint ? { fingerprint } : {}) } };
}

/** GET /v1/accounts/{address} for an activated account. */
export function accountAnswer(opts: { sun?: number; frozenSun?: number; unfreezingSun?: number; usdtUnits?: string | null; otherTokens?: Record<string, string>[] } = {}) {
	const trc20: Record<string, string>[] = [...(opts.otherTokens ?? [])];
	if (opts.usdtUnits != null) trc20.push({ [USDT]: opts.usdtUnits });
	return {
		data: [
			{
				address: HEX_ALICE,
				balance: opts.sun ?? 0,
				create_time: AT(0),
				frozenV2: [{ amount: opts.frozenSun ?? 0 }, { type: 'ENERGY' }, { type: 'TRON_POWER' }],
				unfrozenV2: opts.unfreezingSun ? [{ unfreeze_amount: opts.unfreezingSun, unfreeze_expire_time: AT(500) }] : undefined,
				trc20,
				type: 'Normal',
			},
		],
		success: true,
		meta: { at: AT(1000), page_size: 1 },
	};
}

export type Route = (url: URL) => unknown | { status: number; body?: unknown };

/** A fetch that answers TronGrid paths from `route`, and records every URL asked for. */
export function fakeFetch(route: Route, seen: string[] = []) {
	return async (input: string, _init?: RequestInit): Promise<Response> => {
		seen.push(input);
		const answer = route(new URL(input));
		if (answer && typeof answer === 'object' && 'status' in (answer as object)) {
			const { status, body } = answer as { status: number; body?: unknown };
			return new Response(JSON.stringify(body ?? {}), { status, headers: { 'content-type': 'application/json' } });
		}
		return new Response(JSON.stringify(answer), { status: 200, headers: { 'content-type': 'application/json' } });
	};
}
