/**
 * PublicView: the two fragments a page needs when the lookup answered with the public view
 * (src/lib/receivables/publicView.ts), as HTML strings for the pages' innerHTML builders.
 *
 *   - answerTextHtml: an answer's statement. The signed wording goes in quotation marks, as it
 *     always has. A statement with its answerer left out is no longer the signed wording, so it
 *     goes without the marks and says what was left out.
 *   - limitedNoteHtml: one line under a record shown in the public view; '' for the whole record.
 *
 * Every interpolated value goes through escapeHtml here. Styles: PublicView.css, loaded through
 * fragments.css.
 */
import { escapeHtml } from '@/lib/escapeHtml';
import { ANSWERER_NOT_SHOWN, LIMITED_VIEW_NOTE } from '@/lib/receivables/copy/publicView';

const flag = (x: unknown, key: string): boolean => !!x && typeof x === 'object' && (x as Record<string, unknown>)[key] === true;

export function answerTextHtml(answer: unknown): string {
	const statement = escapeHtml(String((answer as { statement?: unknown } | null)?.statement ?? ''));
	return flag(answer, 'answererWithheld')
		? `${statement} <span class="rcv-withheld">(${escapeHtml(ANSWERER_NOT_SHOWN)})</span>`
		: `“${statement}”`;
}

export function limitedNoteHtml(rcv: unknown): string {
	return flag(rcv, 'limited') ? `<p class="rcv-limited-note">${escapeHtml(LIMITED_VIEW_NOTE)}</p>` : '';
}
