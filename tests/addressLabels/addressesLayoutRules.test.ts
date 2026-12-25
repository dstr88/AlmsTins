import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { walletFromHash } from '../../src/lib/addressLabels/addressLink';
import { copiedPositions } from '../../src/lib/addressPoisoning';
import { buildAddressBook, EMPTY_DIRECTORY } from '../../src/lib/addressLabels/directory';
import { mostDangerousFirst, type QuarantineEntry } from '../../src/lib/quarantineEntry';
import { chainsForNewWallet, walletNetwork } from '../../src/lib/walletNetwork';
import { getQuarantine } from '../../src/i18n/components/quarantine';

/** The rules behind the Addresses page and the Quarantine window (rebuilt Dec 17, 2026). */

const read = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');
const REAL = `0xABCD${'1'.repeat(32)}9876`;
const COPY = `0xabcd${'7'.repeat(32)}9876`;

describe('the characters a look-alike copied', () => {
	it('are the matching run at each end, without the 0x every address has', () => {
		expect([...copiedPositions(COPY, REAL)].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 38, 39, 40, 41]);
	});
	it('are every character after the prefix for the same address, each counted once', () => {
		expect(copiedPositions(REAL, REAL).size).toBe(40);
	});
	it('are none when neither end matches', () => {
		expect(copiedPositions(`0x${'5'.repeat(40)}`, REAL).size).toBe(0);
	});
});

describe('the quarantine list', () => {
	const entry = (address: string, signal: QuarantineEntry['signal'], byUser = false): QuarantineEntry =>
		({ address, signal, imitates: signal === 'lookalike' ? { address: REAL, label: 'Sam' } : null, byUser, firstAt: null, transfers: 1, usdIn: 0, wallets: [] });

	it('has look-alikes first, then what the user moved there, then tiny amounts, each in the order it came', () => {
		const list = [entry('d1', 'dust-only'), entry('u1', 'dust-only', true), entry('l1', 'lookalike'), entry('d2', 'dust-only'), entry('l2', 'lookalike')];
		expect(mostDangerousFirst(list).map((e) => e.address)).toEqual(['l1', 'l2', 'u1', 'd1', 'd2']);
		expect(list[0].address).toBe('d1');
	});

	it('and the Danger zone put a look-alike first, also one that sent tiny amounts too', () => {
		const mine = { ...entry(`0x${'6'.repeat(40)}`, 'dust-only', true), transfers: 99 };
		const { danger } = buildAddressBook({ labels: [], quarantine: [mine, { ...entry(COPY, 'lookalike'), signal: 'both' }], data: EMPTY_DIRECTORY });
		expect(danger.map((e) => e.address)).toEqual([COPY, mine.address]);
	});

	it('opens in a wide window with focus on Close, never on a button that releases an address', () => {
		const button = read('src/components/poisoning/QuarantineButton.tsx');
		expect(button).toMatch(/initialFocus=\{closeRef\} maxWidth="1150px"/);
		expect(button).toMatch(/<button ref=\{closeRef\}[^>]*className="q-modal__close"/);
		for (const lang of ['en', 'es', 'fr'] as const) {
			expect(getQuarantine(lang).close).toBeTruthy();
			expect(getQuarantine(lang).copiedFrom('Sam')).toContain('Sam');
		}
	});

	it('marks what a look-alike copied, and still shows the differences before a release', () => {
		const list = read('src/components/poisoning/QuarantineList.tsx');
		expect(list).toContain('mostDangerousFirst(entries)');
		expect(list).toContain('<CopiedLine ');
		expect(list).toContain('<DiffLine ');
	});
});

describe('a link to a wallet', () => {
	it('names the wallet whose Details open', () => {
		expect(walletFromHash('#wallet-abc-123')).toBe('abc-123');
		for (const other of ['', '#address=0x1', '#wallet-', '#address-book']) expect(walletFromHash(other), other).toBeNull();
	});
	it('is followed by the page', () => {
		const page = read('src/components/dashboard/AddressLabels.tsx');
		expect(page).toContain('walletFromHash(window.location.hash)');
	});
});

describe('a wallet\'s network', () => {
	it('comes from the address, except an XPR Network account, which is a plain name', () => {
		expect(walletNetwork(REAL)).toBe('evm');
		expect(walletNetwork('1abc', ['xpr'])).toBe('xpr');
		expect(walletNetwork('custom_x')).toBeNull();
	});
	it('decides the chains saved with a new wallet when no symbol is typed', () => {
		expect(chainsForNewWallet('', 'ltc1qxyz')).toEqual(['litecoin']);
		expect(chainsForNewWallet('', 'bc1qxyz')).toEqual(['bitcoin']);
		expect(chainsForNewWallet('btc', 'anything')).toEqual(['bitcoin']);
		expect(chainsForNewWallet('', `1${'ex4mp'.repeat(6)}abc`)).toEqual(['bitcoin']);
		expect(chainsForNewWallet('', `0x${'c3'.repeat(32)}`)).toEqual(['sui']);
		expect(chainsForNewWallet('', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')).toEqual(['tron']);
		expect(chainsForNewWallet('', REAL).length).toBeGreaterThan(1);
	});
	it('does not save a Solana or an older Litecoin address as an Ethereum one (Dec 25, 2026)', () => {
		expect(chainsForNewWallet('', '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin')).toEqual(['solana']);
		expect(chainsForNewWallet('', `L${'Ex4mp'.repeat(6)}abc`)).toEqual(['litecoin']);
		expect(chainsForNewWallet('', `M${'Ex4mp'.repeat(6)}abc`)).toEqual(['litecoin']);
		// Starts like an older Bitcoin address, but is too long to be one.
		expect(chainsForNewWallet('', `3${'xQeWvG816b'.repeat(4)}xyz`)).toEqual(['solana']);
		expect(chainsForNewWallet('', `bc1q${'w7'.repeat(19)}`)).toEqual(['bitcoin']);
		expect(chainsForNewWallet('sol', REAL)).toEqual(['solana']);
	});
});

describe('the Details window', () => {
	const details = read('src/components/dashboard/addressBook/WalletDetails.tsx');
	it('shows the security warning above the address', () => {
		expect(details.indexOf('<WalletRiskNotice ')).toBeGreaterThan(-1);
		expect(details.indexOf('<WalletRiskNotice ')).toBeLessThan(details.indexOf('ab-window__address-row'));
	});
	it('with a red warning shows only the short address and no Copy', () => {
		expect(details).toContain('{red ? address : wallet.address}');
		expect(details).toContain('{!red && <CopyPill ');
	});
});

describe('an open window', () => {
	it('hides the floating Messages and Help buttons, which covered its own buttons on a phone', () => {
		expect(read('src/components/ui/Modal.tsx')).toContain('data-modal=""');
		expect(read('src/layouts/Layout.css')).toMatch(/body:has\(\[data-modal\]\) \.chrome-pills \{ visibility: hidden; \}/);
	});
});

describe('an exchange row that says nothing', () => {
	it('is left out for a plain "wallet" source with no wallet attached, as for a network or manual entries', () => {
		const account = (source: string) => ({ key: `cex:${source}:unassigned`, source, accountId: null, name: `${source} (unassigned)`, exchange: source, count: 2, lastAt: '2024-08-01' });
		const data = { ...EMPTY_DIRECTORY, accounts: [account('wallet'), account('manual'), account('coinbase')] } as never;
		const { exchanges } = buildAddressBook({ labels: [], quarantine: [], data });
		expect(exchanges.map((g) => g.account?.source)).toEqual(['coinbase']);
	});
});
