/**
 * The public view: what the lookup returns to a caller who holds a receivable's ID and nothing
 * else.
 *
 * Only the account that recorded the receivable gets the whole record. A lender whose account has
 * a claim on it gets the whole record except the payment instructions (claimantView): a claim can
 * be registered by anyone holding the ID, for any amount, so a claim alone must not open the
 * owner's payment instructions. The registry decides both with tenant-scoped reads
 * (viewerOwnership), the same guard behind the owner marks. Everyone else, signed in or not,
 * gets what a lender needs to decide whether to advance, and no more:
 *
 *   kept      the party names, the invoice number, the amounts, each lender's label and claim,
 *             the debtor's reference, the transport document answer (never its number), what
 *             each answer said and which party gave it, the verification history, the counts;
 *   left out  payment instructions, goods, invoice and delivery dates, terms, added contract
 *             fields, the name of the person who confirmed receipt, the charge and repayment
 *             wording of an offer the client accepted, and the name, role and initials of
 *             whoever answered a request link (all three kept on an answer the caller's own
 *             account asked for).
 *
 * Nothing stored changes. The signed records keep every word, so a proof file the owner
 * downloads still verifies. Only the owner can download the receivable's own signed record (the
 * proof-file route is scoped to the owning tenant, and an answered link hands it back only when
 * the owner sent the link), so the payment instructions in it never reach a claimant either. A
 * trimmed answer carries `limited: true`, and a statement with its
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

type Rec = Record<string, unknown>;
const isRec = (x: unknown): x is Rec => !!x && typeof x === 'object' && !Array.isArray(x);

/** The details only the record's owner gets. A claimant keeps the rest of the details. */
const OWNER_ONLY_DETAILS = ['paymentInstructions'] as const;

/**
 * The status as a lender with a claim (and not the record's owner) gets it: everything, except
 * the payment instructions. Only keys the status already has are touched; nothing is added, so
 * the screens read it as a whole record that simply has no payment instructions.
 */
export function claimantView<T extends object>(status: T): T {
	const s = status as Rec;
	if (!isRec(s.details)) return status;
	const details: Rec = { ...s.details };
	for (const key of OWNER_ONLY_DETAILS) delete details[key];
	return { ...s, details } as T;
}

/**
 * What one caller gets from the lookup: the owner the whole record, a lender with a claim the
 * claimant view, anyone else the public view.
 */
export function viewFor<T extends object>(status: T, own: ViewerOwnership): T | (T & { limited: true }) {
	if (own.receivable === true) return status;
	if (own.claimIds.length > 0) return claimantView(status);
	return outsiderView(status, own);
}

/** The details an outsider keeps. Everything else under `details` is left out. */
const KEPT_DETAILS = ['buyerRef', 'transportDoc'] as const;

/** Every system answer names its answerer in one of these two clauses (receivablesRegistry.ts). */
const NAMED = /\b(Answered|Accepted) by /;
const VIA = ' via a single-use link';
/** An offer acceptance also quotes the client's initials (at most 8 characters). */
const INITIALS = /, initialled "[\s\S]{1,8}"(?=\.)/;

/** How respondToOffer opens an acceptance. The desk reads the first two words, so they stay. */
const ACCEPTANCE = 'Accepts financing of ';
/** The recourse clause, which the client initials. Exactly one in a genuine acceptance. */
const RECOURSE = /Terms: (non-recourse|with recourse), initialled "/g;

/**
 * The part of an offer acceptance an outsider reads, up to (not including) the "Accepted ..."
 * clause: financing was accepted, for how much, from which lender, against which invoice, and
 * whether with recourse. The charge and the repayment wording are the lender's own free text and
 * are left out.
 *
 * respondToOffer writes: "Accepts financing of <amount> from <lender> against invoice <no>.
 * [Charge: <text>. ]Terms: <recourse>, initialled "<x>".[ Repayment: <text>.] Accepted by ...".
 * The opening sentence is kept up to the FIRST of ". Charge: ", " Terms: " or " Repayment: ", so
 * it always stops before the charge however the charge is worded. The recourse word is kept only
 * when the clause appears exactly once; a second one can only come from typed text. A statement
 * that does not fit says "Accepts financing." and no more. Only first positions and the two fixed
 * recourse words are read from the statement, so the whole of it can be passed in.
 */
function publicAcceptanceHead(statement: string): string {
	const cuts = [statement.indexOf('. Charge: ') + 1, statement.indexOf(' Terms: '), statement.indexOf(' Repayment: ')].filter((i) => i > 0);
	const opening = cuts.length ? statement.slice(0, Math.min(...cuts)).trimEnd() : '';
	const head = opening.endsWith('.') ? opening : 'Accepts financing.';
	const recourse = [...statement.matchAll(RECOURSE)];
	return recourse.length === 1 && head !== 'Accepts financing.' ? `${head} Terms: ${recourse[0][1]}.` : head;
}

/**
 * The statement with its answerer left out, or null when it names none. An offer acceptance also
 * loses its charge and repayment wording (publicAcceptanceHead).
 *
 * The cut starts at the FIRST "Answered by" / "Accepted by" and runs to the LAST "via a
 * single-use link" after it, so a name can never survive it; an answer whose own free text
 * happens to contain those words loses a little more, which is the safe way to be wrong. Free
 * text a signed-in party typed (party_statement, diligence) is that party's own published word
 * and is left alone unless it has the full system shape.
 */
export function withholdAnswerer(statement: string, cls?: string): string | null {
	const s = String(statement ?? '');
	const typed = cls === 'party_statement' || cls === 'diligence';
	const acceptance = s.startsWith(ACCEPTANCE);
	const m = NAMED.exec(s);
	// A system acceptance always names who accepted. One that somehow does not still loses its charge.
	if (!m) return acceptance && !typed ? publicAcceptanceHead(s) : null;
	const rest = s.slice(m.index + m[0].length);
	const k = rest.lastIndexOf(VIA);
	if (typed && k < 0) return null;
	const tail = k >= 0 ? rest.slice(k + VIA.length) : '.';
	if (acceptance) return `${publicAcceptanceHead(s)} Accepted ${THROUGH_A_LINK}${tail}`;
	return `${s.slice(0, m.index).replace(INITIALS, '')}${m[1]} ${THROUGH_A_LINK}${tail}`;
}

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
