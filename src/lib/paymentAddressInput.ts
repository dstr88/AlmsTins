/**
 * Almstins Verify: what a business pasted into the one box that takes all its payment addresses.
 *
 * The box takes one address, several on separate lines, payment links, the text of a payment QR,
 * or text already in the payment mark's format (src/lib/paymentMark.ts). Whatever stands around an
 * address (spaces, quotes, commas, "bitcoin:", a name) is read past. Nothing inside an address is
 * ever changed: one that is broken, mistyped or split by a space is handed back with the reason,
 * never repaired or joined, because a repaired address can be somebody else's.
 *
 * Every piece of the paste ends up in one of two lists, so nothing is dropped without saying so:
 *   - entries:  an address or link, its networks, and the name written beside it;
 *   - problems: text that could not be read, with the reason, as it was pasted.
 *
 * Pure: no database, no network. Which address fits which network is verifyAddressFit.ts's rule,
 * the one the save itself applies.
 */
import { DESTINATION_LABEL_MAX } from './verifyDestinationLabel';
import { paymentFormat } from './paymentQr';
import { PAYMENT_MARK_ATTRIBUTE, PAYMENT_MARK_LINK, readPaymentMarks } from './paymentMark';
import { readVerifyAddress, type AddressFault, type VerifyRail } from './verifyAddressFit';
import { CHAINS, VERIFY_ADDRESS_RAILS } from './chains';

export interface PaymentEntry {
	/** The same for the same address however its letters are cased where case means nothing. */
	key: string;
	kind: 'address' | 'qr';
	/** 'code' is the text of a payment QR (EMV, PIX or UPI). */
	what: 'address' | 'link' | 'code';
	/** Exactly as pasted. */
	value: string;
	/** For an address: every network it fits, or the one named beside it. */
	rails: readonly VerifyRail[];
	/** False when the address carries no check against a typing mistake: the owner compares it. */
	checked: boolean;
	/** The name written on the same line, when the line holds one address. */
	label: string | null;
	/** The pasted text this came from, to put back in the box if it can't be added. */
	source: string;
}

export type PaymentProblemReason =
	| AddressFault
	/** No address or link in this text. */
	| 'nothing'
	/** The mark names a network this address isn't on. */
	| 'network'
	/** The same address twice: it is listed once. */
	| 'twice';

export interface PaymentProblem {
	reason: PaymentProblemReason;
	/** The text as pasted. */
	source: string;
	/** For 'network': the names of the networks the address is on. */
	names?: string[];
}

export interface PaymentPaste {
	entries: PaymentEntry[];
	problems: PaymentProblem[];
}

/** More than any plan holds; a longer paste is read to here and the rest handed back. */
export const PASTE_MAX_CHARS = 20_000;

const isRail = (v: string): v is VerifyRail => (VERIFY_ADDRESS_RAILS as readonly string[]).includes(v);
const railByWord = new Map<string, VerifyRail>(
	VERIFY_ADDRESS_RAILS.flatMap((r) => [[r, r], [CHAINS[r].name.toLowerCase(), r]] as [string, VerifyRail][]),
);

/** Punctuation that can stand around an address and is never part of one. */
const AROUND = /^["'`“”‘’«»<>()[\]{},;:|*•\-–—=]+|["'`“”‘’«»<>()[\]{},;:|*•\-–—=.!?]+$/g;
/** Long enough, and plain enough, to have been meant as an address. */
const ADDRESS_LIKE = /^(?:0[xX][0-9a-zA-Z]{20,}|[A-Za-z0-9]{25,90})$/;
const HOST_LIKE = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(?::\d+)?\/\S+$/i;

function addressKeyOf(value: string, rails: readonly VerifyRail[]): string {
	// 0x and segwit addresses mean the same in either case; base58 ones do not.
	return /^0x/i.test(value) || rails.length === 1 && /^(bc|ltc)1/i.test(value) ? value.toLowerCase() : value;
}

/** "bitcoin:bc1…?amount=1" to its address and the network the scheme names. */
function unwrapUri(word: string): { address: string; named: VerifyRail | null } {
	const m = /^([a-z][a-z0-9+.-]*):(?:\/\/)?(?:pay-)?(.+)$/i.exec(word);
	if (!m) return { address: word, named: null };
	const scheme = m[1].toLowerCase();
	// "ethereum:0x…" is written for every EVM network, so it doesn't settle which.
	return { address: m[2].split(/[?@]/)[0], named: scheme !== 'ethereum' && isRail(scheme) ? scheme : null };
}

function addressEntry(address: string, named: VerifyRail | null, source: string): PaymentEntry | PaymentProblem {
	const reading = readVerifyAddress(address);
	if (!reading.ok) return { reason: reading.fault, source };
	if (named && !reading.rails.includes(named)) return { reason: 'network', source, names: reading.rails.map((r) => CHAINS[r].name) };
	return {
		key: addressKeyOf(address, reading.rails), kind: 'address', what: 'address', value: address,
		rails: named ? [named] : reading.rails, checked: reading.checked, label: null, source,
	};
}

const linkEntry = (value: string, source: string, what: 'link' | 'code' = 'link'): PaymentEntry =>
	({ key: value, kind: 'qr', what, value, rails: [], checked: true, label: null, source });

const isEntry = (x: PaymentEntry | PaymentProblem): x is PaymentEntry => 'key' in x;

function cleanLabel(words: string[]): string | null {
	const text = words.join(' ').replace(/\s+/g, ' ').replace(AROUND, '').trim();
	return text ? text.slice(0, DESTINATION_LABEL_MAX).trim() : null;
}

function readLine(line: string): (PaymentEntry | PaymentProblem)[] {
	const whole = line.trim();
	if (!whole) return [];
	// A payment QR's text can hold spaces, so it is read whole.
	const format = paymentFormat(whole);
	if (format === 'emv' || format === 'upi') return [linkEntry(whole, whole, 'code')];

	const found: (PaymentEntry | PaymentProblem)[] = [];
	const rest: string[] = [];
	for (const raw of whole.split(/[\s,;|"'`“”‘’«»<>]+/)) {
		const word = raw.replace(AROUND, '');
		if (!word) continue;
		if (/^https?:\/\//i.test(word)) {
			// Trailing punctuation came off with AROUND, except a "/" that belongs to the link.
			found.push(linkEntry(word, whole));
			continue;
		}
		const { address, named } = unwrapUri(word);
		const reading = readVerifyAddress(address);
		if (reading.ok || ADDRESS_LIKE.test(address) || reading.fault === 'open') found.push(addressEntry(address, named, whole));
		else rest.push(word);
	}

	if (!found.length) {
		if (rest.length === 1 && HOST_LIKE.test(rest[0])) return [linkEntry(`https://${rest[0]}`, whole)];
		return [{ reason: 'nothing', source: whole }];
	}
	if (found.length === 1 && isEntry(found[0])) {
		const entry = found[0];
		// "Polygon 0x…" settles the network the address alone can't.
		const named = entry.rails.length > 1 ? rest.map((w) => railByWord.get(w.toLowerCase())).find((r) => r && entry.rails.includes(r)) : undefined;
		const words = named ? rest.filter((w) => railByWord.get(w.toLowerCase()) !== named) : rest;
		return [{ ...entry, rails: named ? [named] : entry.rails, label: cleanLabel(words) }];
	}
	// Several on one line: each stands on its own, so a name on the line belongs to none of them.
	return found.map((f) => ({ ...f, source: isEntry(f) ? f.value : f.source }));
}

/** Read everything in the box. */
export function readPaymentPaste(text: string): PaymentPaste {
	const all = String(text ?? '');
	const source = all.slice(0, PASTE_MAX_CHARS);
	const found: (PaymentEntry | PaymentProblem)[] = [];
	let from = 0;
	const lines = (piece: string) => { for (const line of piece.split(/\r?\n/)) found.push(...readLine(line)); };

	if (source.includes(PAYMENT_MARK_ATTRIBUTE)) {
		for (const mark of readPaymentMarks(source)) {
			lines(source.slice(from, mark.start));
			from = mark.end;
			const raw = source.slice(mark.start, mark.end).trim();
			if (!mark.value) found.push({ reason: 'nothing', source: raw });
			else if (mark.network === PAYMENT_MARK_LINK) {
				const [link] = readLine(mark.value);
				found.push(link && isEntry(link) && link.kind === 'qr' ? { ...link, source: raw } : { reason: 'nothing', source: raw });
			} else found.push(addressEntry(mark.value, isRail(mark.network) ? mark.network : null, raw));
		}
	}
	lines(source.slice(from));
	if (all.length > source.length) found.push({ reason: 'nothing', source: all.slice(PASTE_MAX_CHARS).trim() });

	const paste: PaymentPaste = { entries: [], problems: [] };
	const seen = new Set<string>();
	for (const f of found) {
		if (!isEntry(f)) paste.problems.push(f);
		else if (seen.has(f.key)) paste.problems.push({ reason: 'twice', source: f.source });
		else { seen.add(f.key); paste.entries.push(f); }
	}
	return paste;
}
