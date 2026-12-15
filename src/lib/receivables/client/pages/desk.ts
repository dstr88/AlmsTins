/**
 * Entry module for the financing desk host page, loaded by its single
 * <script>import '@/lib/receivables/client/pages/desk';</script> line (plan convention 2).
 *
 * New desk behavior lives here, never in the host's inline script. Each widget is mounted once
 * on its data-rcv-root element (never a global ID) and follows the inline script through
 * hostBridge (onRecordLoaded, onBookLoaded, onCreateResult).
 *
 * The claim prompt (AckPrompt) belongs to the record that raised it. When the desk opens a
 * different record, or a lookup finds nothing, the open prompt closes, so a "Record it anyway"
 * drawn with one record's figures never sits under another record's claim card.
 *
 * Withdrawn records (S2): the WithdrawnNote shows above the decision banner while one is open,
 * and "Your book" adds a "withdrawn" tag to a withdrawn row's State cell, beside its open or
 * settled. The inline renderBook redraws the table on every search and filter without announcing
 * it, so the marks are put back after each redraw.
 *
 * Possible duplicates (S4):
 *   - the New client card checks its fields while they are typed (duplicatePrecheck) and shows
 *     the answer in the DuplicateFlag above the record step, then the create's own answer once the
 *     deal is recorded. While the recorded intake is locked, nothing is checked (the mode radios
 *     sit outside it and still change). "Start another deal" unlocks the intake (data-locked goes
 *     away; its fields are emptied without input events), which clears the flag and starts over;
 *   - an opened record shows the flag under the decision banner when another record matches it;
 *   - "Your book" adds a "possible duplicate" tag to a matching row's State cell.
 *
 * Transport document added later: an opened record that said "not known yet" shows how long ago
 * that was, and its owner a form to add the number once. "Your book" shows the same age under the
 * State of a row that still waits.
 */
import { onBookLoaded, onCreateResult, onRecordLoaded, requestRecordRefresh } from '@/lib/receivables/client/hostBridge';
import { closeAck } from '@/components/receivables/AckPrompt/ackPrompt.client';
import { mountNoticeInbox } from '@/components/receivables/NoticeInbox/noticeInbox.client';
import { mountPlanLine } from '@/components/receivables/PlanLine/planLine.client';
import { mountProofDownloads } from '@/components/receivables/ProofDownloads/proofDownloads.client';
import { mountWithdrawnNote } from '@/components/receivables/WithdrawnNote/withdrawnNote.client';
import { mountDuplicateFlag } from '@/components/receivables/DuplicateFlag/duplicateFlag.client';
import { mountTransportDocCheck } from '@/components/receivables/TransportDocCheck/transportDocCheck.client';
import { mountTransportDocLater } from '@/components/receivables/TransportDocLater/transportDocLater.client';
import { mountSeenBeforeForm } from '@/components/receivables/SeenBeforeForm/seenBeforeForm.client';
import { readPrecheckFields, wirePrecheck } from '@/components/receivables/duplicatePrecheck.client';
import { markDeskBook, markDeskBookDuplicates, markDeskBookSameShipment, markDeskBookTransportDocAges } from '@/lib/receivables/client/withdrawnRows';
import { bookWithdrawnIds } from '@/lib/receivables/withdrawn';
import { bookDuplicateIds, bookSameShipmentIds } from '@/lib/receivables/duplicateView';
import { bookTransportDocAges } from '@/lib/receivables/transportDocView';
import { mountUpdateRequest } from '@/components/receivables/UpdateRequest/updateRequest.client';

const claimPrompt = document.querySelector<HTMLElement>('[data-rcv-root="ack-claim"]');
let shownId: string | null | undefined;

if (claimPrompt) {
	onRecordLoaded((rcv) => {
		const id = rcv?.id ?? null;
		if (shownId !== undefined && id !== shownId) closeAck(claimPrompt);
		shownId = id;
	});
}

const withdrawnRecord = document.querySelector<HTMLElement>('[data-rcv-root="withdrawn-record"]');
if (withdrawnRecord) {
	const note = mountWithdrawnNote(withdrawnRecord);
	onRecordLoaded((rcv) => note.update(rcv));
}

const form = document.querySelector<HTMLElement>('[data-rcv-root="create-form"]');
const createFlagRoot = document.querySelector<HTMLElement>('[data-rcv-root="dup-create"]');
if (form && createFlagRoot) {
	const flag = mountDuplicateFlag(createFlagRoot, { variant: 'desk' });
	const lock = form.querySelector<HTMLElement>('[data-rcv-lock]');
	const precheck = wirePrecheck({
		root: form, read: () => readPrecheckFields(form), onResult: (a) => flag.update(a, 'precheck'),
		paused: () => !!lock?.dataset.locked,
	});
	onCreateResult((answer) => {
		if (!answer || !('duplicateCheck' in answer)) return;
		precheck.suspend();
		flag.update(answer, 'created');
	});
	if (lock) {
		new MutationObserver(() => {
			if (lock.dataset.locked) return;
			precheck.reset();
			flag.clear();
		}).observe(lock, { attributes: true, attributeFilter: ['data-locked'] });
	}
}

const recordFlagRoot = document.querySelector<HTMLElement>('[data-rcv-root="dup-record"]');
if (recordFlagRoot) {
	const flag = mountDuplicateFlag(recordFlagRoot, { variant: 'desk' });
	onRecordLoaded((rcv) => flag.update(rcv, 'record'));
}

const docLaterRoot = document.querySelector<HTMLElement>('[data-rcv-root="transport-doc-later"]');
if (docLaterRoot) {
	const later = mountTransportDocLater(docLaterRoot, { variant: 'desk', refresh: requestRecordRefresh });
	onRecordLoaded((rcv) => later.update(rcv));
}

// A number someone holds, checked against the opened record's keyed hash: yes or no.
const docCheckRoot = document.querySelector<HTMLElement>('[data-rcv-root="transport-doc-check"]');
if (docCheckRoot) {
	const check = mountTransportDocCheck(docCheckRoot);
	onRecordLoaded((rcv) => check.update(rcv as any));
}

const book = document.querySelector<HTMLElement>('[data-rcv-root="book"]');
if (book) {
	let withdrawn: ReadonlySet<string> = new Set();
	let duplicates: ReadonlySet<string> = new Set();
	let sameShipment: ReadonlySet<string> = new Set();
	let docAges: ReadonlyMap<string, string> = new Map();
	const mark = () => {
		markDeskBook(book, withdrawn);
		markDeskBookDuplicates(book, duplicates);
		markDeskBookSameShipment(book, sameShipment);
		markDeskBookTransportDocAges(book, docAges);
	};
	onBookLoaded((rows) => {
		withdrawn = bookWithdrawnIds(rows);
		duplicates = bookDuplicateIds(rows);
		sameShipment = bookSameShipmentIds(rows);
		docAges = bookTransportDocAges(rows);
		mark();
	});
	new MutationObserver(mark).observe(book, { childList: true });
}

// "Seen before?" (S6): the invoice-details check for someone who holds no receivable ID.
const seenBefore = document.querySelector<HTMLFormElement>('form[data-rcv-root="seen-before"]');
if (seenBefore) mountSeenBeforeForm(seenBefore);

// "Needs an update" (aging A4/D5): the banker's own claims in grace or past due, computed on
// load. Each row reopens the desk with that record on screen (?id=), where the status row's
// one-click Settled / Extend / Unpaid clears the item at the source.
const needsUpdate = document.querySelector<HTMLElement>('[data-rcv-root="needs-update"]');
if (needsUpdate) mountNoticeInbox(needsUpdate);

// Plan line (tier T3): which plan this account is on and how many contracts it holds open, from
// GET /plan, computed on load. It re-reads itself whenever a record reloads, since a claim
// recorded or released there changes the count.
const planLine = document.querySelector<HTMLElement>('[data-rcv-root="plan"]');
if (planLine) mountPlanLine(planLine);

// Record downloads: "Your signed records" under the claims, for the record on screen, and
// "Emails about each claim" (email statement) for this account's own claims on it.
const proofDownloads = document.querySelector<HTMLElement>('[data-rcv-root="proof-downloads"]');
if (proofDownloads) mountProofDownloads(proofDownloads);

const updateRequest = document.querySelector<HTMLElement>('[data-rcv-root="update-request"]');
if (updateRequest) mountUpdateRequest(updateRequest);
