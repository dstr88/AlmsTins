import { describe, it, expect } from 'vitest';
import { allEntries, buildAddressBook, entryFor, searchSections, EMPTY_DIRECTORY, type AddressLabel, type DirectoryData } from '../../src/lib/addressLabels/directory';
import type { QuarantineEntry } from '../../src/lib/quarantineEntry';

/** Which section of the address book an address lands in, and in what order (directory.ts). */

const addr = (c: string) => `0x${c.repeat(40)}`;
const MAIN = addr('1');
const COLD = addr('2');
const FRIEND = addr('a');
const STRANGER = addr('b');
const DEPOSIT = addr('d');
const ROUTER = addr('c');
const NULL = addr('0');
const COINBASE = 'cex:coinbase:acc1';

const act = (address: string, sent: number, received: number, walletId = 'w1', calls = 0, lastAt = '2026-12-01T00:00:00.000Z') =>
	({ address, sent, received, calls, lastAt, links: sent + received ? [{ walletId, sent, received }] : [] });
const label = (over: Partial<AddressLabel>): AddressLabel => ({ id: `l-${over.address}`, address: FRIEND, label: 'Sam', source: 'user', category: 'counterparty', ...over });
const quarantined = (over: Partial<QuarantineEntry>): QuarantineEntry =>
	({ address: STRANGER, signal: 'lookalike', imitates: { address: FRIEND, label: 'Sam' }, byUser: false, firstAt: null, transfers: 1, usdIn: 0, wallets: [], ...over });
const data = (over: Partial<DirectoryData> = {}): DirectoryData => ({
	...EMPTY_DIRECTORY, known: true,
	wallets: [{ id: 'w1', address: MAIN, label: 'Main wallet', count: 5, lastAt: '2026-12-02T00:00:00.000Z' }, { id: 'w2', address: COLD, label: 'Cold storage', count: 1, lastAt: '' }],
	accounts: [{ key: COINBASE, source: 'coinbase', exchange: 'Coinbase', name: 'Coinbase', count: 12, lastAt: '2026-12-03T00:00:00.000Z' }],
	...over,
});
const build = (labels: AddressLabel[], d: DirectoryData, q: QuarantineEntry[] = []) => buildAddressBook({ labels, quarantine: q, data: d });

describe('wallets', () => {
	it('lists the user\'s own and the named ones, most used first, with connections in the user\'s names', () => {
		const s = build([label({})], data({ addresses: [act(FRIEND, 8, 1), act(COLD, 2, 0)] }));
		expect(s.wallets.map((e) => [e.name, e.kind, e.count])).toEqual([['Sam', 'saved', 9], ['Main wallet', 'own', 5], ['Cold storage', 'own', 1]]);
		const main = s.wallets.find((e) => e.walletId === 'w1')!;
		expect(main.out).toEqual(['Sam', 'Cold storage']);
		expect(main.in).toEqual(['Sam']);
		expect(s.wallets[0].out).toEqual(['Main wallet']);
	});

	it('an address with no name is under "Not named yet" until it is saved', () => {
		const d = data({ addresses: [act(STRANGER, 1, 0)] });
		expect(build([], d).unnamed.map((e) => e.address)).toEqual([STRANGER]);
		const named = build([label({ address: STRANGER, label: 'Landlord' })], d);
		expect(named.unnamed).toEqual([]);
		expect(named.wallets.some((e) => e.name === 'Landlord')).toBe(true);
	});

	it('without the history there are no counts, and the saved addresses are still listed', () => {
		const s = build([label({})], data({ known: false }));
		expect(s.wallets.every((e) => e.count === null)).toBe(true);
		expect(s.wallets.some((e) => e.name === 'Sam')).toBe(true);
	});
});

describe('exchanges', () => {
	it('an address in the same transaction as the exchange\'s file is the exchange\'s, whatever it was saved as', () => {
		const d = data({ addresses: [act(DEPOSIT, 3, 0)], matched: [[DEPOSIT, COINBASE]] });
		for (const labels of [[], [label({ address: DEPOSIT, label: 'My deposit', category: 'counterparty' })]]) {
			const s = build(labels, d);
			expect(s.exchanges[0].addresses.map((e) => [e.address, e.kind, e.exchange])).toEqual([[DEPOSIT, 'exchange', 'Coinbase']]);
			expect(s.exchanges[0].out).toEqual(['Main wallet']);
			expect(s.wallets.some((e) => e.address === DEPOSIT)).toBe(false);
		}
	});

	it('an address saved as an exchange joins the account it names, or gets a row of its own', () => {
		const s = build([label({ address: DEPOSIT, label: 'coinbase deposit', category: 'exchange' }), label({ address: STRANGER, label: 'Bitstamp', category: 'exchange' })], data());
		expect(s.exchanges.find((g) => g.account)!.addresses).toHaveLength(1);
		const own = s.exchanges.find((g) => g.name === 'Bitstamp')!;
		expect(own.account).toBeNull();
		expect(own.exchange).toBeNull();
	});

	it('a guess waits for an answer, and is not listed as anything else meanwhile', () => {
		const guess = { address: DEPOSIT, accountKey: COINBASE, direction: 'out' as const, asset: 'ETH', amount: 1, at: '' };
		const s = build([], data({ addresses: [act(DEPOSIT, 1, 0)], guesses: [guess] }));
		expect(s.exchanges[0].guesses).toEqual([guess]);
		expect(s.exchanges[0].addresses).toEqual([]);
		expect(s.unnamed).toEqual([]);
	});

	it('an account with no address is still listed, and Exodus is the user\'s own coins', () => {
		const exodus = { key: 'cex:exodus:e1', source: 'exodus', exchange: 'Exodus', name: 'Exodus', count: 1, lastAt: '' };
		const s = build([], data({ accounts: [...data().accounts, exodus] }));
		expect(s.exchanges.map((g) => [g.name, g.selfCustody, g.addresses.length])).toEqual([['Coinbase', false, 0], ['Exodus', true, 0]]);
	});
});

describe('apps and contracts', () => {
	it('holds saved DeFi and bridge addresses, the null address, and anything only ever called', () => {
		const s = build([label({ address: ROUTER, label: 'Swap app', category: 'defi' })], data({ addresses: [act(NULL, 0, 2), act(STRANGER, 0, 0, 'w1', 4)] }));
		expect(s.apps.map((e) => e.address).sort()).toEqual([NULL, STRANGER, ROUTER].sort());
		expect(s.unnamed).toEqual([]);
	});
});

describe('danger zone', () => {
	it('holds look-alikes, what the user quarantined, and what they marked Do not send', () => {
		const s = build(
			[label({}), label({ address: DEPOSIT, label: 'Old', category: 'exchange', do_not_send: true })],
			data({ addresses: [act(STRANGER, 0, 1)] }),
			[quarantined({}), quarantined({ address: ROUTER, signal: null, imitates: null, byUser: true })],
		);
		expect(s.danger.map((e) => e.address).sort()).toEqual([STRANGER, DEPOSIT, ROUTER].sort());
		expect(s.unnamed).toEqual([]);
		expect(s.danger.every((e) => e.kind === 'danger')).toBe(true);
	});

	it('an address that only sent dust stays on the Quarantine page, and a link to it still opens as danger', () => {
		const s = build([], data({ addresses: [act(STRANGER, 0, 1)] }), [quarantined({ signal: 'dust-only', imitates: null })]);
		expect(s.danger).toEqual([]);
		expect(s.dust).toHaveLength(1);
		expect(entryFor(s, STRANGER)?.kind).toBe('danger');
	});

	it('a name the user never confirmed does not take an address out of quarantine', () => {
		const s = build([label({ address: STRANGER, label: 'auto', source: 'auto' })], data(), [quarantined({})]);
		expect(s.wallets.some((e) => e.address === STRANGER)).toBe(false);
		expect(entryFor(s, STRANGER)?.kind).toBe('danger');
	});

	it('never takes one of the user\'s own wallets', () => {
		const s = build([], data(), [quarantined({ address: MAIN })]);
		expect(s.danger).toEqual([]);
		expect(entryFor(s, MAIN)?.kind).toBe('own');
	});
});

describe('finding an entry', () => {
	it('every address is in exactly one place', () => {
		const s = build([label({}), label({ address: DEPOSIT, label: 'Coinbase', category: 'exchange' })], data({ addresses: [act(FRIEND, 1, 0), act(DEPOSIT, 1, 0), act(STRANGER, 1, 0), act(ROUTER, 0, 0, 'w1', 1)] }));
		const all = allEntries(s).map((e) => e.address);
		expect(new Set(all).size).toBe(all.length);
	});

	it('a link to an address the page was not sent still opens, without counts; a contract stays a contract', () => {
		const s = build([], data());
		expect(entryFor(s, STRANGER)).toMatchObject({ kind: 'unnamed', count: null });
		expect(entryFor(s, NULL)?.kind).toBe('app');
		expect(entryFor(s, 'hello')).toBeNull();
	});

	it('searches names, addresses and notes', () => {
		const s = build([label({ notes: 'rent money' })], data());
		expect(searchSections(s, 'RENT').wallets.map((e) => e.name)).toEqual(['Sam']);
		expect(searchSections(s, MAIN.slice(0, 10)).wallets.map((e) => e.name)).toEqual(['Main wallet']);
		expect(searchSections(s, 'coinb').exchanges).toHaveLength(1);
		expect(searchSections(s, 'zzz').wallets).toEqual([]);
	});
});
