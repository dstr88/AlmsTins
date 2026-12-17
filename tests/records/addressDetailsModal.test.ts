import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as copy from '../../src/i18n/components/addressLabels';

/**
 * The window of one address in the address book (src/components/dashboard/AddressDetailsModal.tsx),
 * what opens it, and the Transactions page link it uses.
 *
 *   - The copy is EN/ES/FR with the same keys and no em dash; the Verify texts never call an
 *     address safe or unsafe.
 *   - The modal is an accessible dialog (the shared <Modal> shell, named by its title, focus on
 *     Close) and renders user-typed text as React text only.
 *   - It calls /api/verify/lookup and /api/address-history and nothing else (changes go through the
 *     handlers it is given); the QR encodes the bare address and comes first, only for an address
 *     coins are meant for.
 *   - A card opens it from its name, its address and its QR button.
 *   - /dashboard/transactions honors ?wallet= only for one of the tenant's own wallets.
 *
 * React and Astro cannot run hermetically here, so this pins the source.
 */

const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const LANGS = ['en', 'es', 'fr'] as const;

const modal = read('src/components/dashboard/AddressDetailsModal.tsx');
const page = read('src/components/dashboard/AddressLabels.tsx');
const card = read('src/components/dashboard/addressBook/EntryCard.tsx');
const actions = read('src/components/dashboard/addressBook/EntryActions.tsx');
const transactions = read('src/pages/dashboard/transactions.astro');

/** Every string a locale's details copy can produce, functions called with sample values. */
function allText(d: copy.AddressDetailsLocale): string[] {
	return Object.values(d).flatMap((v) => {
		if (typeof v === 'string') return [v];
		const fn = v as (...args: unknown[]) => string;
		return [
			fn('Sample', '2026-01-02'),
			fn('Sample', null),
			fn(null),
			fn(1),
			fn(500),
		].filter((s): s is string => typeof s === 'string');
	});
}

describe('the copy', () => {
	it.each(LANGS)('%s: the same details keys as English', (lang) => {
		expect(Object.keys(copy[lang].details).sort()).toEqual(Object.keys(copy.en.details).sort());
	});

	it.each(LANGS)('%s: no em dash, nothing empty, never safe or unsafe', (lang) => {
		const text = allText(copy[lang].details);
		expect(text.length).toBeGreaterThan(Object.keys(copy.en.details).length);
		for (const s of text) {
			expect(s.trim()).not.toBe('');
			expect(s).not.toMatch(/—/);
		}
		const verify = [copy[lang].details.verifyIntro, copy[lang].details.verifyFailed].join(' ');
		expect(verify).not.toMatch(/\b(un)?safe\b|segur|sûr|danger|peligr|risk|riesgo|risque/i);
	});

	it.each(LANGS)('%s: the dates are interpolated, with and without a date', (lang) => {
		const d = copy[lang].details;
		expect(d.ownWallet(null)).not.toContain('null');
		expect(d.latest(500)).toContain('500');
	});
});

describe('the modal', () => {
	it('is an accessible dialog, through the shared <Modal> shell', () => {
		// Role, aria-modal, Escape, the focus trap, the scroll lock, focus back to the opener, the
		// bottom sheet and the backdrop click live in src/components/ui (tests/lib/dialog.test.ts).
		expect(modal).toMatch(/import \{ Modal \} from '@\/components\/ui\/Modal'/);
		expect(modal).toMatch(/<Modal onClose=\{onClose\} labelledBy=\{titleId\} initialFocus=\{closeRef\}>/);
		expect(modal).toMatch(/<h2 id=\{titleId\}/);
		expect(modal).toMatch(/<button ref=\{closeRef\} type="button" onClick=\{onClose\}/);
		expect(modal).not.toMatch(/role="dialog"|keydown|document\.body\.style/);
	});

	it('renders user text as React text only', () => {
		expect(modal).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
		expect(modal).toMatch(/\{entryName\(entry\)\}/);
		expect(actions).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
		expect(modal).toMatch(/\{label\.notes\}/);
		expect(modal).toMatch(/\{label\.phone_number\}/);
	});

	it('calls the Verify lookup and the history endpoint, and nothing else', () => {
		const calls = [...modal.matchAll(/fetch\(\s*`([^`]*)`/g)].map((m) => m[1]);
		expect(calls).toEqual([
			'/api/verify/lookup?address=${encodeURIComponent(address)}',
			'/api/address-history?address=${encodeURIComponent(address)}',
		]);
		expect(modal.match(/fetch\(/g)).toHaveLength(2);
		expect(modal).not.toMatch(/XMLHttpRequest|sendBeacon|method:\s*'(POST|PUT|PATCH|DELETE)'/);
	});

	it('shows Verify only for an on-chain address, and the QR code only for one coins are meant for', () => {
		expect(modal).toMatch(/const onchain = isOnchainAddress\(address\)/);
		expect(modal).toMatch(/\{onchain && <VerifySection /);
		// Never for an exchange's address, a contract, or anything in the Danger zone, which holds
		// what the user marked "Do not send" (a QR code is made to be paid).
		expect(modal).toMatch(/const PAYABLE = new Set<DirectoryEntry\['kind'\]>\(\['own', 'saved', 'unnamed'\]\)/);
		expect(modal).toMatch(/const qr = payable && onchain && network \? <QrSection /);
		// One of the user's own wallets: behind its security warnings (tests/walletRisks/copy.test.ts).
		expect(modal).toMatch(/\{qr && \(entry\.walletId \? <OwnWalletSend risk=\{risk\}>\{qr\}<\/OwnWalletSend> : qr\)\}/);
		expect(modal).toMatch(/\{!payable && <NoSendSection /);
		expect(modal).toMatch(/\{!payable && entry\.kind !== 'danger' && <CopyButton /);
		expect(modal).toMatch(/if \(!onchain\) return;/);
	});

	it('the QR code, the address and Copy come before everything else in the window', () => {
		const body = modal.slice(modal.indexOf('export function AddressDetailsModal'));
		const at = ['<QrSection', '<NoSendSection', '<EntryActions', 'title={t.secDetails}', '<VerifySection', '<HistorySection'].map((x) => body.indexOf(x));
		expect(at.every((n) => n > -1)).toBe(true);
		expect([...at].sort((x, y) => x - y)).toEqual(at);
	});

	it('a failed or refused lookup reads as "couldn\'t check", never as not claimed', () => {
		expect(modal).toMatch(/res\.ok \? readLookup\(/);
		expect(modal).toMatch(/: \(\{ kind: 'failed' \} as const\)/);
		expect(modal).toMatch(/if \(data\.ok !== true \|\| data\.unavailable\) return \{ kind: 'failed' \}/);
	});

	it('says, for Bitcoin, Litecoin, Solana and Sui, that only rows synced since the counterparty was kept show up', () => {
		expect(modal).toMatch(/if \(network !== 'btc' && network !== 'ltc' && network !== 'sol' && network !== 'sui'\) return null;/);
		expect(modal).toMatch(/\{\(network === 'btc' \|\| network === 'ltc'\) && <> \{t\.historyBtcFirst\}<\/>\}/);
		expect(modal.match(/<SyncedOnlyNote network=\{data\.network\} t=\{t\} \/>/g)).toHaveLength(2); // with rows, and when empty
		for (const lang of LANGS) {
			const d = copy[lang].details;
			expect(d.historySyncedOnly).toMatch(/Bitcoin, Litecoin, Solana .* Sui/);
			expect(d.historySyncedOnly).toMatch(/2026/);
			expect(d.historyBtcFirst).toMatch(/Bitcoin .* Litecoin/);
			// No chain is left whose history is not kept.
			expect(d).not.toHaveProperty('historyNotKept');
		}
	});

	it('renders every history reason', () => {
		for (const reason of ['too_many', 'not_onchain']) expect(modal).toContain(`reason === '${reason}'`);
		expect(modal).not.toContain('not_kept_yet');
		expect(modal).toMatch(/\/dashboard\/transactions\?wallet=\$\{encodeURIComponent\(data\.ownWallet\.id\)\}/);
		expect(modal).toMatch(/data\.truncated && /);
	});

	it('the QR code is the bare address, drawn in the browser, saved without the label', () => {
		expect(modal).toMatch(/from '@\/components\/ui\/QrImage'/);
		expect(modal).toMatch(/<QrImage\s[^>]*?text=\{address\}\s+size=\{240\}\s+margin=\{1\}/);
		expect(modal).toMatch(/filename: `almstins-address-\$\{network\}\.png`/);
		expect(modal).not.toMatch(/filename: `[^`]*label/);
	});

	it('an EVM address with no chain gets one link per EVM explorer', () => {
		expect(modal).toMatch(/network === 'evm' \? evmExplorerLinks\(address\)/);
		expect(modal).toMatch(/explorerAddressUrl\(chain, address\)/);
	});

	it('external links open without an opener', () => {
		const blanks = modal.match(/target="_blank"/g) ?? [];
		const safe = modal.match(/target="_blank" rel="noopener noreferrer"/g) ?? [];
		expect(blanks.length).toBeGreaterThan(0);
		expect(safe.length).toBe(blanks.length);
	});
});

describe('what opens the window', () => {
	it('the name, the address and the QR button of a card, each a button named for the entry', () => {
		expect(page).toMatch(/import \{ AddressDetailsModal \} from '\.\/AddressDetailsModal'/);
		expect(card.match(/onClick=\{\(\) => onOpen\(entry\)\}/g)).toHaveLength(3);
		expect(card).toMatch(/aria-label=\{t\.openEntry\(name\)\}/);
		expect(read('src/components/dashboard/addressBook/Pills.tsx')).toMatch(/aria-label=\{t\.showQr\(name\)\}/);
	});

	it('a link from another screen, from the part of the web address after the #', () => {
		expect(page).toMatch(/addressFromHash\(window\.location\.hash\)/);
		expect(page).toMatch(/addEventListener\('hashchange', follow\)/);
	});

	it('Remove is offered only for an entry the user saved or released, and for none of their tracked wallets', () => {
		expect(actions).toMatch(/const removable = label && \(label\.source === 'user' \|\| label\.source === SOURCE_RELEASED\)/);
		expect(actions).toMatch(/if \(entry\.quarantine\) return <a /);
	});
});

describe('the Transactions page', () => {
	it('preselects ?wallet= only when it is one of the tenant\'s wallets', () => {
		expect(transactions).toMatch(/const wallets = await getAllActiveWallets\(tenantId\)/);
		expect(transactions).toMatch(/Astro\.url\.searchParams\.get\('wallet'\)/);
		expect(transactions).toMatch(/wallets\.find\(\(w\) => String\(w\.id\) === requestedWalletId\)/);
		expect(transactions).toMatch(/const defaultWalletId = requestedWallet\?\.id \?\? wallets\[0\]\?\.id \?\? ''/);
	});
});
