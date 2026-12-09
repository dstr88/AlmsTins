/**
 * The public view: what the lookup returns to a caller who holds a receivable's ID and nothing
 * else.
 *
 * Two kinds of caller get the whole record: the account that recorded the receivable, and a
 * lender whose account has a claim on it. The registry decides both with tenant-scoped reads
 * (viewerOwnership), the same guard behind the owner marks. Everyone else, signed in or not,
 * gets what a lender needs to decide whether to advance, and no more:
 *
 *   kept      the party names, the invoice number, the amounts, each lender's label and claim,
 *             the debtor's reference, the transport document answer (never its number), what
 *             each answer said and which party gave it, the verification history, the counts;
 *   left out  payment instructions, goods, invoice and delivery dates, terms, added contract
 *             fields, the name of the person who confirmed receipt, and the name, role and
 *             initials of whoever answered a request link (except on an answer the caller's
 *             own account asked for).
 *
 * Nothing stored changes. The signed records keep every word, so a proof file an insider
 * downloads still verifies. A trimmed answer carries `limited: true`, and a statement with its
 * answerer left out carries `answererWithheld: true`, so a page never prints trimmed text as if
 * it were the signed wording and never prints "not stated" for a fact that was only left out.
 *
 * Pure: the lookup route applies it, and the tests run it without a database.
 */
import type { ViewerOwnership } from './ownerMarks';
import { THROUGH_A_LINK } from './copy/publicView';

/** The account recorded the receivable, or has a claim on it (standing or released). An account
 *  that only asked for an answer is not an insider: it keeps the names on its own answers and
 *  gets the public view of the rest. */
export const isInsider = (own: ViewerOwnership): boolean => own.receivable === true || own.claimIds.length > 0;

/** The details an outsider keeps. Everything else under `details` is left out. */
const KEPT_DETAILS = ['buyerRef', 'transportDoc'] as const;

/** Every system answer names its answerer in one of these two clauses (receivablesRegistry.ts). */
const NAMED = /\b(Answered|Accepted) by /;
const VIA = ' via a single-use link';
/** An offer acceptance also quotes the client's initials (at most 8 characters). */
const INITIALS = /, initialled "[\s\S]{1,8}"(?=\.)/;

/**
 * The statement with its answerer left out, or null when it names none.
 *
 * The cut starts at the FIRST "Answered by" / "Accepted by" and runs to the LAST "via a
 * single-use link" after it, so a name can never survive it; an answer whose own free text
 * happens to contain those words loses a little more, which is the safe way to be wrong. Free
 * text a signed-in party typed (party_statement, diligence) is that party's own published word
 * and is left alone unless it has the full system shape.
 */
export function withholdAnswerer(statement: string, cls?: string): string | null {
	const s = String(statement ?? '');
	const m = NAMED.exec(s);
	if (!m) return null;
	const rest = s.slice(m.index + m[0].length);
	const k = rest.lastIndexOf(VIA);
	if ((cls === 'party_statement' || cls === 'diligence') && k < 0) return null;
	const head = s.slice(0, m.index).replace(INITIALS, '');
	const tail = k >= 0 ? rest.slice(k + VIA.length) : '.';
	return `${head}${m[1]} ${THROUGH_A_LINK}${tail}`;
}

type Rec = Record<string, unknown>;
const isRec = (x: unknown): x is Rec => !!x && typeof x === 'object' && !Array.isArray(x);

/**
 * The status as an outsider gets it. Only keys the status already has are touched, so the shape
 * stays the registry's own; `limited: true` is the one key added.
 *
 * An answer stored under the caller's own account stays whole: the caller asked for it through a
 * request link (or typed it), and already holds that signed record. A lender who asks the debtor
 * to confirm before claiming therefore still reads who answered.
 */
export function outsiderView<T extends object>(status: T, own?: Pick<ViewerOwnership, 'answerIds'>): T & { limited: true } {
	const mine = new Set((own?.answerIds ?? []).map(String));
	const s = status as Rec;
	const out: Rec = { ...s, limited: true };
	if (isRec(s.details)) {
		const kept: Rec = {};
		for (const key of KEPT_DETAILS) if (s.details[key] !== undefined) kept[key] = s.details[key];
		out.details = kept;
	}
	if ('terms' in s) out.terms = null;
	if (Array.isArray(s.claims)) {
		out.claims = s.claims.map((c) => (isRec(c) && 'affirmedBy' in c && c.affirmedBy != null ? { ...c, affirmedBy: null } : c));
	}
	if (Array.isArray(s.attestations)) {
		out.attestations = s.attestations.map((a) => {
			if (!isRec(a) || typeof a.statement !== 'string' || mine.has(String(a.id))) return a;
			const trimmed = withholdAnswerer(a.statement, typeof a.class === 'string' ? a.class : undefined);
			return trimmed == null ? a : { ...a, statement: trimmed, answererWithheld: true };
		});
	}
	return out as T & { limited: true };
}
