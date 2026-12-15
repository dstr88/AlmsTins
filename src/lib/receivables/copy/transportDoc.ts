/**
 * Copy for the transport document question on the desk, registry and Client Portal create forms
 * (TransportDocField), and for how a record shows its answer. Pure and import-free, like every
 * module under src/lib/receivables/copy/. Held to the bright-line rules by
 * tests/receivables/copy.test.ts.
 *
 * The answer is what the person entering the receivable said. Nothing here says Almstins checked
 * it, holds or controls the document, or has any part in who controls the goods.
 */

/** The question's legend, on all three forms. */
export const TRANSPORT_DOC_LEGEND = 'Transport document';

/** The hint under the legend. */
export const TRANSPORT_DOC_HINT = 'Required. The bill of lading, eBL, air waybill or CMR note for the goods on this invoice. With its number, the duplicate check can tell when another invoice cites the same shipment. The record keeps the number only as a keyed hash: you can see what you typed, and another lender can check a number they hold against it, with a yes or no. If you pick “Not known yet”, you can add the number later, once.';

/** A create with a number when the number cannot be kept as a keyed hash right now. */
export const TRANSPORT_DOC_UNAVAILABLE = 'The transport document number cannot be recorded right now. Pick “Not known yet”, or try again later.';

/** The three answers. None is picked in advance. */
export const TRANSPORT_DOC_ANSWER_NUMBER = 'It has a number';
export const TRANSPORT_DOC_ANSWER_NONE = 'No transport document (services, or goods that did not ship)';
export const TRANSPORT_DOC_ANSWER_NOT_KNOWN = 'Not known yet (the shipping papers are not in hand)';

/** The type and number, shown when the answer is "It has a number". */
export const TRANSPORT_DOC_TYPE_LABEL = 'Type';
export const TRANSPORT_DOC_NUMBER_LABEL = 'Number';
/** Shown in both number boxes: the create forms, and the check of a number someone holds. The
 *  number is the transport document's own, so the placeholder points at that paper, not the invoice. */
export const TRANSPORT_DOC_NUMBER_PLACEHOLDER = 'The number printed on the document';

/** The types, by the value stored in details.transportDoc.type. */
export const TRANSPORT_DOC_TYPE_NAMES = {
	bill_of_lading: 'Bill of lading or eBL',
	air_waybill: 'Air waybill',
	cmr: 'CMR road consignment note',
	other: 'Other',
} as const;

/** The form's answer when the question is left unanswered or the number is empty. */
export const TRANSPORT_DOC_REQUIRED = 'Answer the transport document question: give its number, or say there is none or that it is not known yet.';

/** How a record shows the answer (label, then value). */
export const TRANSPORT_DOC_RECORD_LABEL = 'Transport document';
export const TRANSPORT_DOC_RECORD_NONE = 'None (no transport document)';
export const TRANSPORT_DOC_RECORD_NOT_KNOWN = 'Not known when recorded';
/** A number answer seen by anyone but the record's owner: the record holds a keyed hash only. */
export const TRANSPORT_DOC_RECORD_NUMBER_HIDDEN = 'number kept as a keyed hash (check one you hold below)';

/** Checking a number someone holds against a record: a yes or no, never the number. */
export const TRANSPORT_DOC_CHECK_LABEL = 'Check a transport document number you hold';
export const TRANSPORT_DOC_CHECK_BUTTON = 'Check';
export const TRANSPORT_DOC_CHECK_MATCH = 'It matches the number recorded with this receivable.';
export const TRANSPORT_DOC_CHECK_NO_MATCH = 'It does not match the number recorded with this receivable.';
export const TRANSPORT_DOC_CHECK_NO_NUMBER = 'This receivable has no transport document number to check against.';
export const TRANSPORT_DOC_CHECK_UNAVAILABLE = 'The check is not available right now.';
/** A record recorded before the question was asked. */
export const TRANSPORT_DOC_RECORD_NOT_ASKED = 'Recorded before this question was asked';

/** The Client Portal's line under the answers: the client's own statement. */
export const TRANSPORT_DOC_CLIENT_NOTE = 'Your answer is recorded with your invoice, in your name.';

// ── The number added later, once, to a record that said "not known yet" ──

/** How long the number has been missing. {days} is whole UTC days since the record was made. */
export const TRANSPORT_DOC_AGE_TODAY = 'Transport document not known yet, recorded today.';
export const TRANSPORT_DOC_AGE_ONE_DAY = 'Transport document not known yet, 1 day.';
export const TRANSPORT_DOC_AGE_DAYS = 'Transport document not known yet, {days} days.';

/** The record's history once the number is in. */
export const TRANSPORT_DOC_HISTORY = 'Recorded {recorded} with the transport document not known yet. Number added {added}.';
/** The same, when a date can't be read. */
export const TRANSPORT_DOC_HISTORY_UNDATED = 'Recorded with the transport document not known yet. The number was added later.';

/** The form, shown only to the account that recorded the receivable. */
export const TRANSPORT_DOC_ADD_LEGEND = 'Add the transport document number';
export const TRANSPORT_DOC_ADD_HINT = 'You can add it once, so check it against the document first: it can’t be changed afterwards. It goes on the record as a signed, dated entry, and the record still shows that the number was not known when you made it. Almstins then runs the duplicate check again and warns you if another record matches.';
/** The Client Portal's line under the form: the client's own statement. */
export const TRANSPORT_DOC_ADD_CLIENT_NOTE = 'The number is recorded with your invoice, in your name.';
export const TRANSPORT_DOC_ADD_BUTTON = 'Add the number';
export const TRANSPORT_DOC_ADD_BUSY = 'Adding…';

/** After it is added, by what the duplicate check then found. A match, a check that could not run
 *  and a record with no debtor reference are explained by the flag under this line. */
export const TRANSPORT_DOC_ADD_DONE = 'Number added.';
export const TRANSPORT_DOC_ADD_DONE_NO_MATCH = 'Number added. The duplicate check ran again, and no other record at Almstins matches.';

/** Why a number was not added. The route answers with these, and the form shows them. */
export const TRANSPORT_DOC_ADD_NOT_FOUND = 'None of your own records has that ID. Only the account that recorded a receivable can add its transport document number.';
export const TRANSPORT_DOC_ADD_INVALID = 'Pick the type and enter the number printed on the transport document.';
export const TRANSPORT_DOC_ADD_ALREADY = 'This record already has its transport document number.';
export const TRANSPORT_DOC_ADD_NONE_FINAL = 'This record says there is no transport document. That answer is final.';
export const TRANSPORT_DOC_ADD_NOT_ASKED = 'This record was made before the transport document question was asked, so a number can’t be added to it.';
export const TRANSPORT_DOC_ADD_UNAVAILABLE = 'The transport document number can’t be recorded right now. Nothing was saved. Try again later.';
export const TRANSPORT_DOC_ADD_SESSION = 'Your session ended. Sign in again, then add the number.';
export const TRANSPORT_DOC_ADD_DEMO = 'The demo account can’t add a number.';
export const TRANSPORT_DOC_ADD_RATE_LIMITED = 'Too many tries for now. Wait an hour, then try again.';
export const TRANSPORT_DOC_ADD_FAILED = 'The number was not added. Try again.';
export const TRANSPORT_DOC_ADD_UNREACHABLE = 'Could not reach the registry. Reload the record to see whether the number was added.';
