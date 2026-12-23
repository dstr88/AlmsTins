/** What a quarantined address's row says: why it is there, and when. Shared by the Quarantine list and the address book's Danger zone. */

import type { QuarantineLocale } from '@/i18n/components/quarantine';
import type { Lang } from '@/lib/i18n/locale';
import { formatDate, formatUsd } from '@/lib/format';
import type { QuarantineEntry } from '@/lib/quarantineEntry';

/** The zone of every date on the Addresses page. The reader's own zone would differ from the server's drawing of it. */
const UTC = { timeZone: 'UTC' } as const;

export function reasonOf(t: QuarantineLocale, e: QuarantineEntry): string {
	if (e.byUser) return e.reason ? t.reasonGiven(t.reasons[e.reason]) : t.reasonByUser;
	if (e.signal === 'both' && e.imitates) return t.reasonBoth(e.imitates.label ?? t.sentTo);
	if (e.signal === 'lookalike' && e.imitates) return t.reasonLookalike(e.imitates.label ?? t.sentTo);
	return t.reasonDustOnly;
}

/** The line under a look-alike's address, whose copied characters are in red. */
export function copiedCaption(t: QuarantineLocale, imitates: { label: string | null }): string {
	return imitates.label === null ? t.copiedFromSentTo : t.copiedFrom(imitates.label);
}

/** When the user quarantined it, when it first appeared, and what it sent. */
export function metaOf(t: QuarantineLocale, e: QuarantineEntry, lang: Lang): string {
	const parts: string[] = [];
	if (e.quarantinedAt) parts.push(t.quarantinedOn(formatDate(e.quarantinedAt, lang, UTC)));
	// With no transfer in the history, firstAt is only the day it was quarantined.
	if (e.firstAt && (e.transfers > 0 || !e.quarantinedAt)) parts.push(t.firstSeen(formatDate(e.firstAt, lang, UTC)));
	if (e.transfers > 0) parts.push(t.sentIn(formatUsd(e.usdIn), e.transfers));
	return parts.join(' · ');
}
