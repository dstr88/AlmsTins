/**
 * Why a user quarantined an address (Donnie, Dec 17, 2026): the choices the prompt offers, the
 * note beside them, and the saved entry kept so a release can bring it back. Both the reason and
 * the note are optional, and both stay private to the account. The wording of each choice is in
 * src/i18n/components/quarantine.ts.
 *
 * No database or server imports: React islands use this too.
 */

export const QUARANTINE_REASONS = ['lookalike', 'unexpected', 'scam', 'other'] as const;

export type QuarantineReason = (typeof QUARANTINE_REASONS)[number];

/** The longest note the prompt takes. */
export const QUARANTINE_NOTE_MAX = 500;

/** A known reason, or null: skipped, or something this version does not know. */
export function readReason(value: unknown): QuarantineReason | null {
	return QUARANTINE_REASONS.find((r) => r === value) ?? null;
}

/** The note as it is stored: trimmed, cut at the limit, null when empty. */
export function readNote(value: unknown): string | null {
	const note = typeof value === 'string' ? value.trim().slice(0, QUARANTINE_NOTE_MAX) : '';
	return note || null;
}

/** An address book entry as it stood when its address was quarantined. */
export interface SavedEntry {
	label: string;
	category: string | null;
	chain: string | null;
	notes: string | null;
	phoneNumber: string | null;
	doNotSend: boolean;
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

/** The stored JSON back as entries. Anything unreadable is left out, never guessed. */
export function parseSavedEntries(json: unknown): SavedEntry[] {
	if (typeof json !== 'string' || !json) return [];
	let list: unknown;
	try {
		list = JSON.parse(json);
	} catch {
		return [];
	}
	if (!Array.isArray(list)) return [];
	return list.flatMap((raw): SavedEntry[] => {
		const e = (raw ?? {}) as Record<string, unknown>;
		const label = text(e.label);
		if (!label) return [];
		return [{
			label,
			category: text(e.category),
			chain: text(e.chain),
			notes: text(e.notes),
			phoneNumber: text(e.phoneNumber),
			doNotSend: e.doNotSend === true,
		}];
	});
}
