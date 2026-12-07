/**
 * The Tron assets Almstins reads: the chain's own coin TRX (6 decimals, amounts counted in sun,
 * 1 TRX = 1,000,000 sun) and Tether's USDT token on Tron (TRC-20, 6 decimals). Only the one USDT
 * contract below is read, so a look-alike token that calls itself USDT is never counted or priced
 * as USDT. Other TRC-20 tokens are not read yet.
 */

import { CHAINS } from '@/lib/chains';

export const TRX_SYMBOL = CHAINS.tron.native.symbol;
export const TRX_DECIMALS = CHAINS.tron.native.decimals;

/** Tether's USDT contract on Tron (TRC-20), as Tether and Tronscan list it. */
export const TRON_USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
export const TRON_USDT_SYMBOL = 'USDT';
export const TRON_USDT_DECIMALS = 6;

/** A whole-number string of base units (sun, or a token's smallest unit) as a number of coins; null for anything else. */
export function unitsToAmount(units: unknown, decimals: number): number | null {
	const s = typeof units === 'number' && Number.isSafeInteger(units) ? String(units) : typeof units === 'string' ? units.trim() : '';
	if (!/^\d+$/.test(s)) return null;
	const padded = s.padStart(decimals + 1, '0');
	const int = padded.slice(0, padded.length - decimals);
	const frac = padded.slice(padded.length - decimals);
	const n = Number(`${int}.${frac}`);
	return Number.isFinite(n) ? n : null;
}
