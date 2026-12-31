/**
 * Quarantine (phase 4 of the poisoning-warnings plan; named by Donnie, Nov 17, 2026): addresses
 * the poisoning rules flagged, or that the user quarantined themselves, kept apart from the
 * address book. Found when looked for, never in the way: a quiet button in each wallet's Details opens
 * that wallet's list, and an account-wide page sits behind a quiet link under the address book.
 *
 * What is in it:
 *   - every counterparty in the account's history with a signal (src/lib/addressPoisoning.ts):
 *     only ever sent dust, a look-alike of a saved address, or both;
 *   - every address the user quarantined themselves (address_quarantine), shown with ☠.
 * Never in it: the account's own wallets, and addresses the user saved (including ones they
 * released from quarantine, saved with source SOURCE_RELEASED so the override stays on record).
 *
 * Quarantining an address can carry the user's reason and a note (both optional), and keeps the
 * address book entry it had: the name, notes, category, network, phone number and "Do not send"
 * mark. The list shows them, and releasing the address brings them back (Dec 17, 2026).
 *
 * Nothing is deleted from history: quarantine holds addresses, and the transactions stay in the
 * history with their marks.
 */

import { db } from './db';
import { canonicalAddress } from './wallets-service';
import { accountTransfers, almstinsLabeledAddresses, transfersFromHistory } from './poisoningFlags';
import type { HistoryRow } from './historyRows';
import { ensureQuarantineDetails, ensureQuarantineTable, loadQuarantineDetails, loadQuarantineMarks, type QuarantineMark } from './quarantineMarks';
import { countsOnButton, type QuarantineEntry } from './quarantineEntry';
import { parseSavedEntries, type QuarantineReason, type SavedEntry } from './quarantineReasons';
import { ensureDoNotSendColumn } from './addressLabels/server/doNotSendColumn';
import { isMarkedDoNotSend } from './addressLabels/doNotSend';

export { ensureQuarantineTable, loadQuarantineMarks, countsOnButton };
export type { QuarantineEntry };
import {
	isTrustedSource,
	poisoningFindings,
	sameAddressKey,
	type AddressBookEntry,
	type PoisonTransfer,
} from './addressPoisoning';

/** What the list shows of the user's own quarantine: only the parts that are there. */
function markDetails(m: QuarantineMark): Partial<QuarantineEntry> {
	const first = m.saved?.[0];
	return {
		...(m.createdAt ? { quarantinedAt: m.createdAt } : {}),
		...(m.reason ? { reason: m.reason } : {}),
		...(m.note ? { note: m.note } : {}),
		...(first ? { saved: { label: first.label, notes: first.notes, doNotSend: first.doNotSend } } : {}),
	};
}

/**
 * The quarantine list, built from data the caller loaded. Pure. Newest first; on the same date,
 * look-alikes before dust and the user's own before either.
 */
export function buildQuarantine(
	transfers: readonly PoisonTransfer[],
	book: readonly AddressBookEntry[],
	ownWallets: readonly string[],
	marks: readonly QuarantineMark[],
	notDustSenders: ReadonlySet<string> = new Set(),
): QuarantineEntry[] {
	const own = new Set(ownWallets.map((w) => sameAddressKey(w)).filter((k): k is string => !!k));
	const trusted = new Set(
		book.filter((e) => isTrustedSource(e.source)).map((e) => sameAddressKey(e.address)).filter((k): k is string => !!k),
	);
	const out = new Map<string, QuarantineEntry>();

	for (const [key, f] of poisoningFindings(transfers, book, { notDustSenders })) {
		if (own.has(key)) continue;
		out.set(key, {
			address: key,
			signal: f.signal,
			imitates: f.imitates ? { address: f.imitates.address, label: f.imitates.label } : f.imitatesPaid ? { address: f.imitatesPaid, label: null } : null,
			byUser: false,
			firstAt: f.firstAt,
			transfers: f.transfers,
			usdIn: f.usdIn,
			wallets: f.wallets,
		});
	}

	for (const m of marks) {
		const key = sameAddressKey(m.address);
		if (!key || own.has(key) || trusted.has(key)) continue;
		const found = out.get(key);
		if (found) {
			out.set(key, { ...found, byUser: true, ...markDetails(m) });
			continue;
		}
		// No signal: its history is still worth showing (when it first appeared, which wallets).
		const mine = transfers.filter((t) => sameAddressKey(t.counterparty) === key);
		const wallets = [...new Set(mine.map((t) => t.wallet).filter((w): w is string => !!w))];
		const firstAt = mine.reduce<string | null>((min, t) => (t.at && (!min || t.at < min) ? t.at : min), null);
		const usdIn = mine
			.filter((t) => String(t.direction).toLowerCase() === 'in' && t.usd != null && Number.isFinite(Number(t.usd)))
			.reduce((sum, t) => sum + Math.abs(Number(t.usd)), 0);
		out.set(key, {
			address: key,
			signal: null,
			imitates: null,
			byUser: true,
			firstAt: firstAt ?? m.createdAt,
			transfers: mine.length,
			usdIn,
			wallets,
			...markDetails(m),
		});
	}

	const rank = (e: QuarantineEntry) => (e.byUser ? 0 : e.signal === 'both' ? 1 : e.signal === 'lookalike' ? 2 : 3);
	return [...out.values()].sort((a, b) => (b.firstAt ?? '').localeCompare(a.firstAt ?? '') || rank(a) - rank(b));
}

type QuarantineReads = { history?: Promise<HistoryRow[] | null> };

/**
 * The account's quarantine. Never throws: on failure the screens show nothing. A page that reads the
 * history for something else as well passes that read as `history`, so it is read once.
 */
export async function loadQuarantine(tenantId: string, opts: QuarantineReads = {}): Promise<QuarantineEntry[]> {
	return (await loadQuarantineOrNull(tenantId, opts)) ?? [];
}

/** The same list, or null when it couldn't be read: for a page that must not take a failure for "no look-alikes". */
export async function loadQuarantineOrNull(tenantId: string, opts: QuarantineReads = {}): Promise<QuarantineEntry[] | null> {
	try {
		const [transfers, bookRes, walletRes, marks, labeled] = await Promise.all([
			opts.history ? opts.history.then((rows) => (rows ? transfersFromHistory(rows) : null)) : accountTransfers(tenantId),
			db.execute({ sql: 'SELECT address, label, source FROM address_labels WHERE tenant_id = ?', args: [tenantId] }),
			db.execute({ sql: 'SELECT address FROM wallets WHERE tenant_id = ?', args: [tenantId] }),
			loadQuarantineDetails(tenantId),
			almstinsLabeledAddresses(),
		]);
		const rows = (r: { rows: unknown[] }) => r.rows as Record<string, unknown>[];
		const book = rows(bookRes).map((r) => ({
			address: String(r.address ?? ''),
			label: String(r.label ?? ''),
			source: r.source == null ? null : String(r.source),
		}));
		return buildQuarantine(transfers ?? [], book, rows(walletRes).map((r) => String(r.address ?? '')), marks, labeled);
	} catch (err) {
		console.error('[quarantine]', err instanceof Error ? err.message : 'failed');
		return null;
	}
}

/** The account's own wallets, in same-address form. */
export async function ownWalletKeys(tenantId: string): Promise<Set<string>> {
	const res = await db.execute({ sql: 'SELECT address FROM wallets WHERE tenant_id = ?', args: [tenantId] });
	return new Set(
		(res.rows as Record<string, unknown>[]).map((r) => sameAddressKey(String(r.address ?? ''))).filter((k): k is string => !!k),
	);
}

export type QuarantineRefusal = 'not_found' | 'not_an_address' | 'own_wallet';
export type QuarantineResult = { ok: true; address: string } | { ok: false; why: QuarantineRefusal };

/**
 * Quarantine an address: an address book entry by its id, or any address by itself (the transaction
 * screens). Every entry the address has in the book leaves it and is kept with the mark, in one
 * transaction, so a name is never lost on the way. One of the account's own wallets is refused, and
 * so is anything that is not a blockchain address: the list would never show either.
 */
export async function quarantineAddress(
	tenantId: string,
	target: { labelId: string } | { address: string },
	why: { reason: QuarantineReason | null; note: string | null } = { reason: null, note: null },
): Promise<QuarantineResult> {
	let raw: string;
	if ('labelId' in target) {
		const res = await db.execute({
			sql: 'SELECT address FROM address_labels WHERE id = ? AND tenant_id = ? LIMIT 1',
			args: [target.labelId, tenantId],
		});
		const row = res.rows[0] as Record<string, unknown> | undefined;
		if (!row) return { ok: false, why: 'not_found' };
		raw = String(row.address ?? '');
	} else {
		raw = target.address;
	}
	const address = canonicalAddress(raw);
	const key = sameAddressKey(address);
	if (!key) return { ok: false, why: 'not_an_address' };
	if ((await ownWalletKeys(tenantId)).has(key)) return { ok: false, why: 'own_wallet' };

	// Without these columns the name or its "Do not send" mark would be lost, so the book is left as
	// it is and the caller says to try again.
	await ensureQuarantineDetails();
	await ensureDoNotSendColumn();
	const bookRes = await db.execute({
		sql: `SELECT id, label, category, chain, notes, phone_number, do_not_send FROM address_labels
		      WHERE tenant_id = ? AND lower(address) = lower(?)
		      ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, created_at DESC`,
		args: [tenantId, address, 'labelId' in target ? target.labelId : ''],
	});
	const rows = bookRes.rows as Record<string, unknown>[];
	const str = (v: unknown) => (v == null ? null : String(v));
	const saved: SavedEntry[] = rows.map((r) => ({
		label: String(r.label ?? ''),
		category: str(r.category),
		chain: str(r.chain),
		notes: str(r.notes),
		phoneNumber: str(r.phone_number),
		doNotSend: isMarkedDoNotSend(r.do_not_send),
	}));

	await db.batch(
		[
			// On an address already marked, what is new replaces what was there; nothing is blanked.
			{
				sql: `INSERT INTO address_quarantine (tenant_id, address, created_at, reason, note, saved_entries) VALUES (?, ?, ?, ?, ?, ?)
				      ON CONFLICT (tenant_id, address) DO UPDATE SET
				        created_at    = EXCLUDED.created_at,
				        reason        = COALESCE(EXCLUDED.reason, address_quarantine.reason),
				        note          = COALESCE(EXCLUDED.note, address_quarantine.note),
				        saved_entries = COALESCE(EXCLUDED.saved_entries, address_quarantine.saved_entries)`,
				args: [tenantId, address, new Date().toISOString(), why.reason, why.note, saved.length ? JSON.stringify(saved) : null],
			},
			...rows.map((r) => ({ sql: 'DELETE FROM address_labels WHERE id = ? AND tenant_id = ?', args: [String(r.id), tenantId] })),
		],
		'write',
	);
	return { ok: true, address };
}

/** The address book entries kept when the user quarantined this address; empty when it had none. */
export async function savedEntriesOf(tenantId: string, address: string): Promise<SavedEntry[]> {
	await ensureQuarantineDetails();
	const res = await db.execute({
		sql: 'SELECT saved_entries FROM address_quarantine WHERE tenant_id = ? AND address = ?',
		args: [tenantId, canonicalAddress(address)],
	});
	return parseSavedEntries((res.rows[0] as Record<string, unknown> | undefined)?.saved_entries);
}

/** Clear the user's own quarantine mark on an address (when they release it to the address book). */
export async function clearQuarantineMark(tenantId: string, address: string): Promise<void> {
	await ensureQuarantineTable();
	await db.execute({
		sql: 'DELETE FROM address_quarantine WHERE tenant_id = ? AND address = ?',
		args: [tenantId, canonicalAddress(address)],
	});
}
