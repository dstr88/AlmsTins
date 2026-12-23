/**
 * The address book, arranged: which section every address belongs in and in what order
 * (claudeAddressBook-plan.html, approved by Donnie, Dec 17, 2026). Pure, and run in the browser,
 * so a name saved, a mark set or an address quarantined moves at once without a reload.
 *
 *   wallets     the user's own wallets and every address they named, most used first
 *   unnamed     addresses in the history nobody named yet
 *   exchanges   exchange and app accounts, each with the addresses that belong to the exchange
 *   apps        contracts and services: coins are not sent to them by hand
 *   danger      look-alikes, what the user quarantined, and what they marked "Do not send"
 *
 * An address is in exactly one section, and danger wins over everything. Connections are between
 * an address and the user's own wallets only.
 */

import type { VerifyLabel } from '@/lib/verifyLabels';
import { shortenAddress } from '@/lib/addressDisplay';
import { addressNetwork, type AddressNetwork } from '@/lib/addressNetwork';
import { sameAddressKey, isTrustedSource } from '@/lib/addressPoisoning';
import { isKnownTokenContract } from '@/lib/knownContracts';
import { parseWalletKey, isChainSource } from '@/lib/walletKey';
import { countsOnButton, type QuarantineEntry } from '@/lib/quarantineEntry';
import { OWN_WALLET_CATEGORIES } from '@/lib/addressLabelCategory';
import type { AddressActivity } from './activity';
import type { ExchangeAddressGuess } from './exchangeAddresses';

/** A saved address, as GET /api/address-labels returns it. */
export interface AddressLabel {
	id: string;
	address: string;
	label: string;
	source: string;
	category?: string | null;
	chain?: string | null;
	notes?: string | null;
	phone_number?: string | null;
	/** "Do not send": the user's own reminder (src/lib/addressLabels/doNotSend.ts). */
	do_not_send?: boolean;
}

/** One of the user's wallets, with what its own history says. */
export interface DirectoryWallet {
	id: string;
	address: string;
	label: string | null;
	chains?: string[];
	count: number;
	lastAt: string;
}

/** An exchange or app account whose file was imported. */
export interface DirectoryAccount {
	/** cex:{source}:{account} */
	key: string;
	source: string;
	/** The exchange: "Coinbase". */
	exchange: string;
	/** The account, as the rest of the app names it: "Coinbase", "Coinbase · Account #2". */
	name: string;
	count: number;
	lastAt: string;
}

/** What the server works out from the account's records (./server/addressDirectory.ts). */
export interface DirectoryData {
	/** False when the history could not be read; `tooLarge` says why. */
	known: boolean;
	tooLarge: boolean;
	addresses: AddressActivity[];
	wallets: DirectoryWallet[];
	accounts: DirectoryAccount[];
	/** Addresses matched to an account by transaction ID, as [address key, account key]. */
	matched: [string, string][];
	guesses: ExchangeAddressGuess[];
	/** Names Almstins gives well-known addresses for everyone: [address key, name, category]. */
	wellKnown: [string, string, string][];
	/** Almstins Verify labels, for the addresses that have one: [address key, label]. */
	badges: [string, VerifyLabel][];
	/** Unnamed addresses left out because only the most used are sent to the page. */
	unnamedLeftOut: number;
}

export const EMPTY_DIRECTORY: DirectoryData = {
	known: false, tooLarge: false, addresses: [], wallets: [], accounts: [], matched: [], guesses: [], wellKnown: [], badges: [], unnamedLeftOut: 0,
};

/** What an address is, which decides what its window offers (a QR code or a warning). */
export type EntryKind = 'own' | 'saved' | 'unnamed' | 'exchange' | 'app' | 'danger';

export interface DirectoryEntry {
	/** Unique on the page. */
	id: string;
	kind: EntryKind;
	address: string;
	/** The user's name for it, or Almstins' name for a well-known address, or null. */
	name: string | null;
	network: AddressNetwork | null;
	label: AddressLabel | null;
	/** The wallet row's id, when it is the user's own. */
	walletId: string | null;
	/** Transfers, or null when the history could not be read. */
	count: number | null;
	sent: number;
	received: number;
	calls: number;
	lastAt: string;
	/** Own wallet: what it sends to and is paid from. Any other: the user's wallets that paid it, and that it paid. */
	out: string[];
	in: string[];
	badge: VerifyLabel | null;
	/** The exchange it belongs to, on an exchange address. */
	exchange: string | null;
	/** The quarantine entry, on an address that is there. */
	quarantine: QuarantineEntry | null;
}

export interface ExchangeGroup {
	id: string;
	/** Null for an exchange known only by an address the user saved. */
	account: DirectoryAccount | null;
	name: string;
	/** "Coinbase", for the sentences about whose address it is. Null when only a saved name is known. */
	exchange: string | null;
	/** An app whose file was imported but whose coins the user holds themselves (Exodus). */
	selfCustody: boolean;
	/** The saved entry the transfer matcher made for the account, if any. */
	label: AddressLabel | null;
	addresses: DirectoryEntry[];
	guesses: ExchangeAddressGuess[];
	out: string[];
	in: string[];
}

export interface AddressBookSections {
	wallets: DirectoryEntry[];
	unnamed: DirectoryEntry[];
	exchanges: ExchangeGroup[];
	apps: DirectoryEntry[];
	danger: DirectoryEntry[];
	/** Addresses that only ever sent dust: listed on the Quarantine page, and opened from a link as danger. */
	dust: DirectoryEntry[];
}

const APP_CATEGORIES = new Set(['defi', 'bridge']);
const OWN = new Set<string>(OWN_WALLET_CATEGORIES);
/** Files from apps where the coins stay in the user's own hands. */
const SELF_CUSTODY_SOURCES = new Set(['exodus']);
/**
 * Records with a source that is no exchange: the user's own manual entries, Aave's (aave_polygon,
 * ...), and a plain "wallet" source with no wallet attached (it showed as "Wallet (unassigned)").
 */
const notAnExchange = (source: string): boolean =>
	isChainSource(source) || source === 'manual' || source === 'wallet' || source.startsWith('aave');
const NULL_ADDRESS = /^0x0{40}$/;

const compact = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Most used first, then the most recent, then by name so the order never jumps about. */
export function byUse(a: DirectoryEntry, b: DirectoryEntry): number {
	return (b.count ?? 0) - (a.count ?? 0) || b.lastAt.localeCompare(a.lastAt) || (a.name ?? a.address).localeCompare(b.name ?? b.address);
}

/** The most recently used first: the one a row shows before "Show more". */
const byDate = (a: DirectoryEntry, b: DirectoryEntry): number => b.lastAt.localeCompare(a.lastAt) || byUse(a, b);

/** An empty row for something that is no exchange has nothing to say. Its records stay in the history. */
function saysNothing(g: ExchangeGroup): boolean {
	const source = g.account?.source ?? (g.id.startsWith('cex:') ? g.id.split(':')[1] : '');
	return g.addresses.length === 0 && g.guesses.length === 0 && notAnExchange(source);
}

/** Look-alikes first in the Danger zone, then what the user quarantined, then "Do not send". */
const dangerRank = (e: DirectoryEntry): number => (e.quarantine ? (countsOnButton(e.quarantine) ? 0 : 1) : 2);

/** The null address: where tokens are minted from and burned to. Nobody can spend from it. */
export function isNullAddress(address: string): boolean {
	return NULL_ADDRESS.test(address.toLowerCase());
}

export function buildAddressBook(input: {
	labels: readonly AddressLabel[];
	quarantine: readonly QuarantineEntry[];
	data: DirectoryData;
}): AddressBookSections {
	const { labels, quarantine, data } = input;
	const activity = new Map(data.addresses.map((a) => [a.address, a]));
	const badges = new Map(data.badges);
	const matched = new Map(data.matched);
	const wellKnown = new Map(data.wellKnown.map(([key, name, category]) => [key, { name, category }]));
	const accounts = new Map(data.accounts.map((a) => [a.key, a]));
	const walletById = new Map(data.wallets.map((w) => [w.id, w]));
	const ownByKey = new Map<string, DirectoryWallet>();
	for (const w of data.wallets) {
		const key = sameAddressKey(w.address);
		if (key) ownByKey.set(key, w);
	}
	const inQuarantine = new Map<string, QuarantineEntry>();
	for (const q of quarantine) {
		const key = sameAddressKey(q.address);
		if (key && !ownByKey.has(key)) inQuarantine.set(key, q);
	}

	const walletName = (id: string): string | null => {
		const w = walletById.get(id);
		return w ? w.label || shortenAddress(w.address) : null;
	};
	const names = (a: AddressActivity | undefined, side: 'sent' | 'received', self?: string): string[] => {
		if (!a) return [];
		return a.links
			.filter((l) => l[side] > 0 && l.walletId !== self)
			.sort((x, y) => y[side] - x[side])
			.map((l) => walletName(l.walletId))
			.filter((n): n is string => !!n);
	};

	const entry = (fields: Pick<DirectoryEntry, 'id' | 'kind' | 'address' | 'name'> & Partial<DirectoryEntry>): DirectoryEntry => {
		const key = sameAddressKey(fields.address);
		const a = key ? activity.get(key) : undefined;
		return {
			network: addressNetwork(fields.address),
			label: null,
			walletId: null,
			count: data.known ? (a ? a.sent + a.received + a.calls : 0) : null,
			sent: a?.sent ?? 0,
			received: a?.received ?? 0,
			calls: a?.calls ?? 0,
			lastAt: a?.lastAt ?? '',
			out: names(a, 'sent'),
			in: names(a, 'received'),
			badge: (key && badges.get(key)) || null,
			exchange: null,
			quarantine: null,
			...fields,
		};
	};

	const wallets: DirectoryEntry[] = [];
	const unnamed: DirectoryEntry[] = [];
	const apps: DirectoryEntry[] = [];
	const danger: DirectoryEntry[] = [];
	const groups = new Map<string, ExchangeGroup>();

	// ── Exchange and app accounts ──
	for (const a of data.accounts) {
		groups.set(a.key, {
			id: a.key, account: a, name: a.name, exchange: a.exchange,
			selfCustody: SELF_CUSTODY_SOURCES.has(a.source), label: null, addresses: [], guesses: [], out: [], in: [],
		});
	}
	const accountFor = (name: string): DirectoryAccount | null => {
		const n = compact(name);
		const same = data.accounts.filter((a) => !SELF_CUSTODY_SOURCES.has(a.source) && n.includes(compact(a.exchange)));
		return same.find((a) => compact(a.name) === n) ?? same[0] ?? null;
	};
	const addExchangeAddress = (e: DirectoryEntry, accountKey: string | null) => {
		const account = (accountKey ? accounts.get(accountKey) : null) ?? accountFor(e.name ?? '');
		const id = account?.key ?? `name:${compact(e.name ?? '') || e.id}`;
		let g = groups.get(id);
		if (!g) {
			const name = e.name ?? e.address;
			g = { id, account: null, name, exchange: null, selfCustody: false, label: null, addresses: [], guesses: [], out: [], in: [] };
			groups.set(id, g);
		}
		g.addresses.push({ ...e, exchange: g.exchange });
	};

	// ── The user's own wallets ──
	const labelByKey = new Map<string, AddressLabel>();
	for (const l of labels) {
		const key = sameAddressKey(l.address);
		if (key && !labelByKey.has(key)) labelByKey.set(key, l);
	}
	for (const w of data.wallets) {
		if (w.address.toLowerCase().startsWith('cex:')) continue; // an exchange account's mirror row
		const key = sameAddressKey(w.address);
		const label = key ? labelByKey.get(key) ?? null : null;
		const e = entry({
			id: `wallet:${w.id}`, kind: 'own', address: w.address, name: w.label || label?.label || null, label, walletId: w.id,
			count: data.known ? w.count : null, lastAt: w.lastAt, out: [], in: [],
		});
		if (label?.do_not_send) danger.push({ ...e, kind: 'danger' });
		else wallets.push(e);
	}

	// ── Saved addresses ──
	for (const l of labels) {
		const address = l.address.trim();
		if (address.toLowerCase().startsWith('cex:')) {
			const parsed = parseWalletKey(address);
			const key = parsed?.kind === 'cex' ? `cex:${parsed.source}:${parsed.accountId ?? 'unassigned'}` : address;
			const g = groups.get(key);
			if (g) g.label = l;
			else groups.set(key, { id: key, account: null, name: l.label, exchange: null, selfCustody: parsed?.kind === 'cex' && SELF_CUSTODY_SOURCES.has(parsed.source), label: l, addresses: [], guesses: [], out: [], in: [] });
			continue;
		}
		const key = sameAddressKey(address);
		if (key && ownByKey.has(key)) continue;
		// A saved address the user never confirmed themselves (made by the transfer matcher) can be in
		// quarantine. It is listed there, or in the Danger zone, and never as a place to send to.
		if (key && inQuarantine.has(key) && !isTrustedSource(l.source)) continue;
		const category = l.category ?? '';
		const base = { id: l.id, address: l.address, name: l.label, label: l };
		if (l.do_not_send) danger.push(entry({ ...base, kind: 'danger' }));
		else if (key && matched.has(key)) addExchangeAddress(entry({ ...base, kind: 'exchange' }), matched.get(key)!);
		else if (category === 'exchange') addExchangeAddress(entry({ ...base, kind: 'exchange' }), null);
		else if (APP_CATEGORIES.has(category)) apps.push(entry({ ...base, kind: 'app' }));
		// Saved as "Personal Wallet" but not one of the tracked wallets: still the user's own.
		else wallets.push(entry({ ...base, kind: OWN.has(category) ? 'own' : 'saved' }));
	}

	// ── Everything else in the history ──
	const guessed = new Set(data.guesses.map((g) => g.address));
	for (const a of data.addresses) {
		const key = a.address;
		if (ownByKey.has(key) || labelByKey.has(key) || inQuarantine.has(key) || guessed.has(key)) continue;
		const known = wellKnown.get(key);
		if (matched.has(key)) {
			addExchangeAddress(entry({ id: key, kind: 'exchange', address: key, name: null }), matched.get(key)!);
		} else if (known?.category === 'exchange') {
			addExchangeAddress(entry({ id: key, kind: 'exchange', address: key, name: known.name }), null);
		} else if (known || isNullAddress(key) || isKnownTokenContract(key) || (a.calls > 0 && a.sent === 0 && a.received === 0)) {
			apps.push(entry({ id: key, kind: 'app', address: key, name: known?.name ?? null }));
		} else {
			unnamed.push(entry({ id: key, kind: 'unnamed', address: key, name: null }));
		}
	}

	// ── Danger zone ──
	const dust: DirectoryEntry[] = [];
	for (const [key, q] of inQuarantine) {
		const e = entry({ id: `q:${key}`, kind: 'danger', address: q.address, name: null, quarantine: q, count: q.transfers });
		if (!q.byUser && q.signal === 'dust-only') dust.push(e);
		else danger.push(e);
	}

	for (const g of data.guesses) {
		const group = groups.get(g.accountKey);
		if (group && !labelByKey.has(g.address) && !inQuarantine.has(g.address)) group.guesses.push(g);
	}

	// ── Connections of the user's own wallets and of the exchanges ──
	// The same links read from the other end: every named address that dealt with the wallet.
	const groupList = [...groups.values()];
	const named: { name: string; address: string }[] = [
		...wallets.filter((e) => e.name).map((e) => ({ name: e.name!, address: e.address })),
		...apps.filter((e) => e.name).map((e) => ({ name: e.name!, address: e.address })),
		...groupList.flatMap((g) => g.addresses.map((e) => ({ name: g.name, address: e.address }))),
	];
	const touching = new Map<string, { out: Map<string, number>; in: Map<string, number> }>();
	for (const n of named) {
		const key = sameAddressKey(n.address);
		const a = key ? activity.get(key) : undefined;
		for (const l of a?.links ?? []) {
			if (key && ownByKey.get(key)?.id === l.walletId) continue;
			let t = touching.get(l.walletId);
			if (!t) touching.set(l.walletId, (t = { out: new Map(), in: new Map() }));
			if (l.sent) t.out.set(n.name, (t.out.get(n.name) ?? 0) + l.sent);
			if (l.received) t.in.set(n.name, (t.in.get(n.name) ?? 0) + l.received);
		}
	}
	const ranked = (m: Map<string, number> | undefined) => [...(m ?? [])].sort((a, b) => b[1] - a[1]).map(([name]) => name);
	for (const e of wallets) {
		if (!e.walletId) continue;
		const t = touching.get(e.walletId);
		e.out = ranked(t?.out);
		e.in = ranked(t?.in);
	}
	for (const g of groupList) {
		g.addresses.sort(byUse);
		g.out = [...new Set(g.addresses.flatMap((e) => e.out))];
		g.in = [...new Set(g.addresses.flatMap((e) => e.in))];
		g.addresses.sort(byDate);
	}

	const groupUse = (g: ExchangeGroup) => g.account?.count ?? g.addresses.reduce((n, e) => n + (e.count ?? 0), 0);
	return {
		wallets: wallets.sort(byUse),
		unnamed: unnamed.sort(byUse),
		exchanges: groupList.filter((g) => !saysNothing(g)).sort((a, b) => groupUse(b) - groupUse(a) || a.name.localeCompare(b.name)),
		apps: apps.sort(byUse),
		danger: danger.sort((a, b) => dangerRank(a) - dangerRank(b) || byUse(a, b)),
		dust,
	};
}

/** Every entry a link can open. The quarantined ones come first: danger wins over a saved name. */
export function allEntries(s: AddressBookSections): DirectoryEntry[] {
	return [...s.danger, ...s.dust, ...s.wallets, ...s.unnamed, ...s.exchanges.flatMap((g) => g.addresses), ...s.apps];
}

/** The entry for an address, or a stand-in for one the page did not receive. Null when it isn't an address. */
export function entryFor(s: AddressBookSections, address: string): DirectoryEntry | null {
	const key = sameAddressKey(address);
	if (!key) return null;
	const found = allEntries(s).find((e) => sameAddressKey(e.address) === key);
	if (found) return found;
	return {
		// A contract that wasn't sent to the page is still a contract: no QR code for it.
		id: key, kind: isNullAddress(key) || isKnownTokenContract(key) ? 'app' : 'unnamed', address: key, name: null, network: addressNetwork(key), label: null, walletId: null,
		count: null, sent: 0, received: 0, calls: 0, lastAt: '', out: [], in: [], badge: null, exchange: null, quarantine: null,
	};
}

/** True when an entry matches what was typed in the search box: name, address, notes or phone number. */
export function matchesSearch(e: Pick<DirectoryEntry, 'name' | 'address' | 'label' | 'exchange'>, query: string): boolean {
	const q = query.trim().toLowerCase();
	if (!q) return true;
	return [e.name, e.address, e.exchange, e.label?.label, e.label?.notes, e.label?.phone_number, e.label?.chain].some((v) => !!v && v.toLowerCase().includes(q));
}

/** The sections with only what matches the search. */
export function searchSections(s: AddressBookSections, query: string): AddressBookSections {
	if (!query.trim()) return s;
	const q = query.trim().toLowerCase();
	const keep = (list: DirectoryEntry[]) => list.filter((e) => matchesSearch(e, query));
	return {
		...s,
		wallets: keep(s.wallets),
		unnamed: keep(s.unnamed),
		apps: keep(s.apps),
		danger: keep(s.danger),
		exchanges: s.exchanges.filter((g) => g.name.toLowerCase().includes(q) || (g.exchange ?? '').toLowerCase().includes(q) || keep(g.addresses).length > 0),
	};
}
