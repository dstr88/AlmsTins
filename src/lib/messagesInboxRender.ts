/**
 * messagesInboxRender.ts: the one renderer for the Messages dialog (src/layouts/Layout.astro).
 * The server renders only the pill and the empty dialogs; the client fetches the list and builds
 * these HTML strings. Subject, address and text come from the database, so every interpolated
 * value goes through escapeHtml, in text and attribute position alike, the way the admin mailbox
 * renderer does (src/components/admin/MailboxWindows.astro). A subject containing a tag renders
 * as text (tests/messages/messagesRender.test.ts).
 *
 * Pure strings, no DOM, so the tests run in node and the Layout script imports it as is.
 */
import { escapeHtml } from '@/lib/escapeHtml';
import type { MessagesLocale } from '@/i18n/dashboard/messages';
import type { AccountMessageDetail, AccountMessageSummary } from '@/lib/messagesInbox';

/** The strings the renderer needs: the locale as define:vars hands it over (plain JSON). */
export type MessagesStrings = Pick<
	MessagesLocale,
	'sentLine' | 'notSentLine' | 'unread' | 'empty' | 'kindFallback' | 'kinds'
>;

/** Formats an ISO time for the reader: the Layout passes formatDateTime with the zone name. */
export type DateFormatter = (iso: string) => string;

export function kindLabel(kind: string, t: MessagesStrings): string {
	return t.kinds[kind] ?? t.kindFallback;
}

/** Fills `{address}` and `{date}` in a copy string. Values are escaped by the caller. */
export function fill(template: string, values: Record<string, string>): string {
	return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in values ? values[key] : m));
}

/** "Sent to … on …" or "Could not be sent to …; shown here instead", already escaped. */
export function statusLine(m: AccountMessageSummary, t: MessagesStrings, fmtDate: DateFormatter): string {
	const address = escapeHtml(m.sentTo);
	if (m.status === 'sent') return fill(escapeHtml(t.sentLine), { address, date: escapeHtml(fmtDate(m.attemptedAt)) });
	return fill(escapeHtml(t.notSentLine), { address });
}

export function renderMessageRow(m: AccountMessageSummary, t: MessagesStrings, fmtDate: DateFormatter): string {
	const unread = !m.readAt;
	const cls = `messages-row${unread ? ' messages-row--unread' : ''}${m.status === 'sent' ? '' : ' messages-row--not-sent'}`;
	return (
		`<button type="button" class="${cls}" data-message-id="${escapeHtml(m.id)}" aria-label="${escapeHtml(m.subject)}">` +
		`<span class="messages-row__kind">${escapeHtml(kindLabel(m.kind, t))}` +
		(unread ? `<span class="messages-row__unread">${escapeHtml(t.unread)}</span>` : '') +
		`</span>` +
		`<span class="messages-row__subject">${escapeHtml(m.subject)}</span>` +
		`<span class="messages-row__line">${statusLine(m, t, fmtDate)}</span>` +
		`</button>`
	);
}

export function renderMessageList(items: AccountMessageSummary[], t: MessagesStrings, fmtDate: DateFormatter): string {
	if (!items.length) return `<p class="messages-panel__empty">${escapeHtml(t.empty)}</p>`;
	return items.map((m) => renderMessageRow(m, t, fmtDate)).join('');
}

/** The message in its own window: subject, the sent line, the text as sent. */
export function renderMessageWindow(m: AccountMessageDetail, t: MessagesStrings, fmtDate: DateFormatter): string {
	return (
		`<p class="message-window__kind">${escapeHtml(kindLabel(m.kind, t))}</p>` +
		`<h2 class="message-window__subject" id="message-window-title">${escapeHtml(m.subject)}</h2>` +
		`<p class="message-window__line">${statusLine(m, t, fmtDate)}</p>` +
		`<pre class="message-window__text">${escapeHtml(m.bodyText)}</pre>`
	);
}
