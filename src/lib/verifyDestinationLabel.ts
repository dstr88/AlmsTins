/**
 * Almstins Verify: the owner's own label for a destination ("Front counter"), and nothing else.
 * Not the status a payer sees (Verified, Claimed, Listed): that is src/lib/verifyLabels.ts.
 *
 * The rule for the text lives here once, for adding a destination and for changing its label
 * later (verifyRegistry.ts createDestination and setDestinationLabel), and so does the one call
 * a browser makes to change it. Browser-safe and free of server modules.
 */
import { registerErrorText, type RegisterWords } from './verifyRegister';

export const DESTINATION_LABEL_MAX = 80;

/** The label as stored: trimmed, at most DESTINATION_LABEL_MAX characters, null when there is none. */
export function cleanDestinationLabel(raw: string | null | undefined): string | null {
	return raw ? String(raw).trim().slice(0, DESTINATION_LABEL_MAX) || null : null;
}

/**
 * Save a destination's label; an empty one removes it. Never throws: a refusal or a failed
 * request comes back as text, with a name another business verified worded as it is when adding.
 */
export async function saveDestinationLabel(
	id: string,
	label: string,
	words: RegisterWords & { labelSaveError: string },
): Promise<{ ok: true } | { ok: false; text: string }> {
	try {
		const res = await fetch(`/api/verify/destinations/${encodeURIComponent(id)}`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ label: cleanDestinationLabel(label) }),
		});
		const data = await res.json();
		if (data?.ok) return { ok: true };
		if (data?.error === 'name_taken') return { ok: false, text: registerErrorText(data, words, words.labelSaveError) };
	} catch { /* the plain sentence below */ }
	return { ok: false, text: words.labelSaveError };
}
