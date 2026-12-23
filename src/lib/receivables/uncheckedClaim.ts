/**
 * A claim recorded while the duplicate check could not run (Dec 2026): how the claim itself says
 * so, and what its lender is told afterwards. Pure and import-free.
 *
 * The signed claim manifest carries `duplicateCheck: "unavailable"`. The key is left out of every
 * other claim, so a claim recorded with the check running, and every claim signed before this
 * existed, keeps its exact bytes and digest. The marker is in the manifest and nowhere else, so
 * "still to be checked" never depends on a column or a table being there.
 *
 * The check runs again from the hourly cron (server/claimRecheck.ts). Its answer is one row in
 * receivable_claim_rechecks. No row means it has not run: never "no match".
 */
export const UNCHECKED_KEY = 'duplicateCheck';
export const UNCHECKED_VALUE = 'unavailable';

/** Finds the marker in a stored manifest_json. A quote typed into a financier's name is stored
 *  escaped, so typed text can't match it; isUncheckedManifest still reads the parsed key. */
export const UNCHECKED_LIKE = `%"${UNCHECKED_KEY}":"${UNCHECKED_VALUE}"%`;

/** The manifest with the marker added, or the same object when the check ran. */
export function withUnchecked<M extends object>(manifest: M, unchecked: boolean): M & { duplicateCheck?: 'unavailable' } {
	return unchecked ? { ...manifest, [UNCHECKED_KEY]: UNCHECKED_VALUE } : manifest;
}

export function isUncheckedManifest(manifestJson: unknown): boolean {
	try {
		const m = JSON.parse(String(manifestJson ?? ''));
		return !!m && typeof m === 'object' && (m as Record<string, unknown>)[UNCHECKED_KEY] === UNCHECKED_VALUE;
	} catch {
		return false;
	}
}

/** What the later check answered. The state alone: it never says which record matched, on what, or
 *  whether that record is financed. */
export type RecheckAnswer = 'no_match' | 'possible_duplicate';

export const isRecheckAnswer = (v: unknown): v is RecheckAnswer => v === 'no_match' || v === 'possible_duplicate';

/** What the claim's own lender sees on the desk. `not_run`: no answer, and none is promised (the
 *  claim is released, the receivable is settled, or the answer could not be read). */
export type RecheckView =
	| { state: 'pending' | 'not_run'; checkedAt: null }
	| { state: RecheckAnswer; checkedAt: string };
