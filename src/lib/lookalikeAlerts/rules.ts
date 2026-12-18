/**
 * Which look-alike addresses are news: worth one email each.
 *
 * What a look-alike is, and what counts as money really sent, are the address book's own rules
 * (src/lib/addressPoisoning.ts, src/lib/transferDoubt.ts), so the email and the Danger zone can't
 * disagree. A fake payment is no payment: it makes no address "paid", so it can't cause an email
 * about a real contact, and it doesn't stop one about the address it names.
 *
 * News means the look-alike's first transfer came while Almstins was already watching that wallet.
 * A wallet added with years of history, and everything stored before these emails existed, is old.
 *
 * Pure: the caller loads the transfers, the lists and the dates.
 */
import {
	findPaidLookalike, isLookalike, isPayment, paidAddresses, poisoningFindings, sameAddressKey, type AddressBookEntry, type PoisonTransfer,
} from '../addressPoisoning';

export type LookalikeScope = 'book' | 'agents';
export const LOOKALIKE_SCOPES: readonly LookalikeScope[] = ['book', 'agents'];

/** What the email says about one look-alike. Never its address. */
export interface LookalikeAbout {
	/** The saved contact it imitates, by the owner's own name; null for an address they paid and never named. */
	contact: string | null;
	/** Where it turned up: a wallet's id, or an agent's. */
	placeId: string;
	/** That wallet's or agent's name. */
	place: string;
	/** Its first transfer (ISO, UTC). */
	arrivedAt: string;
	/** The owner really sent money to it. */
	moneySent: boolean;
}

export interface LookalikeNews { address: string; about: LookalikeAbout }

/**
 * A wallet the history is about. `key` is what its transfers carry as their wallet; `id` and `name` are
 * what the email says: the wallet's own, or its agent's. Transfers before `addedAtMs` were there when
 * the wallet was added, also when the agent it belongs to is older.
 */
export interface Place { key: string; id: string; name: string; addedAtMs: number }

/**
 * A first transfer older than this when it is found isn't news any more. A wallet is read about once
 * a week while its owner is away, and one that couldn't be read for a while can take longer.
 */
export const NEWS_MAX_AGE_MS = 14 * 24 * 60 * 60_000;

/** The first of a look-alike's transfers, if it is news. Null when any of it came before the watching began. */
function firstIfNews(mine: readonly PoisonTransfer[], places: ReadonlyMap<string, Place>, sinceMs: number, nowMs: number): { place: Place; atMs: number } | null {
	let first: { place: Place | undefined; atMs: number } | null = null;
	for (const t of mine) {
		const atMs = Date.parse(t.at ?? '');
		// A transfer with no date could be from any time, so nothing can be called new.
		if (!Number.isFinite(atMs)) return null;
		if (!first || atMs < first.atMs) first = { atMs, place: t.wallet ? places.get(t.wallet) : undefined };
	}
	if (!first?.place) return null;
	const { place, atMs } = first;
	return atMs >= Math.max(sinceMs, place.addedAtMs) && atMs <= nowMs && nowMs - atMs <= NEWS_MAX_AGE_MS ? { place, atMs } : null;
}

const byCounterparty = (transfers: readonly PoisonTransfer[]): Map<string, PoisonTransfer[]> => {
	const out = new Map<string, PoisonTransfer[]>();
	for (const t of transfers) {
		const key = sameAddressKey(t.counterparty);
		if (key) out.set(key, [...(out.get(key) ?? []), t]);
	}
	return out;
};
const keysOf = (addresses: readonly string[]): Set<string> => new Set(addresses.map((a) => sameAddressKey(a)).filter((k): k is string => k !== null));
const newestLast = (news: LookalikeNews[]): LookalikeNews[] => news.sort((a, b) => a.about.arrivedAt.localeCompare(b.about.arrivedAt));

/**
 * New look-alikes in the account's own wallets. `handled` are the account's own wallets and the
 * addresses the user quarantined: those need no email.
 */
export function bookNews(o: {
	transfers: readonly PoisonTransfer[]; book: readonly AddressBookEntry[]; handled: readonly string[]; wallets: readonly Place[]; sinceMs: number; nowMs: number;
}): LookalikeNews[] {
	const handled = keysOf(o.handled);
	const places = new Map(o.wallets.map((w) => [w.key, w]));
	const transfers = byCounterparty(o.transfers);
	const news: LookalikeNews[] = [];
	for (const [address, f] of poisoningFindings(o.transfers, o.book)) {
		if (f.signal === 'dust-only' || handled.has(address)) continue;
		const mine = transfers.get(address) ?? [];
		const first = firstIfNews(mine, places, o.sinceMs, o.nowMs);
		if (!first) continue;
		news.push({ address, about: { contact: f.imitates?.label || null, placeId: first.place.id, place: first.place.name, arrivedAt: new Date(first.atMs).toISOString(), moneySent: mine.some(isPayment) } });
	}
	return newestLast(news);
}

/**
 * New look-alikes in the account's agents' wallets: of an address on any agent's list (one the owner
 * flagged is no reference), or of one an agent really paid. Left out are the addresses on a list, the
 * account's own wallets, and one an agent paid, since that payment has its own email
 * (src/lib/agentVault/alerts.ts).
 */
export function agentNews(o: {
	transfers: readonly PoisonTransfer[]; listed: readonly { address: string; flagged: boolean }[]; handled: readonly string[]; wallets: readonly Place[]; sinceMs: number; nowMs: number;
}): LookalikeNews[] {
	const known = keysOf([...o.listed.map((l) => l.address), ...o.handled]);
	const references = o.listed.filter((l) => !l.flagged).map((l) => l.address);
	const places = new Map(o.wallets.map((w) => [w.key, w]));
	const paid = paidAddresses(o.transfers);
	const news: LookalikeNews[] = [];
	for (const [address, mine] of byCounterparty(o.transfers)) {
		if (known.has(address) || mine.some(isPayment)) continue;
		if (!references.some((r) => isLookalike(address, r)) && !findPaidLookalike(address, paid)) continue;
		const first = firstIfNews(mine, places, o.sinceMs, o.nowMs);
		if (first) news.push({ address, about: { contact: null, placeId: first.place.id, place: first.place.name, arrivedAt: new Date(first.atMs).toISOString(), moneySent: false } });
	}
	return newestLast(news);
}
