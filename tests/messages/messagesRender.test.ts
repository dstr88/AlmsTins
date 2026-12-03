import { describe, it, expect } from 'vitest';
import { renderMessageList, renderMessageRow, renderMessageWindow, statusLine, fill } from '../../src/lib/messagesInboxRender';
import { en, es, fr } from '../../src/i18n/dashboard/messages';

/**
 * The one client renderer for the Messages dialog (src/lib/messagesInboxRender.ts): every value
 * from the database is escaped in text and attribute position, so a subject containing a tag
 * renders as text, the way the admin mailbox renderer does.
 */
const fmt = (iso: string) => `DATE(${iso})`;

const msg = {
	id: 'm-1" onmouseover="alert(1)',
	kind: 'aave_liquidation',
	subject: '<img src=x onerror=alert(1)> Aave liquidation recorded',
	sentTo: 'member@example.com<script>',
	status: 'sent',
	attemptedAt: '2026-11-04T10:00:00.000Z',
	readAt: null,
};

describe('a subject with a tag renders as text', () => {
	it('in the list row, text and attributes alike', () => {
		const html = renderMessageRow(msg, en, fmt);
		expect(html).not.toContain('<img');
		expect(html).not.toContain('<script');
		expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; Aave liquidation recorded');
		expect(html).toContain('data-message-id="m-1&quot; onmouseover=&quot;alert(1)"');
		expect(html).toContain('aria-label="&lt;img src=x onerror=alert(1)&gt; Aave liquidation recorded"');
		expect(html).toContain('member@example.com&lt;script&gt;');
		// Only the renderer's own tags remain.
		const tags = [...html.matchAll(/<\/?([a-z]+)/g)].map((m) => m[1]);
		expect(new Set(tags)).toEqual(new Set(['button', 'span']));
	});

	it('in the message window, including the text as sent', () => {
		const html = renderMessageWindow({ ...msg, bodyText: 'Line one\n<b>bold</b> & more', lang: 'en' }, en, fmt);
		expect(html).toContain('Line one\n&lt;b&gt;bold&lt;/b&gt; &amp; more');
		expect(html).not.toContain('<b>');
		expect(html).toContain('<h2 class="message-window__subject" id="message-window-title">&lt;img');
	});
});

describe('the sent line', () => {
	it('says sent to the address on the local date, with the kind label', () => {
		const html = renderMessageRow({ ...msg, subject: 'Plain', sentTo: 'a@example.com', id: 'm-2' }, en, fmt);
		expect(html).toContain('Sent to a@example.com on DATE(2026-11-04T10:00:00.000Z)');
		expect(html).toContain('Aave liquidation notice');
		expect(html).toContain('messages-row--unread');
		expect(html).toContain('>Unread<');
	});

	it('says could not be sent for a failed or unconfigured send, and shows no date', () => {
		for (const status of ['failed', 'mail_unconfigured']) {
			const line = statusLine({ ...msg, status, sentTo: 'a@example.com' }, en, fmt);
			expect(line).toBe('Could not be sent to a@example.com; shown here instead');
		}
	});

	it('a read row has no unread mark', () => {
		const html = renderMessageRow({ ...msg, readAt: '2026-11-05T00:00:00.000Z' }, en, fmt);
		expect(html).not.toContain('messages-row--unread');
		expect(html).not.toContain('>Unread<');
	});

	it('an unknown kind falls back to the generic label', () => {
		expect(renderMessageRow({ ...msg, kind: 'something_new' }, en, fmt)).toContain('Email from Almstins');
	});

	it('an empty list shows the empty copy, escaped', () => {
		expect(renderMessageList([], en, fmt)).toBe(`<p class="messages-panel__empty">${en.empty}</p>`);
	});

	it('fill leaves an unknown placeholder alone', () => {
		expect(fill('{address} on {date} {x}', { address: 'a', date: 'd' })).toBe('a on d {x}');
	});

	it('renders in all three languages', () => {
		for (const t of [en, es, fr]) {
			const html = renderMessageRow({ ...msg, subject: 'Plain', sentTo: 'a@example.com' }, t, fmt);
			expect(html).toContain(t.kinds.aave_liquidation);
			expect(html).toContain(fill(t.sentLine, { address: 'a@example.com', date: 'DATE(2026-11-04T10:00:00.000Z)' }));
		}
	});
});
