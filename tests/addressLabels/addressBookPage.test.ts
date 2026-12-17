import { describe, it, expect, vi, beforeAll } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getAddressBook } from '../../src/i18n/components/addressBook';
import { EMPTY_DIRECTORY, type AddressLabel, type DirectoryData } from '../../src/lib/addressLabels/directory';
import type { QuarantineEntry } from '../../src/lib/quarantineEntry';

/**
 * The address book as the page draws it (src/components/dashboard/AddressLabels.tsx and
 * ./addressBook/), and its words in three languages.
 */

vi.stubGlobal('React', React);

const addr = (c: string) => `0x${c.repeat(40)}`;
const FRIEND = `0xaaaa${'1'.repeat(32)}bbbb`;
const FAKE = `0xaaaa${'7'.repeat(32)}bbbb`;
const DEPOSIT = addr('d');
const GUESS = addr('e');
const ROUTER = addr('c');
const COINBASE = 'cex:coinbase:acc1';

const labels: AddressLabel[] = [
	{ id: 'l1', address: FRIEND, label: 'Sam <b>', source: 'user', category: 'counterparty' },
	{ id: 'l2', address: ROUTER, label: 'Swap app', source: 'user', category: 'defi' },
];
const directory: DirectoryData = {
	...EMPTY_DIRECTORY, known: true,
	wallets: [{ id: 'w1', address: addr('1'), label: 'Main wallet', count: 3, lastAt: '2026-12-02T00:00:00.000Z' }],
	accounts: [{ key: COINBASE, source: 'coinbase', exchange: 'Coinbase', name: 'Coinbase', count: 12, lastAt: '2026-12-03T00:00:00.000Z' }],
	addresses: [
		{ address: FRIEND, sent: 2, received: 0, calls: 0, lastAt: '2026-12-01T00:00:00.000Z', links: [{ walletId: 'w1', sent: 2, received: 0 }] },
		{ address: DEPOSIT, sent: 0, received: 1, calls: 0, lastAt: '2026-12-01T00:00:00.000Z', links: [{ walletId: 'w1', sent: 0, received: 1 }] },
		{ address: addr('b'), sent: 1, received: 0, calls: 0, lastAt: '2026-12-01T00:00:00.000Z', links: [{ walletId: 'w1', sent: 1, received: 0 }] },
	],
	matched: [[DEPOSIT, COINBASE]],
	guesses: [{ address: GUESS, accountKey: COINBASE, direction: 'out', asset: 'ETH', amount: 1.5, at: '2026-12-01T00:00:00.000Z' }],
};
const quarantine: QuarantineEntry[] = [
	{ address: FAKE, signal: 'lookalike', imitates: { address: FRIEND, label: 'Sam' }, byUser: false, firstAt: null, transfers: 1, usdIn: 0, wallets: [] },
	{ address: addr('9'), signal: 'dust-only', imitates: null, byUser: false, firstAt: null, transfers: 1, usdIn: 0, wallets: [] },
];

let html = '';
beforeAll(async () => {
	const { AddressLabels } = await import('../../src/components/dashboard/AddressLabels');
	html = renderToStaticMarkup(React.createElement(AddressLabels, { labels, quarantine, directory }));
});

const part = (from: string, to?: string) => {
	const a = html.indexOf(from);
	expect(a, from).toBeGreaterThan(-1);
	return html.slice(a, to ? html.indexOf(to, a) : undefined);
};

describe('the page', () => {
	it('has the sections in order: wallets, not named yet, exchanges, apps, Danger zone', () => {
		const at = ['id="ab-wallets"', 'id="ab-unnamed"', 'id="ab-exchanges"', 'id="ab-apps"', 'id="ab-danger-title"'].map((s) => html.indexOf(s));
		expect(at.every((n) => n > -1)).toBe(true);
		expect([...at].sort((a, b) => a - b)).toEqual(at);
	});

	it('a QR icon on wallets and unnamed addresses, on nothing an exchange, an app or the Danger zone holds', () => {
		expect(part('id="ab-wallets"', 'id="ab-unnamed"').match(/class="ab-qr"/g)).toHaveLength(2);
		expect(part('id="ab-unnamed"', 'id="ab-exchanges"')).toContain('class="ab-qr"');
		expect(part('id="ab-exchanges"')).not.toContain('class="ab-qr"');
	});

	it('shows the last use, the transfers and the connections', () => {
		const wallets = part('id="ab-wallets"', 'id="ab-unnamed"');
		expect(wallets).toContain('Last used Dec 2, 2026');
		expect(wallets).toContain('Sends to Sam &lt;b&gt;');
		expect(wallets).toContain('You pay it from Main wallet');
	});

	it('an exchange\'s address is boxed, says whose it is, and warns when it only ever paid the user', () => {
		const ex = part('id="ab-exchanges"', 'id="ab-apps"');
		expect(ex).toContain('ab-exaddr');
		expect(ex).toContain('Belongs to Coinbase, not you');
		expect(ex).toContain('Never send here');
		expect(ex).toContain('Is this your Coinbase address?');
		expect(ex).toContain(GUESS);
	});

	it('the Danger zone shows a look-alike in full, with its different characters marked and no copy button or name button', () => {
		const danger = part('ab-danger-title');
		expect(danger.replace(/<[^>]+>/g, '')).toContain(FAKE);
		expect(danger).toContain('Looks like Sam, but is a different address');
		expect(danger).not.toMatch(/Copy|Add a name/);
		expect(danger).toContain('1 address that only sent you tiny amounts is in Quarantine');
		expect(html).not.toContain(addr('9'));
	});

	it('says so when the history could not be read', async () => {
		const { AddressLabels } = await import('../../src/components/dashboard/AddressLabels');
		const en = getAddressBook('en');
		const out = renderToStaticMarkup(React.createElement(AddressLabels, { labels, directory: { ...directory, known: false, tooLarge: true } }));
		expect(out).toContain(en.historyTooLarge);
		expect(out).not.toContain(en.neverUsed);
	});
});

describe('the words', () => {
	const samples = (lang: 'en' | 'es' | 'fr') =>
		Object.values(getAddressBook(lang)).flatMap((v) => {
			if (typeof v === 'string') return [v];
			const fn = v as (...a: unknown[]) => string;
			return [fn('Sample', 'x', 'y'), fn(1), fn(5), fn(null)];
		});

	it.each(['en', 'es', 'fr'] as const)('%s: the same keys, nothing empty, no em dash', (lang) => {
		expect(Object.keys(getAddressBook(lang))).toEqual(Object.keys(getAddressBook('en')));
		for (const s of samples(lang)) {
			expect(s.trim()).not.toBe('');
			expect(s).not.toContain('—');
		}
	});

	it.each(['en', 'es', 'fr'] as const)('%s: never calls an address safe, verified or protected', (lang) => {
		for (const s of samples(lang)) expect(s).not.toMatch(/\bsafe|\bsecure|protect|verified|\bsegur[oa]s?\b|protegid|verificad|\bsûre?s?\b|sécuris|protég|vérifié/i);
	});
});
