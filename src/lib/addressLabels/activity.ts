/**
 * What the account's own history says about each address, for the address book: how often it was
 * used, when last, and which of the user's own wallets dealt with it. Pure: no database, no
 * network. The rows are the account's history (src/lib/historyRows.ts), loaded by
 * ./server/addressActivity.ts; the page is drawn from the result by ./directory.ts.
 *
 * Nothing here says who is behind an address. A connection is only ever between an address and the
 * user's own wallets, in the names the user gave them.
 */

import { sameAddressKey } from '@/lib/addressPoisoning';
import { nativeSymbol } from '@/lib/chains';
import type { HistoryRow } from '@/lib/historyRows';
import { cexWalletKey } from '@/lib/walletKey';

/** One history row, cut down to what the address book needs. */
export interface HistoryFact {
	/** The wallet's row id, or null for an exchange account or a row with no wallet. */
	walletId: string | null;
	/** The exchange account's key (cex:{source}:{account}), or null for a wallet. */
	accountKey: string | null;
	source: string;
	direction: 'in' | 'out' | '';
	asset: string;
	amount: number | null;
	txHash: string;
	/** ISO, or '' when the row has no date. */
	at: string;
	/** The other address, in same-address form, or null. */
	counterparty: string | null;
	category: string;
	/** A call that moved no coin of its own: an approval, a claim, a swap's native leg. */
	call: boolean;
}

/** How one of the user's wallets dealt with an address. */
export interface AddressLink {
	walletId: string;
	/** Transfers from the wallet to the address. */
	sent: number;
	/** Transfers from the address to the wallet. */
	received: number;
}

export interface AddressActivity {
	address: string;
	sent: number;
	received: number;
	/** Transactions sent to it that moved no coins (a contract call). */
	calls: number;
	lastAt: string;
	links: AddressLink[];
}

export interface PlaceActivity {
	count: number;
	lastAt: string;
}

/** A history row as a fact, or null when it has nothing to say (failed, or a token row worth 0). */
export function factOf(row: HistoryRow): HistoryFact | null {
	if (row.failed) return null;
	const n = row.amount === '' ? null : Math.abs(Number(row.amount));
	const amount = n !== null && Number.isFinite(n) ? n : null;
	const native = nativeSymbol(row.chain);
	const isNative = !!native && row.asset.toUpperCase() === native.toUpperCase();
	const wallet = row.ref.kind === 'wallet';
	// A token transfer of zero is how look-alike addresses are planted in a history: anyone can
	// write one, in the user's name. It is never counted as the user's own use of an address.
	if (amount === 0 && wallet && !isNative) return null;
	// The same trick with a made-up token and a real-looking amount, or a send nothing shows the
	// user made (src/lib/transferDoubt.ts).
	if (row.direction === 'out' && row.doubt) return null;
	return {
		walletId: row.ref.kind === 'wallet' ? row.ref.walletId : null,
		accountKey: row.ref.kind === 'account' ? cexWalletKey(row.ref.source, row.ref.accountId) : null,
		source: row.source,
		direction: row.direction === 'in' || row.direction === 'out' ? row.direction : '',
		asset: row.asset,
		amount,
		txHash: row.txHash,
		at: row.sortKey,
		counterparty: sameAddressKey(row.counterparty),
		category: row.category,
		call: wallet && isNative && amount === 0,
	};
}

const later = (a: string, b: string) => (a > b ? a : b);

/** Every address in the history, by same-address key. */
export function activityByAddress(facts: readonly HistoryFact[]): Map<string, AddressActivity> {
	const out = new Map<string, AddressActivity & { byWallet: Map<string, AddressLink> }>();
	for (const f of facts) {
		if (!f.counterparty || !f.direction) continue;
		let a = out.get(f.counterparty);
		if (!a) {
			a = { address: f.counterparty, sent: 0, received: 0, calls: 0, lastAt: '', links: [], byWallet: new Map() };
			out.set(f.counterparty, a);
		}
		a.lastAt = later(f.at, a.lastAt);
		if (f.call) {
			if (f.direction === 'out') a.calls++;
			continue;
		}
		if (f.direction === 'out') a.sent++;
		else a.received++;
		if (!f.walletId) continue;
		let link = a.byWallet.get(f.walletId);
		if (!link) {
			link = { walletId: f.walletId, sent: 0, received: 0 };
			a.byWallet.set(f.walletId, link);
			a.links.push(link);
		}
		if (f.direction === 'out') link.sent++;
		else link.received++;
	}
	return new Map([...out].map(([key, { byWallet: _drop, ...a }]) => [key, a]));
}

function tally(facts: readonly HistoryFact[], keyOf: (f: HistoryFact) => string | null): Map<string, PlaceActivity> {
	const out = new Map<string, PlaceActivity>();
	for (const f of facts) {
		const key = keyOf(f);
		if (!key) continue;
		const a = out.get(key) ?? { count: 0, lastAt: '' };
		a.count++;
		a.lastAt = later(f.at, a.lastAt);
		out.set(key, a);
	}
	return out;
}

/** The user's own wallets, by wallet row id. */
export const activityByWallet = (facts: readonly HistoryFact[]) => tally(facts, (f) => f.walletId);

/** The exchange and app accounts whose files were imported, by account key. */
export const activityByAccount = (facts: readonly HistoryFact[]) => tally(facts, (f) => f.accountKey);
