import { describe, expect, it } from 'vitest';
import type { PoisonTransfer } from '../../src/lib/addressPoisoning';
import { agentNews, bookNews, NEWS_MAX_AGE_MS, type Place } from '../../src/lib/lookalikeAlerts/rules';

/** Which look-alikes are worth an email. Every address is made up. */

const LANDLORD = `0xabcd${'1'.repeat(32)}9f3e`;
const COPY = `0xabcd${'7'.repeat(32)}9f3e`;
const COPY2 = `0xabcd${'8'.repeat(32)}9f3e`;
const FRIEND = `0x${'6'.repeat(40)}`;
const DAY = 24 * 60 * 60_000;
const NOW = Date.parse('2026-12-20T12:00:00Z');
const SINCE = NOW - 5 * DAY;
const at = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

const inn = (from: string, daysAgo: number, o: Partial<PoisonTransfer> = {}): PoisonTransfer => ({ counterparty: from, direction: 'in', amount: 0, usd: 0, at: at(daysAgo), wallet: 'w1', ...o });
const out = (to: string, daysAgo: number, o: Partial<PoisonTransfer> = {}): PoisonTransfer => ({ counterparty: to, direction: 'out', amount: 100, usd: 100, at: at(daysAgo), wallet: 'w1', ...o });
const MAIN: Place = { key: 'w1', id: 'w1', name: 'Main wallet', addedAtMs: NOW - 400 * DAY };
const saved = { address: LANDLORD, label: 'Landlord', source: 'user' };

const book = (transfers: PoisonTransfer[], o: Partial<Parameters<typeof bookNews>[0]> = {}) =>
	bookNews({ transfers, book: [saved], handled: [], wallets: [MAIN], sinceMs: SINCE, nowMs: NOW, ...o });

describe('the address book', () => {
	it('a look-alike of a saved contact that just arrived is news, with who it imitates and where', () => {
		expect(book([inn(COPY, 1)])).toEqual([{ address: COPY, about: { contact: 'Landlord', placeId: 'w1', place: 'Main wallet', arrivedAt: at(1), moneySent: false } }]);
	});

	it('so is one of an address that was really paid and never named', () => {
		expect(book([out(LANDLORD, 30), inn(COPY, 1)], { book: [] })).toMatchObject([{ address: COPY, about: { contact: null } }]);
	});

	it('what was there before the watching began is old, also when it comes again', () => {
		expect(book([inn(COPY, 6)])).toEqual([]);
		expect(book([inn(COPY, 6), inn(COPY, 1)])).toEqual([]);
		expect(book([inn(COPY, 300), inn(COPY, 1)])).toEqual([]);
	});

	it('a wallet just added brings its whole history, and none of it is news; what comes after is', () => {
		const wallets = [{ ...MAIN, addedAtMs: NOW - 2 * DAY }];
		expect(book([inn(COPY, 3)], { wallets })).toEqual([]);
		expect(book([inn(COPY, 1)], { wallets })).toHaveLength(1);
	});

	it('found weeks late, or with no date, or outside any wallet, it isn’t news', () => {
		expect(book([inn(COPY, 10)], { sinceMs: NOW - 30 * DAY })).toHaveLength(1);
		expect(book([inn(COPY, NEWS_MAX_AGE_MS / DAY + 1)], { sinceMs: NOW - 30 * DAY })).toEqual([]);
		expect(book([inn(COPY, 1, { at: null })])).toEqual([]);
		expect(book([inn(COPY, 1, { wallet: null })])).toEqual([]);
		expect(book([inn(COPY, -1)])).toEqual([]);
	});

	it('dust that looks like nothing, a saved address, an own wallet and a quarantined one get no email', () => {
		expect(book([inn(FRIEND, 1)])).toEqual([]);
		expect(book([inn(COPY, 1)], { book: [saved, { address: COPY, label: 'Other', source: 'user' }] })).toEqual([]);
		expect(book([inn(COPY, 1)], { handled: [COPY] })).toEqual([]);
	});

	it('money really sent to it is said; several come in the order they arrived', () => {
		const news = book([inn(COPY2, 1), inn(COPY, 2), out(COPY, 1)]);
		expect(news.map((n) => [n.address, n.about.moneySent])).toEqual([[COPY, true], [COPY2, false]]);
	});
});

describe('a fake payment', () => {
	const fake = (to: string, daysAgo: number) => out(to, daysAgo, { spam: true });

	it('makes no address a contact, so it can’t cause an email about a real one', () => {
		expect(book([fake(COPY, 4), inn(LANDLORD, 1, { amount: 50, usd: 50 })], { book: [] })).toEqual([]);
		expect(book([fake(COPY, 4), out(LANDLORD, 1)], { book: [] }).map((n) => n.address)).toEqual([COPY]);
	});

	it('doesn’t stop the email about the address it names, and never counts as money sent', () => {
		expect(book([inn(COPY, 2), fake(COPY, 1)])).toMatchObject([{ address: COPY, about: { moneySent: false } }]);
		expect(book([fake(COPY, 1)])).toMatchObject([{ address: COPY, about: { moneySent: false } }]);
	});

	it('one nobody can vouch for does neither', () => {
		expect(book([out(COPY, 4, { undecided: true }), inn(LANDLORD, 1)], { book: [] })).toEqual([]);
		expect(book([inn(COPY, 2), out(COPY, 1, { undecided: true })])).toMatchObject([{ about: { moneySent: false } }]);
	});
});

describe('Agentics', () => {
	const BOT: Place = { key: 'bot-wallet', id: 'bot', name: 'Buyer', addedAtMs: NOW - 100 * DAY };
	const agents = (transfers: PoisonTransfer[], o: Partial<Parameters<typeof agentNews>[0]> = {}) =>
		agentNews({ transfers: transfers.map((t) => ({ ...t, wallet: t.wallet === 'w1' ? 'bot-wallet' : t.wallet })), listed: [{ address: LANDLORD, flagged: false }], handled: [], wallets: [BOT], sinceMs: SINCE, nowMs: NOW, ...o });

	it('a look-alike of a listed address, or of one an agent paid, is news', () => {
		expect(agents([inn(COPY, 1)])).toEqual([{ address: COPY, about: { contact: null, placeId: 'bot', place: 'Buyer', arrivedAt: at(1), moneySent: false } }]);
		expect(agents([out(LANDLORD, 30), inn(COPY, 1)], { listed: [] })).toHaveLength(1);
	});

	it('a real amount sent in by a look-alike is news too', () => {
		expect(agents([inn(COPY, 1, { amount: 500, usd: 500 })])).toHaveLength(1);
	});

	it('not of an address the owner flagged, nor for one on a list, an own wallet, or a stranger', () => {
		expect(agents([inn(COPY, 1)], { listed: [{ address: LANDLORD, flagged: true }] })).toEqual([]);
		expect(agents([inn(COPY, 1)], { listed: [{ address: LANDLORD, flagged: false }, { address: COPY, flagged: true }] })).toEqual([]);
		expect(agents([inn(COPY, 1)], { handled: [COPY] })).toEqual([]);
		expect(agents([inn(FRIEND, 1)])).toEqual([]);
	});

	it('one the agent paid has its own email, which is always on; a fake payment is not that', () => {
		expect(agents([inn(COPY, 2), out(COPY, 1)])).toEqual([]);
		expect(agents([inn(COPY, 2), out(COPY, 1, { spam: true })])).toHaveLength(1);
	});

	it('old history is no news here either', () => {
		expect(agents([inn(COPY, 6), inn(COPY, 1)])).toEqual([]);
		expect(agents([inn(COPY, 3)], { wallets: [{ ...BOT, addedAtMs: NOW - 2 * DAY }] })).toEqual([]);
	});
});
