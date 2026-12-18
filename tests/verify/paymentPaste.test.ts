import { describe, expect, it } from 'vitest';
import { PASTE_MAX_CHARS, readPaymentPaste } from '../../src/lib/paymentAddressInput';
import { paymentMark, readPaymentMarks } from '../../src/lib/paymentMark';

/** What the one box makes of a messy paste. Addresses are public examples or made up. */

const EVM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const EVM2 = '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359';
const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const BTC = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
const P2SH = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy';
const SOL = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const LINK = 'https://buy.stripe.com/test_abc123';
const EVM_RAILS = ['ethereum', 'polygon', 'avalanche'];
const one = (text: string) => {
	const p = readPaymentPaste(text);
	expect(p.problems, text).toEqual([]);
	expect(p.entries, text).toHaveLength(1);
	return p.entries[0];
};

describe('one address, however it is pasted', () => {
	it.each([
		['plain', TRON], ['spaces and line breaks', `\n\n   ${TRON}  \r\n`], ['quotes', `"${TRON}"`], ['curly quotes', `“${TRON}”`], ['a comma', `${TRON},`],
		['a bullet', `• ${TRON}`], ['brackets', `(${TRON})`], ['a full stop', `${TRON}.`], ['a tab', `\t${TRON}\t`], ['the mark', paymentMark('tron', TRON)],
		['a mark with other tags inside', `<div data-payment-address='tron'><b>${TRON.slice(0, 9)}</b>${TRON.slice(9)}</div>`],
	])('%s', (_name, text) => {
		expect(one(text)).toMatchObject({ kind: 'address', value: TRON, rails: ['tron'], checked: true, label: null });
	});

	it('a name on the same line is kept, before or after the address', () => {
		for (const text of [`${TRON} Online store`, `Online store: ${TRON}`, `Online store,${TRON}`, `"Online store", "${TRON}"`]) {
			expect(one(text)).toMatchObject({ value: TRON, label: 'Online store' });
		}
	});

	it('a payment URI loses its scheme and its amount', () => {
		expect(one(`bitcoin:${BTC}?amount=1`)).toMatchObject({ value: BTC, rails: ['bitcoin'] });
		expect(one(`litecoin:${P2SH}`)).toMatchObject({ value: P2SH, rails: ['litecoin'] });
		expect(one(`ethereum:${EVM}@1`)).toMatchObject({ value: EVM, rails: EVM_RAILS });
	});

	it('the network is asked only when the address leaves it open', () => {
		expect(one(EVM).rails).toEqual(EVM_RAILS);
		expect(one(P2SH).rails).toEqual(['bitcoin', 'litecoin']);
		expect(one(`Polygon ${EVM} Shop`)).toMatchObject({ rails: ['polygon'], label: 'Shop' });
		expect(one(paymentMark('avalanche', EVM)).rails).toEqual(['avalanche']);
	});

	it('an address with no check of its own says so', () => {
		expect(one(SOL)).toMatchObject({ rails: ['solana'], checked: false });
		expect(one(EVM.toLowerCase()).checked).toBe(false);
	});

	it('payment links and the text of a payment QR', () => {
		expect(one(LINK)).toMatchObject({ kind: 'qr', what: 'link', value: LINK });
		expect(one('paypal.me/shop')).toMatchObject({ kind: 'qr', value: 'https://paypal.me/shop' });
		expect(one(`Donations ${LINK}`)).toMatchObject({ value: LINK, label: 'Donations' });
		expect(one(paymentMark('link', LINK))).toMatchObject({ kind: 'qr', value: LINK });
		expect(one('upi://pay?pa=shop@bank&pn=Corner Shop')).toMatchObject({ kind: 'qr', what: 'code', value: 'upi://pay?pa=shop@bank&pn=Corner Shop' });
	});
});

describe('several at once', () => {
	it('lines, blank lines, marks and links together, in order', () => {
		const p = readPaymentPaste(`${TRON}\n\n${EVM}  Online store\r\n${paymentMark('bitcoin', BTC)}\n${LINK}\n`);
		expect(p.problems).toEqual([]);
		expect(p.entries.map((e) => [e.value, e.label])).toEqual([[TRON, null], [EVM, 'Online store'], [BTC, null], [LINK, null]]);
	});

	it('two on one line are both read, and a name there is given to neither', () => {
		const p = readPaymentPaste(`Shop ${EVM}, ${EVM2}`);
		expect(p.entries.map((e) => [e.value, e.label, e.source])).toEqual([[EVM, null, EVM], [EVM2, null, EVM2]]);
	});

	it('the same address twice is listed once and said so', () => {
		const p = readPaymentPaste(`${EVM}\n${EVM.toLowerCase()}\n${TRON}`);
		expect(p.entries.map((e) => e.value)).toEqual([EVM, TRON]);
		expect(p.problems).toEqual([{ reason: 'twice', source: EVM.toLowerCase() }]);
	});

	it('a bad line is handed back with its reason and the others still go through', () => {
		const typo = `${BTC.slice(0, -1)}b`;
		const p = readPaymentPaste(`hello there\n${TRON}\n${typo}\n${EVM.slice(0, -1)}\n${paymentMark('tron', EVM)}`);
		expect(p.entries.map((e) => e.value)).toEqual([TRON]);
		expect(p.problems).toEqual([
			{ reason: 'nothing', source: 'hello there' }, { reason: 'typo', source: typo }, { reason: 'broken', source: EVM.slice(0, -1) },
			{ reason: 'network', source: paymentMark('tron', EVM), names: ['Ethereum', 'Polygon', 'Avalanche'] },
		]);
	});

	it('text past the limit is handed back, not dropped', () => {
		const p = readPaymentPaste(`${TRON}${' '.repeat(PASTE_MAX_CHARS)}${BTC}`);
		expect(p.entries.map((e) => e.value)).toEqual([TRON]);
		expect(p.problems).toEqual([{ reason: 'nothing', source: BTC }]);
	});
});

it('never changes an address: every value read is a piece of what was pasted, and a split one is not joined', () => {
	expect(readPaymentPaste(`${TRON.slice(0, 10)} ${TRON.slice(10)}`)).toEqual({ entries: [], problems: [{ reason: 'nothing', source: `${TRON.slice(0, 10)} ${TRON.slice(10)}` }] });
	const pieces = [TRON, EVM, BTC, P2SH, SOL, `"${EVM}"`, `bitcoin:${BTC}`, 'Shop', ',', '\n', ' ', '\t'];
	for (let i = 0; i < 400; i++) {
		const text = Array.from({ length: 6 }, (_, k) => pieces[(i * 7 + k * k * 5 + i * k) % pieces.length]).join(i % 2 ? ' ' : '\n');
		for (const e of readPaymentPaste(text).entries) expect([TRON, EVM, BTC, P2SH, SOL]).toContain(e.value);
	}
	for (const cut of [1, 5, 20, 33]) expect(readPaymentPaste(TRON.slice(0, cut)).entries).toEqual([]);
});

describe('the mark on a page', () => {
	const read = (html: string) => readPaymentMarks(html).map((m) => [m.network, m.value]);

	it('reads what it writes, for an address and a link', () => {
		expect(read(`<p>Pay ${paymentMark('tron', TRON)} or ${paymentMark('link', `${LINK}?a=1&b=2`)}</p>`)).toEqual([['tron', TRON], ['link', `${LINK}?a=1&b=2`]]);
	});

	it('finds it however the page is written', () => {
		expect(read(`<SPAN class=x DATA-PAYMENT-ADDRESS=Tron>\n  ${TRON}\n</SPAN>`)).toEqual([['tron', TRON]]);
		expect(read(`<input data-payment-address="bitcoin" readonly value="${BTC}">`)).toEqual([['bitcoin', BTC]]);
		expect(read(`<span data-payment-address="tron"><span>${TRON.slice(0, 5)}</span><span>${TRON.slice(5)}</span></span><span>after</span>`)).toEqual([['tron', TRON]]);
		expect(read(`<a data-payment-address="link" href='${LINK}'>Pay here</a>`)).toEqual([['link', LINK]]);
		expect(read(`<span title="a > b" data-payment-address="tron">${TRON.slice(0, 4)}&#8203;${TRON.slice(4)}</span>`)).toEqual([['tron', TRON]]);
	});

	it('skips comments, scripts and styles, and text outside a mark', () => {
		expect(read(`<!-- ${paymentMark('tron', TRON)} --><script>const x = '${paymentMark('tron', TRON)}';</script><p>${TRON}</p>`)).toEqual([]);
		expect(read(`<span data-payment-address="tron"><script>evil()</script>${TRON}<!-- note --></span>`)).toEqual([['tron', TRON]]);
	});

	it('is not thrown off by what a script or an untidy tag holds', () => {
		expect(read(`<script>if (i<n && s != "don't") { x = '<a href="'; }</script>${paymentMark('tron', TRON)}<style>a>b{content:"<'"}</style>${paymentMark('bitcoin', BTC)}`)).toEqual([['tron', TRON], ['bitcoin', BTC]]);
		expect(read(`<p title=it's>5 < 6 & 7 > 2</p><br/>${paymentMark('tron', TRON)}`)).toEqual([['tron', TRON]]);
		expect(read(`<head><title>${paymentMark('tron', TRON)}</title></head><body>${paymentMark('bitcoin', BTC)}</body>`)).toEqual([['bitcoin', BTC]]);
	});

	it('an empty or unclosed mark is still reported', () => {
		expect(read('<span data-payment-address="tron"></span>')).toEqual([['tron', '']]);
		expect(read(`<span data-payment-address="tron">${TRON}`)).toEqual([['tron', TRON]]);
	});

	it('a page built to be slow is read quickly', () => {
		const t0 = performance.now();
		for (const html of ['<'.repeat(200_000), '<a '.repeat(100_000), `<a x="${'a'.repeat(300_000)}`, '<!--'.repeat(100_000), '<script>'.repeat(60_000), '<script></script>'.repeat(30_000), '<span data-payment-address="tron">'.repeat(15_000), `<a ${'b '.repeat(150_000)}`]) readPaymentMarks(html);
		expect(performance.now() - t0).toBeLessThan(3000);
	});
});
