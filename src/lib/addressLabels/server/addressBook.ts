/**
 * One account's address book, as its list is drawn. The one query behind both GET
 * /api/address-labels and the Addresses page: the page used to carry a copy of its own, and a
 * column added to the API alone (the badges' category, then the "Do not send" mark) was missing
 * after a reload. Add a column here and both have it. Server only.
 */

import { db } from '@/lib/db';
import { isMarkedDoNotSend } from '../doNotSend';
import { ensureDoNotSendColumn } from './doNotSendColumn';

/** A saved address. The fields AddressLabels.tsx draws, plus when it was saved. */
export interface AddressBookRow {
	id: string;
	address: string;
	label: string;
	source: string;
	category: string | null;
	chain: string | null;
	notes: string | null;
	phone_number: string | null;
	created_at: string | null;
	do_not_send: boolean;
}

/**
 * Whether the do_not_send column is there (./doNotSendColumn.ts). A failure to add it never breaks
 * the address book: the callers fall back to the columns they had, and every row reads unmarked.
 */
export async function doNotSendReady(): Promise<boolean> {
	return ensureDoNotSendColumn().then(() => true).catch((err) => {
		console.warn('[address-labels] do_not_send column not ready', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
		return false;
	});
}

const text = (v: unknown): string | null => (v == null ? null : String(v));

/** Every address saved in this account, newest first. */
export async function loadAddressBook(tenantId: string): Promise<AddressBookRow[]> {
	const mark = (await doNotSendReady()) ? ', do_not_send' : '';
	const result = await db.execute({
		sql: `SELECT id, address, label, source, category, chain, notes, phone_number, created_at${mark}
		      FROM address_labels
		      WHERE tenant_id = ?
		      ORDER BY created_at DESC`,
		args: [tenantId],
	});
	return (result.rows as Record<string, unknown>[]).map((row) => ({
		id: String(row.id),
		address: String(row.address ?? ''),
		label: String(row.label ?? ''),
		source: String(row.source ?? ''),
		category: text(row.category),
		chain: text(row.chain),
		notes: text(row.notes),
		phone_number: text(row.phone_number),
		created_at: text(row.created_at),
		do_not_send: isMarkedDoNotSend(row.do_not_send),
	}));
}
