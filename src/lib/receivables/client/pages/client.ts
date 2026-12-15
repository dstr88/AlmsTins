/**
 * Entry module for the client portal host page, loaded by its single
 * <script>import '@/lib/receivables/client/pages/client';</script> line (plan convention 2).
 *
 * New client portal behavior lives here, never in the host's inline script. Each widget is mounted once
 * on its data-rcv-root element (never a global ID) and follows the inline script through
 * hostBridge (onRecordLoaded, onBookLoaded, onCreateResult).
 *
 * Withdrawn records (S2): a client who withdrew a record can still track it by ID while another
 * party's claim or statement keeps it on the public check. The WithdrawnNote then shows in "Where
 * it stands", so it never reads as a live record; marking it settled answers 410 withdrawn, and the
 * inline settle handler shows that answer's message.
 *
 * Possible duplicates (S4): "Record a receivable" checks its fields while they are typed and shows
 * the answer above its button, then the create's own answer. The client records his own invoice,
 * so the wording (duplicateView, client variant) allows that the match may be his financier's own
 * record of it. "Where it stands" shows the flag when another record matches, and "Your
 * receivables" tags a matching row.
 *
 * Transport document added later: "Where it stands" shows how long a "not known yet" answer has
 * stood, and the client a form to add the number once, on a record this account made. On a record
 * a lender made the form never shows, and the server would answer 404.
 */
import { onBookLoaded, onCreateResult, onRecordLoaded, requestRecordRefresh } from '@/lib/receivables/client/hostBridge';
import { mountWithdrawnNote } from '@/components/receivables/WithdrawnNote/withdrawnNote.client';
import { mountProofDownloads } from '@/components/receivables/ProofDownloads/proofDownloads.client';
import { mountDuplicateFlag } from '@/components/receivables/DuplicateFlag/duplicateFlag.client';
import { mountTransportDocLater } from '@/components/receivables/TransportDocLater/transportDocLater.client';
import { readPrecheckFields, wirePrecheck } from '@/components/receivables/duplicatePrecheck.client';
import { markClientMineDuplicates, markClientMineSameShipment } from '@/lib/receivables/client/withdrawnRows';
import { bookDuplicateIds, bookSameShipmentIds } from '@/lib/receivables/duplicateView';
import { mountUpdateRequest } from '@/components/receivables/UpdateRequest/updateRequest.client';

const withdrawnRecord = document.querySelector<HTMLElement>('[data-rcv-root="withdrawn-record"]');
if (withdrawnRecord) {
	const note = mountWithdrawnNote(withdrawnRecord);
	onRecordLoaded((rcv) => note.update(rcv));
}

const form = document.querySelector<HTMLElement>('[data-rcv-root="create-form"]');
const createFlagRoot = document.querySelector<HTMLElement>('[data-rcv-root="dup-create"]');
if (form && createFlagRoot) {
	const flag = mountDuplicateFlag(createFlagRoot, { variant: 'client' });
	const precheck = wirePrecheck({ root: form, read: () => readPrecheckFields(form), onResult: (a) => flag.update(a, 'precheck') });
	onCreateResult((answer) => {
		if (!answer || !('duplicateCheck' in answer)) return;
		precheck.suspend();
		flag.update(answer, 'created');
	});
}

const recordFlagRoot = document.querySelector<HTMLElement>('[data-rcv-root="dup-record"]');
if (recordFlagRoot) {
	const flag = mountDuplicateFlag(recordFlagRoot, { variant: 'client' });
	onRecordLoaded((rcv) => flag.update(rcv, 'record'));
}

const docLaterRoot = document.querySelector<HTMLElement>('[data-rcv-root="transport-doc-later"]');
if (docLaterRoot) {
	const later = mountTransportDocLater(docLaterRoot, { variant: 'client', refresh: requestRecordRefresh });
	onRecordLoaded((rcv) => later.update(rcv));
}

const mine = document.querySelector<HTMLElement>('[data-rcv-root="mine"]');
if (mine) onBookLoaded((rows) => { markClientMineDuplicates(mine, bookDuplicateIds(rows)); markClientMineSameShipment(mine, bookSameShipmentIds(rows)); });

// Record downloads: "Your signed records" under "Claimed against it", for the record being
// tracked. Only this account's own records are listed (the route filters by tenant): a receivable
// the client recorded here, and its settlement. Answers given by emailed link are filed under the
// financier who asked and are downloaded from that link instead (C1, Option 1).
// The same card carries "Emails about each claim" (email statement): every claim on a record
// this account is the client of, with its summary lines and a signed download.
const proofDownloads = document.querySelector<HTMLElement>('[data-rcv-root="proof-downloads"]');
if (proofDownloads) mountProofDownloads(proofDownloads);

const updateRequest = document.querySelector<HTMLElement>('[data-rcv-root="update-request"]');
if (updateRequest) mountUpdateRequest(updateRequest);
