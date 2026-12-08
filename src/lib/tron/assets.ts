/**
 * The Tron assets Almstins reads: the chain's own coin TRX (6 decimals, amounts counted in sun,
 * 1 TRX = 1,000,000 sun), Tether's USDT token on Tron (TRC-20, 6 decimals), and every other TRC-20
 * token. Anyone can deploy a TRC-20 contract and call its token USDT, so only Tether's own contract
 * below is USDT; every other token is stored as `SYMBOL@contract` (the XPR Network pattern,
 * src/lib/xpr/assets.ts), which can never be mistaken for, merged with or priced as a real coin of
 * the same ticker (the '@' is not a ticker character, so the price lookups skip it).
 */

import { CHAINS } from '@/lib/chains';
import { isTronAddress } from '@/lib/addressFormats';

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

/** The most decimals a TRC-20 token may declare and still be read. */
export const TRON_MAX_TOKEN_DECIMALS = 36;

/** A token's declared decimals when they can be read: a whole number from 0 to TRON_MAX_TOKEN_DECIMALS. */
export function tokenDecimals(value: unknown): number | null {
	const n = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
	return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= TRON_MAX_TOKEN_DECIMALS ? n : null;
}

/** A token's own symbol as stored: trimmed, inner spaces and '@' removed, uppercase, at most 24 characters; '?' when it has none. */
function cleanSymbol(symbol: unknown): string {
	const s = String(symbol ?? '').replace(/[\s@]+/g, '').toUpperCase().slice(0, 24);
	return s || '?';
}

/**
 * How a TRC-20 token is named in Almstins: 'USDT' for Tether's own contract, else
 * 'SYMBOL@contract' with the contract exactly as the chain writes it (base58 is case-sensitive).
 * Null when the contract is not a Tron address.
 */
export function tronTokenAsset(symbol: unknown, contract: unknown): string | null {
	const con = typeof contract === 'string' ? contract.trim() : '';
	if (!isTronAddress(con)) return null;
	if (con === TRON_USDT_CONTRACT) return TRON_USDT_SYMBOL;
	return `${cleanSymbol(symbol)}@${con}`;
}

/** The contract of a stored Tron asset name ('USDT' is Tether's, 'ABC@T…' is T…), or null for TRX or a name that is not one. */
export function tronContractOfAsset(asset: unknown): string | null {
	const a = String(asset ?? '').trim();
	if (a === TRON_USDT_SYMBOL) return TRON_USDT_CONTRACT;
	const at = a.lastIndexOf('@');
	const con = at > 0 ? a.slice(at + 1) : '';
	return isTronAddress(con) ? con : null;
}
