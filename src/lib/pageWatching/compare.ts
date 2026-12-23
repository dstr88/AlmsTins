/**
 * What a page's payment marks (src/lib/paymentMark.ts) say about one watched address or link.
 *
 * Everything a mark holds is compared with the account's own list in Almstins, which a thief who
 * controls the website can't change:
 *   - something marked that isn't on the list means the page was changed;
 *   - the watched address not being marked, with nothing foreign there, means it is gone.
 * A page may mark several addresses. Any of the owner's own is fine, whichever network the mark
 * names (a 0x address is one wallet on three of them), so adding a second one never raises an alarm.
 *
 * When several watched destinations share a page, one changed mark is one problem: it belongs to the
 * destination that is no longer there, or, when none is gone, to the first of them.
 */
import { addressKey, normalizeDestinationValue, type DestinationKind } from '../verifyRegistry';
import { PAYMENT_MARK_LINK, readPaymentMarks, type PaymentMark } from '../paymentMark';
import { readVerifyAddress } from '../verifyAddressFit';
import type { WatchOutcome } from './rules';

export interface OwnValue { id: string; kind: DestinationKind; value: string }

export interface PageReading {
	/** How many marks the page has, empty ones included. */
	marks: number;
	/** The keys of everything the marks hold, with what was written. */
	values: ReadonlyMap<string, string>;
}

/** Long and plain enough to have been meant as an address. */
const ADDRESS_LIKE = /^(?:0[xX][0-9a-zA-Z]{10,}|[A-Za-z0-9]{25,90})$/;
const PAYMENT_URI = /^(?!https?:|mailto:|tel:|javascript:|#|\/)[a-z][a-z0-9+.-]*:/i;

/** The comparison key of a listed destination. A PIX or UPI code's stored form is a fingerprint and is never on a page. */
export const keyOf = (d: Pick<OwnValue, 'kind' | 'value'>): string => (d.kind === 'qr' ? normalizeDestinationValue(d.value) : addressKey(d.value));

/**
 * Every address or link one mark holds. All of them count: a second address put beside the first is
 * a change. Text that is neither (a script's "Loading…", a name) holds nothing, so a mark with only
 * that reads as missing.
 */
function valuesIn(mark: PaymentMark): [key: string, written: string][] {
	if (mark.network === PAYMENT_MARK_LINK) {
		return /^https?:\/\//i.test(mark.value) ? [[normalizeDestinationValue(mark.value), mark.value]] : [];
	}
	const out: [string, string][] = [];
	// <a data-payment-address="bitcoin" href="bitcoin:…">: the payer's wallet opens what href says.
	const texts = [mark.value, mark.href && PAYMENT_URI.test(mark.href) ? mark.href : ''].filter(Boolean);
	for (const text of texts) {
		for (const raw of text.split(/[\s,;|]+/)) {
			const word = raw.replace(/^["'(<[]+|["')>\].!]+$/g, '');
			const key = addressKey(word);
			if (key && (readVerifyAddress(key).ok || ADDRESS_LIKE.test(key))) out.push([key, word]);
		}
	}
	return out;
}

export function readPage(html: string): PageReading {
	const marks = readPaymentMarks(html);
	return { marks: marks.length, values: new Map(marks.flatMap(valuesIn)) };
}

export interface Comparison {
	outcome: Extract<WatchOutcome, 'present' | 'changed' | 'missing'>;
	/** What is marked on the page and isn't on the owner's list, as written there. */
	foreign: string[];
	/** The watched destination itself is marked on the page. */
	marked: boolean;
}

/**
 * @param watched    the destination being checked
 * @param own        everything the account has registered
 * @param watchedIds the account's destinations watched on this same page
 */
export function comparePage(page: PageReading, watched: OwnValue, own: readonly OwnValue[], watchedIds: readonly string[] = [watched.id]): Comparison {
	const ownKeys = new Set(own.map(keyOf));
	const foreign = [...page.values].filter(([key]) => !ownKeys.has(key)).map(([, written]) => written);
	const marked = page.values.has(keyOf(watched));
	if (!foreign.length) return { outcome: marked ? 'present' : 'missing', foreign, marked };
	if (!marked) return { outcome: 'changed', foreign, marked };
	const here = own.filter((d) => d.id === watched.id || watchedIds.includes(d.id));
	const gone = here.some((d) => !page.values.has(keyOf(d)));
	const first = here.map((d) => d.id).sort()[0] === watched.id;
	return { outcome: !gone && first ? 'changed' : 'present', foreign, marked };
}
