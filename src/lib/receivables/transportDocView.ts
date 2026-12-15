/**
 * How a record shows its transport document answer: a label and a value for the record's facts,
 * and the line about a number that was not known when the record was made (how long it has been
 * missing, or when it was added). Pure and client-safe. A record holds a number only as a keyed
 * hash, so the number itself shows only when the lookup sent the owner's own copy (`ownNumber`);
 * anyone else reads that a number is kept as a keyed hash, with the type.
 */
import {
	TRANSPORT_DOC_AGE_DAYS, TRANSPORT_DOC_AGE_ONE_DAY, TRANSPORT_DOC_AGE_TODAY, TRANSPORT_DOC_HISTORY, TRANSPORT_DOC_HISTORY_UNDATED,
	TRANSPORT_DOC_RECORD_LABEL, TRANSPORT_DOC_RECORD_NONE, TRANSPORT_DOC_RECORD_NOT_ASKED, TRANSPORT_DOC_RECORD_NOT_KNOWN,
	TRANSPORT_DOC_RECORD_NUMBER_HIDDEN, TRANSPORT_DOC_TYPE_NAMES,
} from './copy/transportDoc';
import { fillCopy } from './fillCopy';
import { transportDocTypeOf } from './transportDoc';

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** The stored answer, read loosely: what a lookup sends is checked field by field here. */
const answerOf = (details: unknown): Record<string, unknown> | null => {
	const raw = isObject(details) ? details.transportDoc : undefined;
	return isObject(raw) ? raw : null;
};

/** The facts' row. `added` is the status's transportDocAdded: a number added after "not known yet". */
export function transportDocFact(details: unknown, ownNumber?: unknown, added?: unknown): { label: string; value: string } {
	const raw = answerOf(details);
	const label = TRANSPORT_DOC_RECORD_LABEL;
	if (raw?.answer === 'none') return { label, value: TRANSPORT_DOC_RECORD_NONE };
	if (raw?.answer === 'not_known' && !isObject(added)) return { label, value: TRANSPORT_DOC_RECORD_NOT_KNOWN };
	if (raw?.answer !== 'number' && raw?.answer !== 'not_known') return { label, value: TRANSPORT_DOC_RECORD_NOT_ASKED };
	const type = TRANSPORT_DOC_TYPE_NAMES[transportDocTypeOf(isObject(added) && raw.answer === 'not_known' ? added.type : raw.type) ?? 'other'];
	if (typeof ownNumber === 'string' && ownNumber) return { label, value: `${type}: ${ownNumber}` };
	return { label, value: `${type}: ${TRANSPORT_DOC_RECORD_NUMBER_HIDDEN}` };
}

/** Whether a record has a number, given at the start or added later, so a number someone holds can
 *  be checked against it. */
export function hasCheckableTransportDoc(details: unknown, added?: unknown): boolean {
	const answer = answerOf(details)?.answer;
	return answer === 'number' || (answer === 'not_known' && isObject(added));
}

const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Midnight UTC of a stored timestamp's day ('YYYY-MM-DD…', UTC), or null. */
function dayOf(at: unknown): number | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof at === 'string' ? at : '');
	if (!m) return null;
	const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	return new Date(t).getUTCMonth() === Number(m[2]) - 1 ? t : null;
}

/** "Dec 10", or "Dec 10, 2026" when asked for the year. */
function dayLabel(day: number, withYear: boolean): string {
	const d = new Date(day);
	return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}${withYear ? `, ${d.getUTCFullYear()}` : ''}`;
}

/** How long a "not known yet" answer has stood, in whole UTC days since the record was made. Null
 *  when the date can't be read: no line is better than a wrong count. */
export function transportDocAgeLine(createdAt: unknown, now: Date = new Date()): string | null {
	const from = dayOf(createdAt);
	if (from === null) return null;
	const days = Math.max(0, Math.floor((now.getTime() - from) / DAY_MS));
	if (days === 0) return TRANSPORT_DOC_AGE_TODAY;
	return days === 1 ? TRANSPORT_DOC_AGE_ONE_DAY : fillCopy(TRANSPORT_DOC_AGE_DAYS, { days: String(days) });
}

/** "Recorded Dec 10 with the transport document not known yet. Number added Dec 20." Both dates
 *  carry their year unless both fall in the current one. */
export function transportDocHistoryLine(createdAt: unknown, addedAt: unknown, now: Date = new Date()): string {
	const recorded = dayOf(createdAt);
	const added = dayOf(addedAt);
	if (recorded === null || added === null) return TRANSPORT_DOC_HISTORY_UNDATED;
	const thisYear = now.getUTCFullYear();
	const withYear = new Date(recorded).getUTCFullYear() !== thisYear || new Date(added).getUTCFullYear() !== thisYear;
	return fillCopy(TRANSPORT_DOC_HISTORY, { recorded: dayLabel(recorded, withYear), added: dayLabel(added, withYear) });
}

/** What a record's own view reads (the lookup's answer). */
export interface TransportDocRecordView {
	id?: unknown;
	details?: unknown;
	createdAt?: unknown;
	withdrawnAt?: unknown;
	yours?: unknown;
	transportDocAdded?: unknown;
	transportDocNumber?: unknown;
}

/** The line a record shows about a number that was not known when it was made, or null when its
 *  answer was anything else: the gap's age while it is open, the history once the number is in. */
export function transportDocLaterLine(rcv: TransportDocRecordView | null | undefined, now: Date = new Date()): string | null {
	if (answerOf(rcv?.details)?.answer !== 'not_known') return null;
	const added = rcv?.transportDocAdded;
	return isObject(added) ? transportDocHistoryLine(rcv?.createdAt, added.date, now) : transportDocAgeLine(rcv?.createdAt, now);
}

/** Whether the viewer can add the number: their own live record, still "not known yet". The server
 *  decides again; this only decides whether to draw the form. */
export function canAddTransportDoc(rcv: TransportDocRecordView | null | undefined): boolean {
	return rcv?.yours === true && !rcv.withdrawnAt && answerOf(rcv.details)?.answer === 'not_known' && !isObject(rcv.transportDocAdded);
}

/** The book rows that still wait for their number, with the line each one shows. A settled row
 *  shows none. */
export function bookTransportDocAges(
	rows: ReadonlyArray<{ id?: unknown; createdAt?: unknown; settled?: unknown; transportDocPending?: unknown }> | null | undefined,
	now: Date = new Date(),
): Map<string, string> {
	const out = new Map<string, string>();
	for (const r of rows ?? []) {
		if (r?.transportDocPending !== true || r.settled === true || typeof r.id !== 'string') continue;
		const line = transportDocAgeLine(r.createdAt, now);
		if (line) out.set(r.id, line);
	}
	return out;
}
