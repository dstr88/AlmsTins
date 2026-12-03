import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { en as msgEn, es as msgEs, fr as msgFr, getMessages } from '../../src/i18n/dashboard/messages';
import { getDashboardCommon } from '../../src/i18n/dashboard/common';
import { getAlerts } from '../../src/i18n/dashboard/alerts';
import { items as faqEn } from '../../src/i18n/faq/en';
import { items as faqEs } from '../../src/i18n/faq/es';
import { items as faqFr } from '../../src/i18n/faq/fr';

// MESSAGE_KINDS lives beside the writer, which opens the database and the mail module at import.
vi.mock('@/lib/db', () => ({ db: { execute: async () => { throw new Error('DB-free test'); } } }));
vi.mock('@/lib/email', () => ({ sendMail: async () => { throw new Error('DB-free test'); } }));
import { MESSAGE_KINDS } from '../../src/lib/accountMessages';

/**
 * Copy pins for Messages (Dec 3, 2026): the pill and dialog exist in the three languages, the
 * FAQ entry and the Alerts note point at it, nothing says "delivered" (a row says the mail server
 * took the email, not that it reached the inbox), no em dash, and no tax characterization.
 */
const ROOT = path.resolve(__dirname, '../..');
const LANGS = ['en', 'es', 'fr'] as const;
const DELIVERED = /deliver|entregad|livré|livre/i;
const TAX_CHARACTERIZATION = /taxable|disposal|capital gain|imponible|imposable|plus-value/i;
const EM = '—';

describe('the Messages pill and dialog copy exist in EN, ES and FR', () => {
	for (const lang of LANGS) {
		it(lang, () => {
			const chrome = getDashboardCommon(lang).chrome;
			expect(chrome.messagesPill.length).toBeGreaterThan(3);
			expect(chrome.messagesTitle.length).toBeGreaterThan(8);
			const t = getMessages(lang);
			expect(t.lang).toBe(lang);
			for (const key of ['title', 'intro', 'markAllRead', 'empty', 'loadError', 'sentLine', 'notSentLine', 'kindFallback'] as const) {
				expect(t[key].length, key).toBeGreaterThan(0);
			}
			expect(t.sentLine).toContain('{address}');
			expect(t.sentLine).toContain('{date}');
			expect(t.notSentLine).toContain('{address}');
			expect(t.page).toContain('{page}');
			for (const kind of Object.values(MESSAGE_KINDS)) {
				expect(t.kinds[kind], kind).toBeTruthy();
			}
		});
	}

	it('the three locales label exactly the kinds the writer records, no more (the monthly digest is not an email)', () => {
		const keys = (t: typeof msgEn) => Object.keys(t.kinds).sort();
		const recorded = [...Object.values(MESSAGE_KINDS)].sort();
		expect(recorded).toHaveLength(11);
		expect(keys(msgEn)).toEqual(recorded);
		expect(keys(msgEs)).toEqual(recorded);
		expect(keys(msgFr)).toEqual(recorded);
		expect(keys(msgEn)).not.toContain('monthly_digest');
	});
});

describe('says sent, never delivered; no em dash; no tax characterization', () => {
	for (const lang of LANGS) {
		it(`dialog and pill, ${lang}`, () => {
			const all = JSON.stringify(getMessages(lang)) + JSON.stringify(getDashboardCommon(lang).chrome.messagesPill) + getDashboardCommon(lang).chrome.messagesTitle;
			expect(all).not.toMatch(DELIVERED);
			expect(all).not.toContain(EM);
			expect(all).not.toMatch(TAX_CHARACTERIZATION);
		});
	}
});

describe('the FAQ entry "Where can I see the emails Almstins sent me?"', () => {
	const faqs = { en: faqEn, es: faqEs, fr: faqFr };
	for (const lang of LANGS) {
		it(lang, () => {
			const item = faqs[lang].find((i) => i.id === 'faq-messages');
			expect(item, 'faq-messages exists').toBeTruthy();
			expect(item!.q).not.toContain(EM);
			expect(item!.a).not.toContain(EM);
			expect(item!.a).not.toMatch(TAX_CHARACTERIZATION);
			expect(item!.a).toMatch(/Messages|Mensajes/);
			// It explains "sent", and never promises delivery.
			expect(item!.a).not.toMatch(/delivered|entregado|livré/i);
		});
	}
	it('EN asks the question in the plan’s words', () => {
		expect(faqEn.find((i) => i.id === 'faq-messages')!.q).toBe('Where can I see the emails Almstins sent me?');
	});
});

describe('the Alerts page note points at Messages', () => {
	for (const lang of LANGS) {
		it(lang, () => {
			const note = getAlerts(lang).noteHealthAlert;
			expect(note).toMatch(/Messages|Mensajes/);
			expect(note.slice(note.indexOf('Messages') > -1 ? note.indexOf('Messages') : note.indexOf('Mensajes'))).not.toContain(EM);
		});
	}
});

describe('the changelog has the dated entry', () => {
	it('December 3, 2026, naming Messages, with no em dash and no "delivered"', () => {
		const text = readFileSync(path.join(ROOT, 'src/pages/changelog.astro'), 'utf8');
		const i = text.indexOf('Messages: a copy of every email Almstins sends you');
		expect(i).toBeGreaterThan(-1);
		const entry = text.slice(text.lastIndexOf('<article', i), text.indexOf('</article>', i));
		expect(entry).toContain('December 3, 2026');
		expect(entry).not.toContain(EM);
		expect(entry).not.toMatch(/delivered/i);
	});
});

describe('the Layout renders the pill, the badge and the two dialogs on the shared shell', () => {
	const layout = readFileSync(path.join(ROOT, 'src/layouts/Layout.astro'), 'utf8');
	it('pill with a badge, next to the help pill', () => {
		expect(layout).toContain('id="messages-pill"');
		expect(layout).toContain('id="messages-pill-badge" class="help-pill__badge" hidden');
		expect(layout).toContain('class="chrome-pills"');
	});
	it('both dialogs are <dialog class="dialog-shell dialog-shell--layer …">', () => {
		expect(layout).toMatch(/<dialog id="messages-dialog" class="dialog-shell dialog-shell--layer messages-layer"/);
		expect(layout).toMatch(/<dialog id="message-window" class="dialog-shell dialog-shell--layer messages-layer"/);
	});
	it('the list is fetched from the endpoints, not rendered by the server, and the badge reads once', () => {
		expect(layout).toContain("fetch('/api/messages/unread')");
		expect(layout).toContain('fetch(`/api/messages?page=${p}`)');
		expect(layout).toContain('fetch(`/api/messages/${encodeURIComponent(id)}`)');
		expect(layout).toContain("fetch('/api/messages/read-all', { method: 'POST' })");
		expect(layout).toContain("params.get('message')");
		expect(layout).toContain("from '@/lib/messagesInboxRender'");
	});
	it('the badge is the loss red, through the token', () => {
		const css = readFileSync(path.join(ROOT, 'src/layouts/Layout.css'), 'utf8');
		const badge = css.slice(css.indexOf('.help-pill__badge {'), css.indexOf('}', css.indexOf('.help-pill__badge {')));
		expect(badge).toContain('background: var(--loss)');
		expect(css).not.toMatch(/\.messages-[a-z_-]*[^}]*#[0-9a-f]{3,6}/i);
	});
});
