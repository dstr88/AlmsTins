/**
 * Copy for the two owner-only actions on a record: releasing a claim and marking a receivable
 * settled. The public check draws both buttons for every visitor, live for the account that owns
 * the claim or the receivable and gray for everyone else (OwnerButton). Pure and import-free, like
 * every module under src/lib/receivables/copy/. Held to the bright-line rules by
 * tests/receivables/copy.test.ts.
 */

/** The button on a claim that still stands. */
export const RELEASE_LABEL = 'Release';

/** The button under a receivable that is not settled. */
export const SETTLE_LABEL = 'Mark settled (buyer paid)';

/** The gray Release button's title: why it does nothing for this visitor, and what to do if it should. */
export const RELEASE_NOT_YOURS = 'Only the lender who registered this claim can release it. Sign in if that is you.';

/** The gray settle button's title. */
export const SETTLE_NOT_YOURS = 'Only the account that recorded this receivable can mark it settled. Sign in if that is you.';

/** One visible line under the record when any button is gray: a title does not show on a phone. */
export const OWNER_ONLY_NOTE = 'Gray buttons work only for the account that owns the claim or the receivable.';
