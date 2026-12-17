import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { getAddressBookLink } from '../../src/i18n/components/addressBookLink';
import { addressBookHref, addressFromHash } from '../../src/lib/addressLabels/addressLink';

/** Part 3 of the address book: an address on another screen opens its entry in the book. */

const EVM = '0x794a61358D6845594F94dc1DB02A252b5b4814aD';
const BTC = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
let Address: typeof import('../../src/components/ui/Address').Address;
let AddressBookLink: typeof import('../../src/components/ui/AddressBookLink').AddressBookLink;
beforeAll(async () => {
	(globalThis as { React?: unknown }).React = React;
	Address = (await import('../../src/components/ui/Address')).Address;
	AddressBookLink = (await import('../../src/components/ui/AddressBookLink')).AddressBookLink;
});
const src = (p: string) => readFileSync(path.resolve(__dirname, '../..', p), 'utf8');

describe('the link', () => {
	it('goes to the entry, after the # so no server log ever holds the address', () => {
		for (const address of [EVM, BTC]) {
			const href = addressBookHref(address)!;
			expect(href).toBe(`/dashboard/wallets#address=${address}`);
			expect(addressFromHash(new URL(href, 'https://x.test').hash)).toBe(address);
			expect(new URL(href, 'https://x.test').search).toBe('');
		}
	});

	it('is not made for something that is not an on-chain address', () => {
		for (const value of ['cex:coinbase:abc123', 'custom_1', 'hello', '', null, undefined, '"><script>', 'javascript:alert(1)']) expect(addressBookHref(value)).toBeNull();
	});

	it('wraps a name, and leaves an exchange account id as plain text', () => {
		const link = (address: string | null) => renderToStaticMarkup(React.createElement(AddressBookLink, { address, lang: 'en', children: 'Aave pool' }));
		expect(link(EVM)).toContain(`href="/dashboard/wallets#address=${EVM}"`);
		expect(link(EVM)).toContain('aria-label="Aave pool, open in your Address Book"');
		expect(link('cex:coinbase:abc123')).toBe('Aave pool');
		expect(link(null)).toBe('Aave pool');
	});

	it('<Address book> opens the book, with the explorer on an arrow beside it and the copy button kept', () => {
		const html = renderToStaticMarkup(React.createElement(Address, { value: EVM, chain: 'ethereum', book: true, lang: 'en' }));
		expect(html).toContain(`href="/dashboard/wallets#address=${EVM}"`);
		expect(html).toContain(`href="https://etherscan.io/address/${EVM.toLowerCase()}"`);
		expect(html).toContain('on the block explorer"');
		expect(html).toContain('aria-label="Copy address');
	});

	it('says it in every language and calls no address safe', () => {
		const said = (['en', 'es', 'fr'] as const).map((l) => { const t = getAddressBookLink(l); return [t.open, t.openAddress('0x1'), t.explorer('0x1')].join(' '); });
		expect(new Set(said).size).toBe(3);
		for (const text of said) {
			expect(text).toContain('Address Book');
			expect(text).not.toMatch(/\b(safe|secure|segur[oa]s?|sûre?s?)\b/i);
		}
	});
});

describe('the screens', () => {
	it('the Transactions page links both sides without putting an address in HTML', () => {
		const page = src('src/pages/dashboard/transactions.astro');
		expect(page).toContain('linkToBook(cells[2], tx.from_address || tx.from);');
		expect(page).toContain('linkToBook(cells[3], tx.to_address || tx.to);');
		expect(page).toContain('link.textContent = code.textContent;');
	});
	it('Bookkeeping, the wallet cards, the Vault, Net Worth and Research link too', () => {
		const drawer = src('src/components/bookkeeping/TransactionDrawer.tsx');
		expect(drawer.match(/<AddressBookLink address=/g)).toHaveLength(3);
		expect(drawer.match(/<Address\b[^>]*\bbook\b/g)).toHaveLength(3);
		expect(src('src/components/dashboard/WalletOverview.tsx')).toContain('<AddressBookLink address={wallet.address}>');
		expect(src('src/components/dashboard/NetWorthWalletCard.tsx')).toContain('<AddressBookLink address={walletAddress}>');
		expect(src('src/components/dashboard/CustomWalletCard.astro')).toMatch(/<AddressText [^>]*\bbook\b/);
		expect(src('src/pages/dashboard/research.astro')).toContain('addressBookHref(data.address)');
	});
});
