/**
 * What "Sync addresses now" on the Addresses page says when it is done
 * (src/components/dashboard/addressBook/SyncAddresses.tsx). Pure, except for the two functions that
 * take the browser's store.
 *
 * The rule: "Up to date. No new look-alikes." only when every wallet was read to the end, on every
 * network it is tagged with, and the look-alike check itself could run. Anything short of that says
 * what is missing, so a failed check never reads as a clean one.
 *
 * The page reloads after a sync, so that the Danger zone and every date on it are fresh. What the
 * sync did, and which look-alikes were on the page before it, cross the reload in this tab's
 * session storage: short codes, never addresses, read once.
 */

import { CHAINS, SYNC_ALL_CHAINS, chainInfo, normalizeChain, type ChainId } from '@/lib/chains';
import { chainNames, syncFailures } from '@/lib/sync/syncReport';
import type { SyncAddressesLocale } from '@/i18n/components/syncAddresses';

export interface SyncedWallet {
	id: string;
	address: string;
	chains?: readonly string[];
}

export interface SyncOutcome {
	/** At least one wallet and network was read. */
	anySynced: boolean;
	/** Wallets with a network that could not be read, and those networks' ids. */
	failed: number;
	failedChains: string[];
	/** Wallets not started, or read only part of the way: the next press goes on with them. */
	unfinished: number;
	/** Wallets on a network this sync does not read, and those networks' ids. */
	uncovered: number;
	uncoveredChains: string[];
	/** The cost basis was worked out again. */
	rebuilt: boolean;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const READ: ReadonlySet<string> = new Set(SYNC_ALL_CHAINS);

/** A wallet that only holds entries added by hand: it has no address, so there is nothing to read. */
const byHand = (w: SyncedWallet) => w.address.startsWith('custom_');

/** The networks a wallet is tagged with that the sync does not read. */
function unreadChains(w: SyncedWallet): ChainId[] {
	return (w.chains ?? []).map((c) => normalizeChain(c)).filter((c): c is ChainId => !!c && chainInfo(c) !== null && !READ.has(c));
}

/** Reads the answer of POST /api/wallets/sync-all, or null when it can't be read. */
export function readSyncAnswer(answer: unknown, wallets: readonly SyncedWallet[]): SyncOutcome | null {
	if (!isObj(answer) || !Array.isArray(answer.perWallet)) return null;
	const perWallet = answer.perWallet.filter(isObj);
	const f = syncFailures(answer);

	const isFailed = (w: Obj) => Boolean(w.error) || chainsOf(w).some((c) => c.ok === false || (Boolean(c.error) && c.ok !== true));
	const partial = perWallet.filter((w) => !w.skippedReason && !isFailed(w) && chainsOf(w).some((c) => c.complete === false)).length;

	const skipped = new Set(perWallet.filter((w) => w.skippedReason === 'not_evm_address').map((w) => String(w.walletId)));
	const chains = new Set<string>();
	let uncovered = 0;
	for (const w of wallets) {
		if (byHand(w)) continue;
		const unread = unreadChains(w);
		if (unread.length === 0 && !skipped.has(w.id)) continue;
		uncovered += 1;
		for (const c of unread) chains.add(c);
	}

	return {
		anySynced: f.anySynced,
		failed: f.failedWallets,
		failedChains: f.failedChains,
		unfinished: f.deferredWallets + partial,
		uncovered,
		uncoveredChains: [...chains],
		rebuilt: false,
	};
}

function chainsOf(w: Obj): Obj[] {
	return Array.isArray(w.chains) ? w.chains.filter(isObj) : [];
}

/** The look-alikes the page can see. `checked` is false when the history or the quarantine couldn't be read. */
export interface LookalikeView {
	checked: boolean;
	/** The history is over the size the page reads, so trying again won't help. */
	tooLarge: boolean;
	/** One short code per look-alike (codeOf). */
	codes: readonly string[];
}

export interface SyncMessage {
	tone: 'good' | 'warn' | 'danger';
	lines: string[];
	/** The words of the link to the Danger zone, when there is a look-alike to see there. */
	link: string | null;
}

/** What is missing from the sync, one sentence each; empty when nothing is. */
function gaps(o: SyncOutcome, t: SyncAddressesLocale, lang: string): string[] {
	const names = (ids: string[]) => (ids.length ? chainNames(ids, lang) : null);
	const out: string[] = [];
	if (o.failed > 0) out.push(t.failed(o.failed, names(o.failedChains)));
	if (o.unfinished > 0) out.push(t.unfinished(o.unfinished));
	if (o.uncovered > 0) out.push(t.uncovered(o.uncovered, names(o.uncoveredChains)));
	return out;
}

/** When nothing could be read there is nothing to reload for: the page stays and says this. */
export function nothingReadMessage(o: SyncOutcome, t: SyncAddressesLocale, lang: string): SyncMessage {
	const head = o.failed > 0 || o.unfinished > 0 ? t.nothingRead : t.nothingToRead;
	return { tone: 'warn', lines: [head, ...gaps(o, t, lang)], link: null };
}

/** The result, once the page has loaded again. `seen` is null when the page before it couldn't check for look-alikes. */
export function syncMessage(o: SyncOutcome, seen: readonly string[] | null, now: LookalikeView, t: SyncAddressesLocale, lang: string): SyncMessage {
	const missing = gaps(o, t, lang);
	const books = o.rebuilt ? [] : [t.notRebuilt];
	if (!now.checked) {
		return { tone: 'warn', lines: [now.tooLarge ? t.tooLarge : t.notChecked, ...missing, ...books], link: null };
	}
	const before = new Set(seen ?? []);
	const fresh = now.codes.filter((c) => !before.has(c)).length;
	if (fresh > 0) {
		// Without a list from before, these may be old ones: they are counted, not called new.
		return { tone: 'danger', lines: [seen ? t.found(fresh) : t.present(fresh), ...missing, ...books], link: t.seeDanger(fresh) };
	}
	if (missing.length > 0) return { tone: 'warn', lines: [t.noneSoFar, ...missing, ...books], link: null };
	return books.length > 0 ? { tone: 'warn', lines: [t.noneNew, ...books], link: null } : { tone: 'good', lines: [t.clean], link: null };
}

// ── Across the reload ──

export const SYNC_RESULT_KEY = 'almstins-address-sync';
/** Older than this and it isn't about the page that just loaded. */
const KEEP_MS = 5 * 60_000;

export interface CarriedSync {
	outcome: SyncOutcome;
	seen: string[] | null;
}

/** False when the browser keeps nothing for this page. */
export function carrySync(store: Pick<Storage, 'setItem'>, sync: CarriedSync, at: number): boolean {
	try {
		store.setItem(SYNC_RESULT_KEY, JSON.stringify({ ...sync, at }));
		return true;
	} catch {
		return false;
	}
}

/** The sync that finished just before this load, or null. Reading it clears it. */
export function takeSync(store: Pick<Storage, 'getItem' | 'removeItem'>, at: number): CarriedSync | null {
	try {
		const raw = store.getItem(SYNC_RESULT_KEY);
		if (!raw) return null;
		store.removeItem(SYNC_RESULT_KEY);
		const v: unknown = JSON.parse(raw);
		if (!isObj(v) || !isObj(v.outcome) || typeof v.at !== 'number' || at - v.at > KEEP_MS) return null;
		const o = v.outcome;
		const count = (n: unknown) => (typeof n === 'number' && n > 0 ? n : 0);
		// Only ids of networks Almstins knows: this text is shown.
		const ids = (list: unknown) => (Array.isArray(list) ? list.map(String).filter((c) => Object.hasOwn(CHAINS, c)) : []);
		return {
			outcome: {
				anySynced: o.anySynced === true,
				failed: count(o.failed),
				failedChains: ids(o.failedChains),
				unfinished: count(o.unfinished),
				uncovered: count(o.uncovered),
				uncoveredChains: ids(o.uncoveredChains),
				rebuilt: o.rebuilt === true,
			},
			seen: Array.isArray(v.seen) ? v.seen.map(String) : null,
		};
	} catch {
		return null;
	}
}
