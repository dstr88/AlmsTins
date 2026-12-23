/**
 * Copy for a claim recorded while the duplicate check could not run: the line on the lender's own
 * claim, and the one email sent when the later check finds a match. Pure and import-free, and held
 * to the bright lines by tests/receivables/copy.test.ts.
 *
 * The match wording is the general one (DUPLICATE_DETAIL_ANY_MATCH) for every account: it never
 * says whether the other record is financed, which details matched, or anything about that record.
 */

/** Bump it whenever the email wording below, or the deal block it embeds, changes
 *  (tests/receivables/claimRecheck.test.ts pins the wording to the version). */
export const RECHECK_TEMPLATE_VERSION = 'claim-recheck/1';

/** Generic, like every receivables subject: nothing a lock screen could leak. */
export const RECHECK_SUBJECT = 'Your financing desk: a duplicate check found a match';
/** {deal} is NOTICE_LENDER_DEAL: the lender's own invoice number, figures and dates. */
export const RECHECK_EMAIL_MATCH =
	'Your claim against {deal} was recorded while the duplicate check was not available. The check has now run, and another record at Almstins shares details with this one. It may be the same invoice, or another invoice for the same order or shipment. Ask the debtor which invoices it has, and whether it has been told to pay any of them to someone else. If you have not advanced the money yet, ask first.';
export const RECHECK_EMAIL_OPEN = 'Open the record on your desk: {url}';

// ── The line on the lender's own claim (the desk) ──────────────────────────────

export const RECHECK_ROW_NOT_RUN = 'This claim was recorded without the duplicate check, which was not available.';
export const RECHECK_ROW_PENDING =
	'This claim was recorded without the duplicate check, which was not available. The check has not run on it yet. Almstins tries again every hour and shows the answer here.';
export const RECHECK_ROW_NO_MATCH =
	'This claim was recorded without the duplicate check. The check ran on {day}: no other record at Almstins matched then.';
export const RECHECK_ROW_MATCH =
	'This claim was recorded without the duplicate check. The check ran on {day}: another record at Almstins shares details with this one. It may be the same invoice, or another invoice for the same order or shipment. Check with the debtor.';
