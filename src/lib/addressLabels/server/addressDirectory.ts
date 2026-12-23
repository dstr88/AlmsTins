/**
 * What the Addresses page needs to arrange the address book (../directory.ts): the activity of
 * every address, wallet and account in the account's own history, the exchange addresses found in
 * it, and which addresses carry an Almstins Verify label. Server only; every query is the tenant's
 * own. Nothing is asked of an outside service.
 *
 * Never throws: when something can't be read the page still lists the saved addresses, without
 * counts or dates, and says so.
 */

import { db } from '@/lib/db';
import { getHistoryExport } from '@/i18n/historyExport';
import type { Lang } from '@/lib/i18n/locale';
import { accountHistory } from '@/lib/accountHistory';
import type { HistoryRow } from '@/lib/historyRows';
import { sameAddressKey } from '@/lib/addressPoisoning';
import { importSourceDisplayName } from '@/lib/importSource';
import { lookupVerifiedAddress } from '@/lib/verifyEntities';
import { labelForLevel, type VerifyLabel } from '@/lib/verifyLabels';
import { loadWalletDirectory, resolveWalletRef } from '@/lib/walletIdentity';
import { isChainSource, parseWalletKey } from '@/lib/walletKey';
import { activityByAccount, activityByAddress, activityByWallet, factOf, type HistoryFact } from '../activity';
import { EMPTY_DIRECTORY, type AddressLabel, type DirectoryAccount, type DirectoryData } from '../directory';
import { guessByAmount, matchByTransaction } from '../exchangeAddresses';
import type { QuarantineEntry } from '@/lib/quarantineEntry';

/** Unnamed addresses sent to the page: the most used ones. The rest are counted. */
export const MAX_UNNAMED = 500;
/** Verify lookups one page load may make: only addresses already known to have a record are asked about. */
const MAX_BADGE_LOOKUPS = 40;

const str = (v: unknown): string => (v == null ? '' : String(v));

interface PageWallet {
	id: string;
	address: string;
	label: string | null;
	chains?: string[];
}

/** Almstins' own names for well-known addresses (global_address_labels). Read alongside the history. */
async function wellKnownRows(): Promise<Record<string, unknown>[]> {
	const res = await db.execute({ sql: 'SELECT address, label, category FROM global_address_labels', args: [] });
	return res.rows as Record<string, unknown>[];
}

/** The well-known names of the addresses asked about. Pure. */
function wellKnownNames(keys: readonly string[], rows: readonly Record<string, unknown>[]): [string, string, string][] {
	if (!keys.length) return [];
	const wanted = new Set(keys);
	const out = new Map<string, [string, string, string]>();
	for (const r of rows) {
		const key = sameAddressKey(str(r.address));
		const label = str(r.label).trim();
		if (key && label && wanted.has(key) && !out.has(key)) out.set(key, [key, label, str(r.category).trim().toLowerCase()]);
	}
	return [...out.values()];
}

/**
 * The Verify label of each address that has one. Two cheap questions first find the few addresses
 * with a record at all; only those go through the full lookup the public checkers use, so the
 * badge here always says what they say.
 */
async function verifyBadges(keys: readonly string[]): Promise<[string, VerifyLabel][]> {
	if (!keys.length) return [];
	const wanted = new Set(keys);
	const lowered = [...new Set(keys.map((k) => k.toLowerCase()))];
	const marks = lowered.map(() => '?').join(', ');
	const [proven, listed] = await Promise.all([
		db.execute({ sql: `SELECT DISTINCT value AS address FROM verify_destinations WHERE kind = 'address' AND proof_status = 'proven' AND lower(value) IN (${marks})`, args: lowered }),
		db.execute({ sql: `SELECT DISTINCT address FROM verified_address_mirror WHERE lower(address) IN (${marks})`, args: lowered }),
	]);
	const hits = new Set<string>();
	for (const r of [...proven.rows, ...listed.rows] as Record<string, unknown>[]) {
		const key = sameAddressKey(str(r.address));
		if (key && wanted.has(key)) hits.add(key);
	}
	// Asked all at once: one after another, each lookup's round trips to the database added up.
	const asked = [...hits].slice(0, MAX_BADGE_LOOKUPS);
	const labels = await Promise.all(asked.map(async (key) => labelForLevel((await lookupVerifiedAddress(key))?.level)));
	return asked.flatMap((key, i): [string, VerifyLabel][] => (labels[i] !== 'none' ? [[key, labels[i]]] : []));
}

/** A part that is nice to have: a failure is logged without any address, and the page draws without it. */
async function optional<T>(what: string, fallback: T, read: () => Promise<T>): Promise<T> {
	try {
		return await read();
	} catch (err) {
		console.error(`[address-book] ${what}:`, err instanceof Error ? err.name : 'failed');
		return fallback;
	}
}

type DirectoryPage = {
	wallets: readonly PageWallet[];
	labels: readonly AddressLabel[];
	quarantine: readonly QuarantineEntry[];
	lang: Lang;
};

type DirectoryReads = Promise<[HistoryRow[] | null, Awaited<ReturnType<typeof loadWalletDirectory>>, Record<string, unknown>[]]>;

/**
 * Starts the address book's own reads at once and returns the step that finishes it, so a page can
 * start them before its other reads come back instead of after. A failed read is caught by the
 * finishing step, which draws the book without its history, as loadAddressDirectory always did.
 */
export function startAddressDirectory(
	tenantId: string,
	/** The page's own read of the history (src/lib/accountHistory.ts), when it has one, so it is read once. */
	opts: { history?: Promise<HistoryRow[] | null> } = {},
): (page: DirectoryPage) => Promise<DirectoryData> {
	const reads: DirectoryReads = Promise.all([
		opts.history ?? accountHistory(tenantId),
		loadWalletDirectory(tenantId),
		optional('well-known names', [] as Record<string, unknown>[], wellKnownRows),
	]);
	reads.catch(() => {});
	return (page) => finishDirectory(page, reads);
}

export function loadAddressDirectory(
	tenantId: string,
	page: DirectoryPage,
	opts: { history?: Promise<HistoryRow[] | null> } = {},
): Promise<DirectoryData> {
	return startAddressDirectory(tenantId, opts)(page);
}

async function finishDirectory(page: DirectoryPage, reads: DirectoryReads): Promise<DirectoryData> {
	const bare: DirectoryData = {
		...EMPTY_DIRECTORY,
		wallets: page.wallets.map((w) => ({ ...w, count: 0, lastAt: '' })),
	};
	try {
		const strings = getHistoryExport(page.lang).file;
		const [rows, dir, wellKnownTable] = await reads;

		const facts = (rows ?? []).map(factOf).filter((f): f is HistoryFact => f !== null);
		const byAddress = activityByAddress(facts);
		const byWallet = activityByWallet(facts);
		const byAccount = activityByAccount(facts);

		// Every exchange account, also one with no rows yet, and rows whose account is gone or unnamed.
		const accounts = new Map<string, DirectoryAccount>();
		const addAccount = (source: string, accountId: string | null) => {
			if (isChainSource(source)) return;
			const who = resolveWalletRef(dir, { kind: 'account', source, accountId }, strings);
			if (accounts.has(who.key)) return;
			const a = byAccount.get(who.key);
			const parsed = parseWalletKey(who.key);
			const stored = parsed?.kind === 'cex' ? parsed.source : source;
			accounts.set(who.key, { key: who.key, source: stored, exchange: importSourceDisplayName(stored), name: who.label, count: a?.count ?? 0, lastAt: a?.lastAt ?? '' });
		};
		for (const a of dir.accounts.values()) addAccount(a.source, a.id);
		for (const key of byAccount.keys()) {
			const parsed = parseWalletKey(key);
			if (parsed?.kind === 'cex') addAccount(parsed.source, parsed.accountId);
		}

		const own = new Set(page.wallets.map((w) => sameAddressKey(w.address)).filter((k): k is string => !!k));
		const saved = new Set(page.labels.map((l) => sameAddressKey(l.address)).filter((k): k is string => !!k));
		const quarantined = new Set(page.quarantine.map((q) => sameAddressKey(q.address)).filter((k): k is string => !!k));

		const matched = matchByTransaction(facts);
		for (const key of matched.keys()) if (own.has(key) || quarantined.has(key)) matched.delete(key);
		const wellKnown = wellKnownNames([...byAddress.keys()], wellKnownTable);
		const named = new Set(wellKnown.map(([key]) => key));
		const guesses = guessByAmount(facts, new Set([...own, ...saved, ...quarantined, ...matched.keys(), ...named]))
			.filter((g) => accounts.has(g.accountKey));

		// Everything with a place on the page goes; of the unnamed, the most used.
		const guessed = new Set(guesses.map((g) => g.address));
		const all = [...byAddress.values()];
		const placed = (key: string) => own.has(key) || saved.has(key) || matched.has(key) || named.has(key) || guessed.has(key) || quarantined.has(key);
		const rest = all.filter((a) => !placed(a.address)).sort((a, b) => b.sent + b.received + b.calls - (a.sent + a.received + a.calls) || b.lastAt.localeCompare(a.lastAt));
		const shown = [...all.filter((a) => placed(a.address)), ...rest.slice(0, MAX_UNNAMED)];

		const badges = await optional('verify labels', [], () => verifyBadges([...new Set([...own, ...saved, ...shown.map((a) => a.address)])]));

		return {
			known: rows !== null,
			tooLarge: rows === null,
			addresses: shown,
			wallets: page.wallets.map((w) => ({ ...w, count: byWallet.get(w.id)?.count ?? 0, lastAt: byWallet.get(w.id)?.lastAt ?? '' })),
			accounts: [...accounts.values()],
			matched: [...matched].map(([key, m]) => [key, m.accountKey]),
			guesses,
			wellKnown,
			badges,
			unnamedLeftOut: Math.max(0, rest.length - MAX_UNNAMED),
		};
	} catch (err) {
		console.error('[address-book] history:', err instanceof Error ? err.name : 'failed');
		return bare;
	}
}
