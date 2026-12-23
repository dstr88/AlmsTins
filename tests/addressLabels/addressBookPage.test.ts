import { describe, it, expect, vi, beforeAll } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getAddressBook } from '../../src/i18n/components/addressBook';
import { buildAddressBook, EMPTY_DIRECTORY, type AddressLabel, type DirectoryData } from '../../src/lib/addressLabels/directory';
import type { WalletRiskView } from '../../src/lib/walletRisks/rules';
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
	{ address: addr('6'), signal: 'dust-only', imitates: null, byUser: true, firstAt: null, transfers: 99, usdIn: 0, wallets: [] },
	{ address: addr('9'), signal: 'dust-only', imitates: null, byUser: false, firstAt: null, transfers: 1, usdIn: 0, wallets: [] },
];

const wallets = [
	{ id: 'w1', address: addr('1'), label: 'Main wallet' },
	{ id: 'w2', address: addr('2'), label: 'Old wallet' },
];
const risks: WalletRiskView[] = [
	{ walletId: 'w2', address: addr('2'), label: 'Old wallet', risks: [{ key: 'browser', level: 'red', code: 'browser' }], browser: null, checkedAt: null, unfinished: [], fundsUsd: null, hasFunds: false },
];

let html = '';
beforeAll(async () => {
	const { AddressLabels } = await import('../../src/components/dashboard/AddressLabels');
	html = renderToStaticMarkup(React.createElement(AddressLabels, { labels, wallets, quarantine, directory, risks, download: React.createElement('p', null, 'DOWNLOAD') }));
});

const part = (from: string, to?: string) => {
	const a = html.indexOf(from);
	expect(a, from).toBeGreaterThan(-1);
	return html.slice(a, to ? html.indexOf(to, a) : undefined);
};

describe('the page', () => {
	it('your wallets, then exchanges, the named, the folded sections, and the Danger zone last', () => {
		const at = ['id="ab-yours"', 'id="ab-exchanges"', 'id="ab-named"', 'id="ab-unnamed"', 'id="ab-why"', 'id="ab-apps"', 'DOWNLOAD', 'id="ab-danger-title"'].map((s) => html.indexOf(s));
		expect(at.every((n) => n > -1)).toBe(true);
		expect([...at].sort((a, b) => a - b)).toEqual(at);
		expect(html.lastIndexOf('<section')).toBeLessThan(html.indexOf('id="ab-danger-title"'));
	});

	it('addresses not named yet, why to name them, and apps start closed', () => {
		expect(html.match(/<details class="ab-fold">/g)).toHaveLength(3);
		expect(html).not.toMatch(/<details[^>]* open/);
	});

	it('only the user\'s own wallets are in Your wallets; the people they named have their own section', () => {
		const yours = part('id="ab-yours"', 'id="ab-exchanges"');
		expect(yours).toContain('Main wallet');
		expect(yours).not.toContain('Open Sam');
		const named = part('id="ab-named"', 'id="ab-unnamed"');
		expect(named).toContain('Sam &lt;b&gt;');
		expect(named).not.toContain('id="wallet-w1"');
	});

	it('a wallet has Copy, QR and Details; a warned one has only Details and says to read the warning', () => {
		const yours = part('id="wallet-w1"', 'id="wallet-w2"');
		expect(yours).toContain('ab-act--copy');
		expect(yours).toContain('ab-act--qr');
		expect(yours).toContain('Details: Main wallet');
		const red = part('id="wallet-w2"', 'id="ab-exchanges"');
		expect(red).toContain('Details: Old wallet');
		expect(red).toContain('Read the warning in Details');
		expect(red).not.toMatch(/ab-act--copy|ab-act--qr/);
	});

	it('Copy and QR only where coins are meant to go: nothing an exchange, an app or the Danger zone holds', () => {
		const named = part('id="ab-named"', 'id="ab-unnamed"');
		expect(named).toContain('ab-act--copy');
		expect(named).toContain('ab-act--qr');
		const unnamed = part('id="ab-unnamed"', 'id="ab-why"');
		expect(unnamed).toContain('ab-act--qr');
		expect(unnamed).not.toContain('ab-act--copy');
		for (const held of [part('id="ab-exchanges"', 'id="ab-named"'), part('id="ab-apps"')]) expect(held).not.toMatch(/ab-act--copy|ab-act--qr/);
	});

	it('shows the last use, the transfers and the connections', () => {
		const yours = part('id="ab-yours"', 'id="ab-exchanges"');
		expect(yours).toContain('Last used Dec 2, 2026');
		expect(yours).toContain('Sends to Sam &lt;b&gt;');
		expect(part('id="ab-named"', 'id="ab-unnamed"')).toContain('You pay it from Main wallet');
	});

	it('a wallet added since the history was read is listed, and one deleted is gone', async () => {
		const { AddressLabels } = await import('../../src/components/dashboard/AddressLabels');
		const out = renderToStaticMarkup(React.createElement(AddressLabels, { labels, directory, wallets: [{ id: 'w9', address: addr('8'), label: 'New one' }] }));
		expect(out).toContain('id="wallet-w9"');
		expect(out).not.toContain('id="wallet-w1"');
	});

	it('an exchange\'s address is boxed, says whose it is, and warns when it only ever paid the user', () => {
		const ex = part('id="ab-exchanges"', 'id="ab-named"');
		expect(ex).toContain('ab-exaddr');
		expect(ex).toContain('Belongs to Coinbase, not you');
		expect(ex).toContain('Never send here');
		// The address to confirm is behind "Show more", and the button says so.
		expect(ex).toContain('Show 1 more · 1 to confirm');
		expect(ex).not.toContain(GUESS);
	});

	it('an exchange shows its most recently used address, and the rest on request or in a search', async () => {
		const { ExchangeRow } = await import('../../src/components/dashboard/addressBook/ExchangeRow');
		const matched: [string, string][] = [[addr('3'), COINBASE], [addr('4'), COINBASE], [addr('5'), COINBASE]];
		const addresses = [['3', 90, '2025-01-01'], ['4', 1, '2026-11-01'], ['5', 5, '2026-01-01']].map(([c, sent, day]) =>
			({ address: addr(String(c)), sent: Number(sent), received: 0, calls: 0, lastAt: `${day}T00:00:00.000Z`, links: [] }));
		const { exchanges: [group] } = buildAddressBook({ labels: [], quarantine: [], data: { ...directory, addresses, matched } });
		expect(group.addresses.map((e) => e.address)).toEqual([addr('4'), addr('5'), addr('3')]);
		const row = (showAll: boolean) => renderToStaticMarkup(React.createElement(ExchangeRow, { group, known: true, showAll, onOpen: () => {}, onAdd: () => {}, onNotMine: () => {}, save: async () => ({ ok: true }) } as never));
		expect(row(false).match(/class="ab-exaddr"/g)).toHaveLength(1);
		expect(row(false)).toContain('Show 3 more · 1 to confirm');
		expect(row(true).match(/class="ab-exaddr"/g)).toHaveLength(3);
		expect(row(true)).toContain('Is this your Coinbase address?');
		expect(row(true)).not.toMatch(/Show \d+ more|Show less/);
	});

	it('an empty row is left out only for something that is no exchange', () => {
		const account = (source: string) => ({ key: `cex:${source}:unassigned`, source, exchange: source, name: source, count: 1, lastAt: '' });
		const label = (address: string): AddressLabel => ({ id: address, address, label: address, source: 'auto', category: 'exchange' });
		const names = (extra: Partial<DirectoryData>) => buildAddressBook({
			labels: [label('cex:bitcoin:x'), label('cex:solana:x'), label('cex:avalanche_cchain:x'), label('cex:crypto_com:3')],
			quarantine: [],
			data: { ...EMPTY_DIRECTORY, known: true, accounts: ['manual', 'aave_polygon', 'aave_avalanche', 'kraken', 'binance', 'exodus'].map(account), ...extra },
		}).exchanges.map((g) => g.name).sort();
		expect(names({})).toEqual(['binance', 'cex:crypto_com:3', 'exodus', 'kraken']);
		// One with an address under it stays, whatever it is.
		expect(names({ matched: [[DEPOSIT, 'cex:manual:unassigned']], addresses: directory.addresses })).toContain('manual');
	});

	it('the Danger zone shows a look-alike in full, with the characters it copied marked and no copy button or name button', () => {
		const danger = part('ab-danger-title');
		expect(danger.replace(/<[^>]+>/g, '')).toContain(FAKE);
		expect(danger).toContain('Looks like Sam, but is a different address');
		// The network prefix and both ends match Sam's address; the middle doesn't.
		expect(danger).toContain('<b>a</b><b>a</b><b>a</b><b>a</b>7');
		expect(danger).toContain('In red: the characters that match Sam.');
		expect(danger).not.toMatch(/Copy|Add a name/);
		// The look-alike comes before a busier address the user quarantined.
		expect(danger.replace(/<[^>]+>/g, '').indexOf(FAKE)).toBeLessThan(danger.replace(/<[^>]+>/g, '').indexOf(addr('6')));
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
