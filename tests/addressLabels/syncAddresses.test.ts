import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getSyncAddresses, type SyncAddressesLocale } from '../../src/i18n/components/syncAddresses';
import {
	carrySync, nothingReadMessage, readSyncAnswer, syncMessage, takeSync, SYNC_RESULT_KEY,
	type LookalikeView, type SyncedWallet, type SyncOutcome,
} from '../../src/lib/addressLabels/syncResult';
import { SYNC_ALL_CHAINS } from '../../src/lib/chains';
import { walletSyncKind } from '../../src/lib/sync/syncWalletByChain';
import { EMPTY_DIRECTORY } from '../../src/lib/addressLabels/directory';

/**
 * "Sync addresses now" on the Addresses page (plan approved by Donnie, Dec 31, 2026). The promise
 * under test: it says "Up to date" only when every wallet was read and look-alikes were checked.
 */

vi.stubGlobal('React', React);
vi.mock('../../src/lib/db', () => ({ db: { execute: async () => ({ rows: [] }), batch: async () => [] } }));

const read = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');
const t = getSyncAddresses('en');
const LANGS = ['en', 'es', 'fr'] as const;

const EVM = `0x${'1'.repeat(40)}`;
const wallet = (id: string, chains: string[] = ['ethereum'], address = EVM): SyncedWallet => ({ id, address, chains });
const ok = (chain: string, extra = {}) => ({ chain, ok: true, inserted: 1, ...extra });
const row = (walletId: string, chains: unknown[], extra = {}) => ({ walletId, chains, ...extra });
const answer = (...perWallet: unknown[]) => ({ perWallet });
const outcome = (o: Partial<SyncOutcome> = {}): SyncOutcome =>
	({ anySynced: true, failed: 0, failedChains: [], unfinished: 0, uncovered: 0, uncoveredChains: [], rebuilt: true, ...o });
const view = (v: Partial<LookalikeView> = {}): LookalikeView => ({ checked: true, tooLarge: false, codes: [], ...v });
const say = (o: Partial<SyncOutcome>, seen: string[] | null, v: Partial<LookalikeView>) => syncMessage(outcome(o), seen, view(v), t, 'en');

describe('reading the sync answer', () => {
	it('is complete when every wallet was read on every network it has', () => {
		const got = readSyncAnswer(answer(row('a', [ok('ethereum'), ok('polygon')]), row('b', [ok('bitcoin')])), [wallet('a'), wallet('b', ['bitcoin'], 'bc1qxyz')]);
		expect(got).toEqual({ ...outcome(), rebuilt: false });
	});
	it('counts a wallet that failed on one network, and names the network', () => {
		const got = readSyncAnswer(answer(row('a', [ok('polygon'), { chain: 'ethereum', ok: false, error: 'x' }])), [wallet('a')]);
		expect(got).toMatchObject({ anySynced: true, failed: 1, failedChains: ['ethereum'], unfinished: 0 });
	});
	it('counts a wallet not reached, and one read part of the way, as unfinished', () => {
		const got = readSyncAnswer(answer(row('a', [ok('tron', { complete: false })]), row('b', [], { skippedReason: 'time_budget' })), [wallet('a', ['tron'], 'Tabc'), wallet('b')]);
		expect(got).toMatchObject({ anySynced: true, failed: 0, unfinished: 2 });
	});
	it('counts a wallet on a network the sync does not read, also a 0x one it read elsewhere', () => {
		const got = readSyncAnswer(
			answer(row('s', [], { skippedReason: 'not_evm_address' }), row('r', [ok('polygon')]), row('z', [ok('ethereum')])),
			[wallet('s', ['sui'], `0x${'2'.repeat(64)}`), wallet('r', ['rootstock']), wallet('z', ['ethereum', 'arbitrum'])],
		);
		expect(got).toMatchObject({ uncovered: 3, uncoveredChains: ['sui', 'rootstock', 'arbitrum'] });
	});
	it('leaves out a wallet that only holds entries added by hand', () => {
		expect(readSyncAnswer(answer(row('c', [], { skippedReason: 'not_evm_address' })), [wallet('c', ['sui'], 'custom_1')])).toMatchObject({ uncovered: 0, anySynced: false });
	});
	it('is null for an answer that says nothing about wallets', () => {
		for (const bad of [null, 'x', [], {}, { error: 'Sync failed.' }]) expect(readSyncAnswer(bad, [wallet('a')])).toBeNull();
	});
	it('SYNC_ALL_CHAINS names every network with a sync of its own', () => {
		for (const [chain, address] of [['bitcoin', 'bc1q'], ['litecoin', 'ltc1q'], ['solana', 'So1'], ['tron', 'T1'], ['xpr', 'name']]) {
			expect(walletSyncKind({ chains: [chain], address } as never), chain).toBe(chain);
			expect(SYNC_ALL_CHAINS).toContain(chain);
		}
	});
});

describe('what it says', () => {
	it('is up to date only when nothing is missing and nothing is new', () => {
		expect(say({}, ['x'], { codes: ['x'] })).toEqual({ tone: 'good', lines: [t.clean], link: null });
		expect(say({}, null, {})).toEqual({ tone: 'good', lines: [t.clean], link: null });
	});
	it.each([
		['a wallet failed', { failed: 1, failedChains: ['ethereum'] }, {}],
		['a wallet is not finished', { unfinished: 1 }, {}],
		['a wallet is on another network', { uncovered: 1, uncoveredChains: ['sui'] }, {}],
		['the cost basis is not updated', { rebuilt: false }, {}],
		['the history or the quarantine could not be read', {}, { checked: false }],
		['the history is too long', {}, { checked: false, tooLarge: true }],
	] as const)('never says up to date when %s', (_why, o, v) => {
		const m = say(o as Partial<SyncOutcome>, [], v);
		expect(m.tone).toBe('warn');
		expect(m.lines.join(' ')).not.toMatch(/up to date/i);
	});
	it('never says there is no new look-alike when they could not be checked', () => {
		expect(say({}, [], { checked: false }).lines).toEqual([t.notChecked]);
		expect(say({}, [], { checked: false, tooLarge: true }).lines).toEqual([t.tooLarge]);
	});
	it('counts only the look-alikes that were not on the page before, and links to them', () => {
		expect(say({}, ['x'], { codes: ['x', 'y'] })).toEqual({ tone: 'danger', lines: ['1 new look-alike found.'], link: 'See it in the Danger zone' });
		expect(say({}, [], { codes: ['x', 'y'] }).lines).toEqual(['2 new look-alikes found.']);
	});
	it('does not call them new when the page before it could not check', () => {
		expect(say({}, null, { codes: ['x'] }).lines).toEqual(['1 look-alike is in the Danger zone.']);
	});
	it('says what is missing beside a new look-alike too', () => {
		const m = say({ failed: 1, failedChains: ['ethereum'], unfinished: 2, uncovered: 1, uncoveredChains: ['sui'], rebuilt: false }, [], { codes: ['y'] });
		expect(m.lines).toEqual(['1 new look-alike found.', t.failed(1, 'Ethereum'), t.unfinished(2), t.uncovered(1, 'Sui'), t.notRebuilt]);
	});
	it('says so when nothing could be read', () => {
		expect(nothingReadMessage(outcome({ anySynced: false, failed: 2, failedChains: ['ethereum'] }), t, 'en').lines).toEqual([t.nothingRead, t.failed(2, 'Ethereum')]);
		expect(nothingReadMessage(outcome({ anySynced: false, uncovered: 1, uncoveredChains: ['sui'] }), t, 'en').lines).toEqual([t.nothingToRead, t.uncovered(1, 'Sui')]);
	});
});

describe('across the reload', () => {
	const store = () => {
		const kept = new Map<string, string>();
		return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
	};
	it('comes back once', () => {
		const s = store();
		const sync = { outcome: outcome({ failed: 1, failedChains: ['tron'] }), seen: ['x'] };
		expect(carrySync(s, sync, 1000)).toBe(true);
		expect(takeSync(s, 2000)).toEqual(sync);
		expect(takeSync(s, 2000)).toBeNull();
	});
	it('is dropped when it is old, broken, or names an unknown network', () => {
		const s = store();
		carrySync(s, { outcome: outcome(), seen: [] }, 0);
		expect(takeSync(s, 6 * 60_000)).toBeNull();
		s.setItem(SYNC_RESULT_KEY, '{oops');
		expect(takeSync(s, 0)).toBeNull();
		carrySync(s, { outcome: outcome({ failedChains: ['<b>', 'tron'] }), seen: null }, 0);
		expect(takeSync(s, 1)).toMatchObject({ outcome: { failedChains: ['tron'] }, seen: null });
	});
	it('says when the browser keeps nothing', () => {
		expect(carrySync({ setItem: () => { throw new Error('off'); } }, { outcome: outcome(), seen: [] }, 0)).toBe(false);
	});
	it('keeps codes of addresses, never an address', () => {
		expect(read('src/components/dashboard/AddressLabels.tsx')).toContain('codes: book.quarantine.filter(countsOnButton).map((e) => codeOf(e.address))');
	});
});

describe('the page', () => {
	const page = async (props: object) => {
		const { AddressLabels } = await import('../../src/components/dashboard/AddressLabels');
		return renderToStaticMarkup(React.createElement(AddressLabels, { labels: [], directory: { ...EMPTY_DIRECTORY, known: true }, ...props }));
	};
	it('has the button at the top, before the wallets, and none when there is no wallet', async () => {
		const html = await page({ wallets: [{ id: 'w', address: EVM, label: 'Main' }] });
		expect(html).toContain('Sync addresses now');
		expect(html.indexOf('Sync addresses now')).toBeLessThan(html.indexOf('id="ab-yours"'));
		expect(await page({ wallets: [] })).not.toContain('Sync addresses now');
	});
	it('tells a quarantine that failed from an empty one', () => {
		const src = read('src/pages/dashboard/wallets.astro');
		expect(src).toContain('quarantineKnown={quarantineRead !== null}');
	});
	it('a demo visitor may send both requests', async () => {
		const { isDemoMutationAllowed } = await import('../../src/middleware/demoMutations');
		const button = read('src/components/dashboard/addressBook/SyncAddresses.tsx');
		for (const url of ['/api/wallets/sync-all', '/api/lifecycle/rebuild']) {
			expect(button).toContain(`fetch('${url}', { method: 'POST' })`);
			expect(isDemoMutationAllowed('POST', url)).toBe(true);
		}
	});
});

describe('the words', () => {
	const samples = (l: SyncAddressesLocale) =>
		Object.values(l).flatMap((v) => (typeof v === 'string' ? [v] : [1, 5].flatMap((n) => [(v as (n: number, s: string | null) => string)(n, 'Sui'), (v as (n: number, s: string | null) => string)(n, null)])));

	it.each(LANGS)('%s: the same keys, nothing empty, no em dash, never calls anything safe', (lang) => {
		expect(Object.keys(getSyncAddresses(lang))).toEqual(Object.keys(t));
		for (const s of samples(getSyncAddresses(lang))) {
			expect(s.trim()).not.toBe('');
			expect(s).not.toMatch(/—|undefined|null/);
			expect(s).not.toMatch(/\bsafe|\bsecure|protect|verified|\bsegur[oa]s?\b|protegid|verificad|\bsûre?s?\b|sécuris|protég/i);
		}
	});
	it('the button is called what Donnie named it', () => {
		expect(LANGS.map((l) => getSyncAddresses(l).button)).toEqual(['Sync addresses now', 'Sincronizar direcciones ahora', 'Synchroniser les adresses maintenant']);
	});
});

describe('the documents', () => {
	it.each(LANGS)('%s: the FAQ and the Learn page use the button and the messages word for word', async (lang) => {
		const l = getSyncAddresses(lang);
		const faq = read(`src/i18n/faq/${lang}.ts`);
		expect(faq).toContain(`<h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">${l.button}</h2>`);
		expect(faq).toContain(l.clean.replace(/\.$/, ''));
		expect(faq).toContain(l.found(1).replace(/\.$/, ''));
		const learn = await import('../../src/i18n/learn');
		expect(JSON.stringify(learn[lang])).toContain(l.button);
	});
	it('the changelog says what it does not do', () => {
		const page = read('src/pages/changelog.astro');
		const at = page.indexOf('Sync addresses now');
		const entry = page.slice(at, page.indexOf('</article>', at));
		expect(entry).toContain("It doesn't read Sui or Rootstock wallets, or transactions on Arbitrum");
		expect(entry).not.toContain('—');
	});
});
