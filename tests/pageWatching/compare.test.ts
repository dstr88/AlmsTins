import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { execute: async () => { throw new Error('no database here'); } } }));

import { comparePage, readPage, type OwnValue } from '../../src/lib/pageWatching/compare';
import { outcomeOf } from '../../src/lib/pageWatching/server/check';
import { paymentMark } from '../../src/lib/paymentMark';

/** What a page's marks mean for one watched address. Addresses are public examples or made up. */

const EVM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const EVM2 = '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359';
const THIEF = '0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb';
const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const TRON_THIEF = 'TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj';
const SOL = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOL_THIEF = 'So11111111111111111111111111111111111111112';
const BTC = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
const BTC_THIEF = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy';
const STRIPE = 'https://buy.stripe.com/test_abc123';

const addr = (id: string, value: string): OwnValue => ({ id, kind: 'address', value });
const link = (id: string, value: string): OwnValue => ({ id, kind: 'qr', value });
const page = (...marks: string[]) => `<html><body><h1>Pay us</h1>${marks.map((m) => `<p>${m}</p>`).join('')}</body></html>`;
const check = (html: string, watched: OwnValue, own: OwnValue[] = [watched], here?: string[]) => {
	const { outcome, foreign } = comparePage(readPage(html), watched, own, here);
	return foreign.length ? [outcome, foreign] : [outcome];
};

describe('the cases the old check got wrong, and the ones it got right', () => {
	it.each<[string, OwnValue, string, string]>([
		['an Ethereum address', addr('a', EVM), paymentMark('ethereum', EVM), paymentMark('ethereum', THIEF)],
		['a Tron address', addr('a', TRON), paymentMark('tron', TRON), paymentMark('tron', TRON_THIEF)],
		['a Solana address', addr('a', SOL), paymentMark('solana', SOL), paymentMark('solana', SOL_THIEF)],
		['a Bitcoin address', addr('a', BTC), paymentMark('bitcoin', BTC), paymentMark('bitcoin', BTC_THIEF)],
		['a Stripe link by another Stripe link', link('a', STRIPE), paymentMark('link', STRIPE), paymentMark('link', 'https://buy.stripe.com/test_thief')],
		['a Stripe link by a PayPal link', link('a', STRIPE), paymentMark('link', STRIPE), paymentMark('link', 'https://paypal.me/thief')],
	])('%s replaced is a change, and before that it is present', (_what, mine, good, swapped) => {
		expect(check(page(good), mine)).toEqual(['present']);
		expect(check(page(swapped), mine)[0]).toBe('changed');
	});

	it('a page that also names the USDC contract, with the address drawn by a script, is missing and no alarm of a swap', () => {
		const html = page('<span data-payment-address="ethereum">Loading…</span>', 'We accept USDC (0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48)');
		expect(check(html, addr('a', EVM))).toEqual(['missing']);
	});

	it('a script draws the address and nothing is marked: missing', () => {
		expect(check('<div id="app"></div><script>render("x")</script>', addr('a', EVM))).toEqual(['missing']);
	});

	it('an address on the page outside any mark changes nothing', () => {
		expect(check(page(paymentMark('ethereum', EVM), THIEF), addr('a', EVM))).toEqual(['present']);
	});
});

describe('several addresses on one page', () => {
	const own = [addr('a', EVM), addr('b', TRON), addr('c', BTC), link('d', STRIPE)];
	const all = page(paymentMark('ethereum', EVM), paymentMark('tron', TRON), paymentMark('bitcoin', BTC), paymentMark('link', STRIPE));

	it('the owner’s other registered addresses are no alarm, proven or not', () => {
		for (const d of own) expect(check(all, d, own)).toEqual(['present']);
	});

	it('one 0x address marked for three networks, and registered on one, is one wallet', () => {
		const three = page(...['ethereum', 'polygon', 'avalanche'].map((n) => paymentMark(n, EVM.toLowerCase())));
		expect(check(three, addr('a', EVM))).toEqual(['present']);
	});

	it('replacing the watched address with another of the owner’s own is "gone", not "changed"', () => {
		expect(check(page(paymentMark('tron', TRON)), own[0], own)).toEqual(['missing']);
	});

	it('one swapped mark among watched ones is told by the one that is gone, once', () => {
		const swapped = page(paymentMark('ethereum', THIEF), paymentMark('tron', TRON));
		const here = ['a', 'b'];
		expect(check(swapped, own[0], own, here)[0]).toBe('changed');
		expect(check(swapped, own[1], own, here)[0]).toBe('present');
	});

	it('a foreign mark added beside untouched ones is told once, by the first', () => {
		const added = page(paymentMark('ethereum', EVM), paymentMark('tron', TRON), paymentMark('ethereum', THIEF));
		expect(check(added, own[0], own, ['a', 'b'])).toEqual(['changed', [THIEF]]);
		expect(check(added, own[1], own, ['a', 'b'])[0]).toBe('present');
	});

	it('when the foreign one is added to the list, the page is right again', () => {
		expect(check(page(paymentMark('ethereum', EVM), paymentMark('ethereum', EVM2)), own[0], [...own, addr('e', EVM2)])).toEqual(['present']);
	});
});

describe('inside one mark', () => {
	it('a second address beside the first is a change', () => {
		expect(check(page(`<span data-payment-address="ethereum">${EVM} or ${THIEF}</span>`), addr('a', EVM))[0]).toBe('changed');
	});

	it('a wallet link that opens another address than the one shown is a change', () => {
		expect(check(page(`<a data-payment-address="bitcoin" href="bitcoin:${BTC_THIEF}">${BTC}</a>`), addr('a', BTC))[0]).toBe('changed');
		expect(check(page(`<a data-payment-address="bitcoin" href="bitcoin:${BTC}?amount=1">${BTC}</a>`), addr('a', BTC))).toEqual(['present']);
		expect(check(page(`<a data-payment-address="bitcoin" href="https://explorer.example/${BTC}">${BTC}</a>`), addr('a', BTC))).toEqual(['present']);
	});

	it('a payment link is read from where it points, not from what it says', () => {
		expect(check(page(`<a data-payment-address="link" href="https://paypal.me/thief">${STRIPE}</a>`), link('a', STRIPE))[0]).toBe('changed');
	});

	it('words around the address, its coin, or tracking on a link are not a change', () => {
		expect(check(page(`<span data-payment-address="tron">USDT: ${TRON} (TRC-20)</span>`), addr('a', TRON))).toEqual(['present']);
		expect(check(page(paymentMark('link', `${STRIPE}?utm_source=mail`)), link('a', STRIPE))).toEqual(['present']);
	});

	it('an address mistyped by one character is not the owner’s', () => {
		expect(check(page(`<span data-payment-address="tron">${TRON.slice(0, -1)}u</span>`), addr('a', TRON))[0]).toBe('changed');
	});
});

describe('a page that was not read whole', () => {
	const read = (html: string, truncated: boolean) => outcomeOf({ ok: true, html, truncated }, addr('a', EVM), [addr('a', EVM)], ['a']).outcome;

	it('is too long only when the mark was not in the part that was read', () => {
		expect(read(page('nothing'), true)).toBe('too_large');
		expect(read(page(paymentMark('ethereum', EVM)), true)).toBe('present');
		expect(read(page(paymentMark('ethereum', THIEF)), true)).toBe('changed');
		expect(read(page('nothing'), false)).toBe('missing');
	});

	it('a page that can’t be read is never taken as right', () => {
		for (const reason of ['invalid_url', 'unreachable', 'redirects'] as const) {
			expect(outcomeOf({ ok: false, reason }, addr('a', EVM), [addr('a', EVM)], ['a']).outcome).toBe('unreachable');
		}
	});
});
