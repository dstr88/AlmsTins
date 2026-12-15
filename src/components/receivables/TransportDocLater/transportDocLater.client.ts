/**
 * TransportDocLater behavior. For an opened record that answered "not known yet" it shows how long
 * the number has been missing, or when it was added. For the account that recorded it, while no
 * number is in, it shows the form; the server decides again who may add one.
 *
 * The number goes in a POST body, never a URL, and the box is emptied once it is saved. After a
 * save the page re-reads the record (host.refresh), so the facts, the checks and the age line all
 * come from the server; the outcome line and the duplicate flag stay through that one refresh and
 * go when another record opens. Text goes in with textContent only. Logic only, no CSS.
 */
import {
	TRANSPORT_DOC_ADD_BUSY, TRANSPORT_DOC_ADD_BUTTON, TRANSPORT_DOC_ADD_DEMO, TRANSPORT_DOC_ADD_DONE, TRANSPORT_DOC_ADD_DONE_NO_MATCH,
	TRANSPORT_DOC_ADD_FAILED, TRANSPORT_DOC_ADD_INVALID, TRANSPORT_DOC_ADD_RATE_LIMITED, TRANSPORT_DOC_ADD_SESSION, TRANSPORT_DOC_ADD_UNREACHABLE,
} from '@/lib/receivables/copy/transportDoc';
import { canAddTransportDoc, transportDocFact, transportDocLaterLine, type TransportDocRecordView } from '@/lib/receivables/transportDocView';
import { normalizeTransportDoc } from '@/lib/receivables/transportDoc';
import { duplicateFlagView, type DuplicateVariant } from '@/lib/receivables/duplicateView';
import { mountDuplicateFlag } from '../DuplicateFlag/duplicateFlag.client';

export const TRANSPORT_DOC_ADD_URL = '/api/verify/receivables/transport-doc-add';

/** The line for an answer of the add route. The server's own message wins when it sent one. */
export function transportDocAddLine(status: number, body: any, variant: DuplicateVariant = 'desk'): string {
	if (status === 200 && body?.ok === true) {
		// When the flag has something to say (a match, or a check that could not compare fully), it
		// says it under this line; "no other record matches" is only for a check that ran.
		const quiet = body.duplicateCheck?.state === 'no_match' && !duplicateFlagView(body, 'created', variant);
		return quiet ? TRANSPORT_DOC_ADD_DONE_NO_MATCH : TRANSPORT_DOC_ADD_DONE;
	}
	if (status === 401) return TRANSPORT_DOC_ADD_SESSION;
	if (body?.error === 'demo_readonly') return TRANSPORT_DOC_ADD_DEMO;
	if (status === 429) return TRANSPORT_DOC_ADD_RATE_LIMITED;
	return typeof body?.message === 'string' && body.message ? body.message : TRANSPORT_DOC_ADD_FAILED;
}

export interface TransportDocLaterHost {
	variant: 'desk' | 'client';
	/** Re-read the record on the page after a number was added. */
	refresh(id: string): void;
}

export interface TransportDocLaterHandle { update(rcv: TransportDocRecordView | null | undefined): void }

export function mountTransportDocLater(root: HTMLElement, host: TransportDocLaterHost, fetchImpl: typeof fetch = fetch): TransportDocLaterHandle {
	const line = root.querySelector<HTMLElement>('[data-tdl-line]');
	const own = root.querySelector<HTMLElement>('[data-tdl-own]');
	const form = root.querySelector<HTMLElement>('[data-tdl-form]');
	const type = root.querySelector<HTMLSelectElement>('[data-tdl-type]');
	const number = root.querySelector<HTMLInputElement>('[data-tdl-number]');
	const go = root.querySelector<HTMLButtonElement>('[data-tdl-go]');
	const out = root.querySelector<HTMLElement>('[data-tdl-out]');
	const flagRoot = root.querySelector<HTMLElement>('[data-rcv-root="dup-transport-doc"]');
	const flag = flagRoot ? mountDuplicateFlag(flagRoot, { variant: host.variant }) : null;
	let id = '';
	let busy = false;
	/** The record whose refresh after an add is still to come: its outcome stays on screen. */
	let justAdded = '';

	const say = (text: string) => { if (out) out.textContent = text; };
	const setBusy = (on: boolean) => {
		busy = on;
		if (go) { go.disabled = on; go.textContent = on ? TRANSPORT_DOC_ADD_BUSY : TRANSPORT_DOC_ADD_BUTTON; }
	};
	const emptyBox = () => { if (number) number.value = ''; if (type) type.selectedIndex = 0; };

	async function add(): Promise<void> {
		if (busy || !id) return;
		const doc = normalizeTransportDoc({ answer: 'number', type: type?.value, number: number?.value });
		if (doc?.answer !== 'number') { say(TRANSPORT_DOC_ADD_INVALID); number?.focus(); return; }
		const rid = id;
		setBusy(true);
		say('');
		try {
			const res = await fetchImpl(TRANSPORT_DOC_ADD_URL, {
				method: 'POST', headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ receivableId: rid, type: doc.type, number: doc.number }),
			});
			const body = await res.json().catch(() => null);
			// Another record was opened while this one saved: its view is not ours to write on.
			if (id !== rid) return;
			say(transportDocAddLine(res.status, body, host.variant));
			if (res.status === 200 && body?.ok === true) {
				emptyBox();
				if (form) form.hidden = true;
				flag?.update(body, 'created');
				justAdded = rid;
				host.refresh(rid);
			} else if (body?.error === 'already_added') {
				justAdded = rid;
				host.refresh(rid);
			}
		} catch {
			if (id === rid) say(TRANSPORT_DOC_ADD_UNREACHABLE);
		} finally {
			setBusy(false);
		}
	}

	go?.addEventListener('click', () => { void add(); });
	number?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); void add(); } });

	return {
		update(rcv) {
			const next = typeof rcv?.id === 'string' ? rcv.id : '';
			const keep = next !== '' && next === justAdded;
			if (!keep) { say(''); flag?.clear(); }
			if (next !== id) emptyBox();
			justAdded = '';
			id = next;

			const text = id ? transportDocLaterLine(rcv) : null;
			const open = !rcv?.transportDocAdded;
			if (line) {
				line.textContent = text ?? '';
				line.hidden = !text;
				line.classList.toggle('tdl__line--open', !!text && open);
			}
			// The Client Portal's facts have no transport document row, so the owner reads it here.
			const ownNumber = host.variant === 'client' && rcv?.yours === true ? rcv.transportDocNumber : null;
			const showOwn = typeof ownNumber === 'string' && ownNumber !== '';
			if (own) {
				const fact = showOwn ? transportDocFact(rcv?.details, ownNumber, rcv?.transportDocAdded) : null;
				own.textContent = fact ? `${fact.label}: ${fact.value}` : '';
				own.hidden = !fact;
			}
			if (form) form.hidden = !id || !canAddTransportDoc(rcv);
			// The refresh puts the desk's record view back at the top; the outcome is down here.
			if (keep) root.scrollIntoView?.({ block: 'center' });
		},
	};
}
