/**
 * The payment mark: a small label a business puts around the address or payment link its page
 * shows, so a reader can find it without guessing.
 *
 *   <span data-payment-address="tron">T…</span>
 *   <a data-payment-address="link" href="https://buy.stripe.com/…">Pay</a>
 *   <input data-payment-address="bitcoin" value="bc1…" readonly>
 *
 * The attribute's value is the network's name, or "link" for a payment link. The name is neutral on
 * purpose, like /.well-known/payment-addresses: Almstins defines the format and anyone may use it.
 *
 * readPaymentMarks() reads only what is inside a mark. Comments, scripts and styles are skipped, so
 * text a visitor never sees is not read as the page's address.
 *
 * Pure: no database, no network, no DOM. The form on the dashboard and the server share it.
 */

export const PAYMENT_MARK_ATTRIBUTE = 'data-payment-address';
/** What the attribute holds for a payment link, where an address has its network's name. */
export const PAYMENT_MARK_LINK = 'link';

export interface PaymentMark {
	/** The attribute's value, trimmed and lowercased: a network's name or "link". */
	network: string;
	/** What is inside the mark: the address, or the link it points to. '' when it is empty. */
	value: string;
	/** On a link element, where it points; null otherwise. */
	href: string | null;
	/** Where the mark starts and ends in the text it was read from. */
	start: number;
	end: number;
}

const escapeHtml = (s: string): string =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The finished mark for a page: an address in a span, a payment link as a link. */
export function paymentMark(network: string, value: string): string {
	const v = escapeHtml(value);
	return network === PAYMENT_MARK_LINK
		? `<a ${PAYMENT_MARK_ATTRIBUTE}="${PAYMENT_MARK_LINK}" href="${v}">${v}</a>`
		: `<span ${PAYMENT_MARK_ATTRIBUTE}="${escapeHtml(network)}">${v}</span>`;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', zwnj: '', zwj: '' };

/** The text HTML entities stand for: the named ones an address or link can meet, and every number. */
function decodeEntities(s: string): string {
	return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (whole, body: string) => {
		if (body[0] !== '#') return NAMED[body.toLowerCase()] ?? whole;
		const code = /^#x/i.test(body) ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
		return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
	});
}

/** Characters nobody sees: zero-width spaces and joiners, soft hyphens, direction marks. */
const INVISIBLE = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
const textOf = (s: string): string => decodeEntities(s).replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();

/** Elements whose content is not page text. */
const SKIPPED = new Set(['script', 'style', 'template', 'noscript', 'title']);
/** Elements with no content and no closing tag. */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

interface Tag { name: string; closing: boolean; attributes: string; start: number; end: number }

/**
 * The next tag at or after `from`, or null at the end. A comment comes back as a tag with no name.
 * One pass, character by character: a page is somebody else's text, and a pattern that backtracks
 * could be made to run for minutes. A tag or comment that never ends runs to the end of the text.
 */
function nextTag(html: string, from: number): Tag | null {
	for (let at = html.indexOf('<', from); at !== -1; at = html.indexOf('<', at + 1)) {
		if (html.startsWith('<!--', at)) {
			const close = html.indexOf('-->', at + 4);
			return { name: '', closing: false, attributes: '', start: at, end: close === -1 ? html.length : close + 3 };
		}
		const closing = html[at + 1] === '/';
		let i = at + (closing ? 2 : 1);
		if (!/[a-zA-Z]/.test(html[i] ?? '')) continue;
		const nameStart = i;
		while (i < html.length && /[a-zA-Z0-9-]/.test(html[i])) i++;
		const name = html.slice(nameStart, i).toLowerCase();
		const attrStart = i;
		let quote = '';
		let afterEquals = false; // a quote opens a value only right after "=" (title=it's is one value)
		for (; i < html.length; i++) {
			const ch = html[i];
			if (quote) { if (ch === quote) quote = ''; continue; }
			if (afterEquals && (ch === '"' || ch === "'")) quote = ch;
			if (!/\s/.test(ch)) afterEquals = ch === '=';
			if (ch === '>') return { name, closing, attributes: html.slice(attrStart, i), start: at, end: i + 1 };
		}
		return { name: '', closing: false, attributes: '', start: at, end: html.length };
	}
	return null;
}

/** The value of one attribute in a tag's text, or null when it isn't there. */
function attribute(tag: string, name: string): string | null {
	const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
	for (const m of tag.matchAll(re)) {
		if (m[1].toLowerCase() === name) return decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
	}
	return null;
}

/** Every payment mark in a page's HTML, or in pasted text, in order. */
export function readPaymentMarks(html: string): PaymentMark[] {
	const source = String(html ?? '');
	const marks: PaymentMark[] = [];
	let open: { name: string; network: string; href: string | null; depth: number; start: number; text: string; from: number } | null = null;

	const finish = (end: number, textEnd: number) => {
		if (!open) return;
		const inside = textOf(open.text + source.slice(open.from, textEnd));
		const value = open.network === PAYMENT_MARK_LINK && open.href ? open.href.trim() : inside;
		marks.push({ network: open.network, value, href: open.href, start: open.start, end });
		open = null;
	};

	for (let tag: Tag | null = nextTag(source, 0); tag; tag = nextTag(source, tag.end)) {
		const { name, closing, start: at, end: after } = tag;
		if (open) {
			// Text up to this tag counts; the tag itself doesn't.
			open.text += source.slice(open.from, at);
			open.from = after;
		}
		if (!name) continue; // a comment
		if (!closing && SKIPPED.has(name)) {
			// Its content is not HTML (a script holds "<" and quotes of its own): jump to its closing tag.
			const close = new RegExp(`</${name}[\\s/>]`, 'gi');
			close.lastIndex = after;
			const found = close.exec(source);
			if (!found) { open = null; break; }
			tag = nextTag(source, found.index)!;
			if (open) open.from = tag.end;
			continue;
		}
		if (open) {
			if (name === open.name) open.depth += closing ? -1 : VOID.has(name) ? 0 : 1;
			if (open.depth === 0) { open.from = at; finish(after, at); }
			continue;
		}
		if (closing) continue;
		const network = attribute(tag.attributes, PAYMENT_MARK_ATTRIBUTE);
		if (network === null) continue;
		const mark = network.trim().toLowerCase();
		if (VOID.has(name)) {
			marks.push({ network: mark, value: (attribute(tag.attributes, 'value') ?? '').replace(INVISIBLE, '').trim(), href: null, start: at, end: after });
			continue;
		}
		open = { name, network: mark, href: name === 'a' ? attribute(tag.attributes, 'href') : null, depth: 1, start: at, text: '', from: after };
	}
	if (open) finish(source.length, source.length); // never closed: to the end of the text
	return marks;
}
