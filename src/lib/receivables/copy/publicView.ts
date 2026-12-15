/**
 * Copy for the public view of a receivable: what the lookup shows someone who holds the ID but
 * is neither the account that recorded the receivable nor a lender with a claim on it. Pure and
 * import-free, like every module under src/lib/receivables/copy/. Held to the bright-line rules
 * by tests/receivables/copy.test.ts.
 */

/** Replaces "by <name> (<role>) via a single-use link" in an answer's statement. */
export const THROUGH_A_LINK = 'through a single-use link';

/** Beside an answer whose name and role were left out. */
export const ANSWERER_NOT_SHOWN = 'name and role not shown here';

/** One line under a record shown in the public view. */
export const LIMITED_VIEW_NOTE = 'This is the public view. It leaves out the payment instructions, other contract details and the names of the people who answered. The account that recorded this receivable sees the whole record, and a lender with a claim on it sees all of it except the payment instructions. Sign in if that is you.';

/** In place of a fact the public view leaves out, where a page would otherwise say "not stated". */
export const NOT_IN_PUBLIC_VIEW = 'not shown in the public view';
