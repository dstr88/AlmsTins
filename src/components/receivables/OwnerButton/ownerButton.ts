/**
 * OwnerButton: the two owner-only buttons on a record, as HTML strings for the pages' innerHTML
 * builders. Release (a claim) and Mark settled (a receivable) each belong to one account.
 *
 *   - the owner gets the live button, carrying the data attribute the page binds its click to;
 *   - everyone else, signed in or not, gets the same button gray: disabled, with the reason as
 *     its title and NO data attribute, so the page binds nothing to it.
 *
 * "Owner" is the `yours: true` mark the public lookup sets from a tenant-scoped read
 * (src/lib/receivables/ownerMarks.ts). The mark only decides what is drawn. The settle and
 * release routes check the tenant again on every write, so a button made live by hand still
 * gets "No claim of yours found for that ID."
 *
 * Every interpolated value goes through escapeHtml here. Styles: OwnerButton.css, loaded through
 * fragments.css; the gray look itself is the host page's own .btn:disabled rule.
 */
import { escapeHtml } from '@/lib/escapeHtml';
import { hasGrayOwnerButton, isYours } from '@/lib/receivables/ownerMarks';
import {
	OWNER_ONLY_NOTE, RELEASE_LABEL, RELEASE_NOT_YOURS, SETTLE_LABEL, SETTLE_NOT_YOURS,
} from '@/lib/receivables/copy/ownerActions';

export type OwnerAction = 'discharge' | 'settle';

const ACTIONS: Readonly<Record<OwnerAction, { label: string; notYours: string }>> = {
	discharge: { label: RELEASE_LABEL, notYours: RELEASE_NOT_YOURS },
	settle: { label: SETTLE_LABEL, notYours: SETTLE_NOT_YOURS },
};

/**
 * `owned` is the claim (for 'discharge') or the receivable (for 'settle') as the lookup returned
 * it; `id` is what the live button carries. An unknown action renders ''.
 */
export function ownerButtonHtml(action: OwnerAction, id: unknown, owned: unknown): string {
	const a = Object.prototype.hasOwnProperty.call(ACTIONS, action) ? ACTIONS[action] : null;
	if (!a) return '';
	const label = escapeHtml(a.label);
	return isYours(owned)
		? `<button class="btn btn-sm" data-${action}="${escapeHtml(String(id ?? ''))}" type="button">${label}</button>`
		: `<button class="btn btn-sm rcv-owner-btn--off" type="button" disabled title="${escapeHtml(a.notYours)}">${label}</button>`;
}

/** The one visible line under a record that shows at least one gray button; '' otherwise. */
export function ownerNoteHtml(rcv: unknown): string {
	if (!rcv || typeof rcv !== 'object' || !hasGrayOwnerButton(rcv as Parameters<typeof hasGrayOwnerButton>[0])) return '';
	return `<p class="rcv-owner-note">${escapeHtml(OWNER_ONLY_NOTE)}</p>`;
}
