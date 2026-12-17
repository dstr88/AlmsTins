/**
 * Which addresses belong to an exchange, worked out from the user's own records. Pure.
 *
 * An exchange's file rarely names the address coins arrived at, so there are two ways to learn it:
 *
 *   1. The same transaction. The wallet sent coins to an address, and the exchange's file lists a
 *      deposit of the same coin with the same transaction ID. That address is the exchange's, so it
 *      is shown without asking. A withdrawal works the same way round.
 *   2. The same coin, amount and time, when the file has no usable transaction ID. That is a good
 *      guess and only a guess: the page asks, and saves nothing until the user says yes.
 */

import { currentCoinSymbol } from '@/lib/chains';
import { normalizeTxHash } from '@/lib/tax/normalize';
import type { HistoryFact } from './activity';

export interface ExchangeAddressMatch {
	/** The address, in same-address form. */
	address: string;
	/** The exchange account it was matched to (cex:{source}:{account}). */
	accountKey: string;
}

export interface ExchangeAddressGuess extends ExchangeAddressMatch {
	/** The transfer the guess rests on. */
	direction: 'in' | 'out';
	asset: string;
	amount: number;
	at: string;
}

const HOUR = 3600_000;
/** How long an exchange can take to credit a deposit, or a withdrawal to arrive. */
const WINDOW_MS = 24 * HOUR;
/** Clocks and block times disagree by a little. */
const SLACK_MS = HOUR;
/** An exchange's file can round the amount. */
const ROUNDING = 0.0005;
/** A withdrawal can be listed with its fee inside: up to this much more than arrived. */
const WITHDRAWAL_FEE = 0.02;
/** Guesses shown per exchange account. */
export const MAX_GUESSES = 3;

const symbol = (asset: string) => {
	const s = currentCoinSymbol(asset.trim().toUpperCase());
	return s === 'WMATIC' ? 'POL' : s;
};

const CHAIN_HASH = /^(?:0x)?[0-9a-f]{64}$/i;

/** Kinds of exchange rows that are never a transfer of coins in or out of the exchange. */
const NOT_A_TRANSFER = /buy|sell|sale|trade|purchase|swap|convert|reward|interest|stak|earn|cashback|rebate|fee|income|dust/i;

/** Addresses matched to an exchange account by transaction ID. One address keeps its latest match. */
export function matchByTransaction(facts: readonly HistoryFact[]): Map<string, ExchangeAddressMatch> {
	const byHash = new Map<string, HistoryFact[]>();
	for (const f of facts) {
		if (!f.accountKey || !f.direction || !CHAIN_HASH.test(f.txHash.trim())) continue;
		const hash = normalizeTxHash(f.txHash);
		const list = byHash.get(hash);
		if (list) list.push(f);
		else byHash.set(hash, [f]);
	}
	const out = new Map<string, ExchangeAddressMatch>();
	if (!byHash.size) return out;
	for (const f of facts) {
		if (!f.walletId || !f.counterparty || !f.direction || f.call || !f.txHash) continue;
		const other = byHash
			.get(normalizeTxHash(f.txHash))
			?.find((e) => e.direction !== f.direction && symbol(e.asset) === symbol(f.asset));
		if (other) out.set(f.counterparty, { address: f.counterparty, accountKey: other.accountKey! });
	}
	return out;
}

function amountsAgree(wallet: HistoryFact, exchange: HistoryFact): boolean {
	const a = wallet.amount;
	const b = exchange.amount;
	if (!a || !b) return false;
	if (Math.abs(a - b) <= a * ROUNDING) return true;
	// Only a withdrawal carries the exchange's fee: it left as more than what arrived.
	return wallet.direction === 'in' && b > a && b <= a * (1 + WITHDRAWAL_FEE);
}

function timesAgree(wallet: HistoryFact, exchange: HistoryFact): boolean {
	const w = Date.parse(wallet.at);
	const e = Date.parse(exchange.at);
	if (!Number.isFinite(w) || !Number.isFinite(e)) return false;
	// A deposit is credited after it is sent; a withdrawal leaves before it arrives.
	const after = wallet.direction === 'out' ? e - w : w - e;
	return after >= -SLACK_MS && after <= WINDOW_MS;
}

/**
 * Addresses that look like an exchange's by coin, amount and time, for the user to confirm.
 * `skip` is every address already known (the user's wallets, saved entries, quarantined ones and
 * those matched by transaction). A transfer that fits two exchange rows, or an exchange row that
 * fits two addresses, is left out: there is no telling them apart.
 */
export function guessByAmount(facts: readonly HistoryFact[], skip: ReadonlySet<string>): ExchangeAddressGuess[] {
	const bySymbol = new Map<string, HistoryFact[]>();
	for (const f of facts) {
		if (!f.accountKey || !f.direction || !f.amount || NOT_A_TRANSFER.test(f.category)) continue;
		// Its transaction ID would have matched already.
		if (CHAIN_HASH.test(f.txHash.trim())) continue;
		const key = `${symbol(f.asset)}:${f.direction}`;
		const list = bySymbol.get(key);
		if (list) list.push(f);
		else bySymbol.set(key, [f]);
	}
	if (!bySymbol.size) return [];

	const claims = new Map<HistoryFact, Set<string>>();
	const found: { wallet: HistoryFact; exchange: HistoryFact }[] = [];
	for (const f of facts) {
		if (!f.walletId || !f.counterparty || !f.direction || f.call || !f.amount || skip.has(f.counterparty)) continue;
		const rows = bySymbol.get(`${symbol(f.asset)}:${f.direction === 'out' ? 'in' : 'out'}`);
		const fits = rows?.filter((e) => amountsAgree(f, e) && timesAgree(f, e)) ?? [];
		if (fits.length !== 1) continue;
		const claimed = claims.get(fits[0]) ?? new Set<string>();
		claimed.add(f.counterparty);
		claims.set(fits[0], claimed);
		found.push({ wallet: f, exchange: fits[0] });
	}

	const byAddress = new Map<string, ExchangeAddressGuess | null>();
	for (const { wallet, exchange } of found) {
		if (claims.get(exchange)!.size > 1) continue;
		const address = wallet.counterparty!;
		const before = byAddress.get(address);
		// Matched to two different exchange accounts: no guess at all.
		if (before === null || (before && before.accountKey !== exchange.accountKey)) {
			byAddress.set(address, null);
			continue;
		}
		if (before && before.at >= wallet.at) continue;
		byAddress.set(address, {
			address,
			accountKey: exchange.accountKey!,
			direction: wallet.direction as 'in' | 'out',
			asset: wallet.asset,
			amount: wallet.amount!,
			at: wallet.at,
		});
	}

	const perAccount = new Map<string, number>();
	return [...byAddress.values()]
		.filter((g): g is ExchangeAddressGuess => g !== null)
		.sort((a, b) => b.at.localeCompare(a.at))
		.filter((g) => {
			const n = (perAccount.get(g.accountKey) ?? 0) + 1;
			perAccount.set(g.accountKey, n);
			return n <= MAX_GUESSES;
		});
}
