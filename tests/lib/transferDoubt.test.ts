import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/db', () => ({ db: { execute: vi.fn() } }));

import { activityByAddress, factOf, type HistoryFact } from '../../src/lib/addressLabels/activity';
import { findPaidLookalike, paidAddresses, poisoningFindings, type AddressBookEntry } from '../../src/lib/addressPoisoning';
import { mapOnchainRow } from '../../src/lib/historyRows';
import { flagsFor, transfersFromHistory } from '../../src/lib/poisoningFlags';
import { buildQuarantine } from '../../src/lib/quarantine';
import { signedFromFee, transferDoubt } from '../../src/lib/transferDoubt';
import { getPoisonWarning, poisonSentence } from '../../src/i18n/components/poisonWarning';

/** What counts as a payment the user made. Addresses are invented; the USDC contract is the public one. */

const ME = `0x${'0'.repeat(39)}1`;
const REAL_USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const FAKE = `0x${'f'.repeat(40)}`;
const LANDLORD = `0xabcd${'1'.repeat(32)}9f3e`;
const COPY = `0xabcd${'7'.repeat(32)}9f3e`;
const FRIEND = `0x${'6'.repeat(40)}`;

let n = 0;
/** A row of `transactions` as the history query returns it. */
function stored(o: { from: string; to: string; amount?: string; symbol?: string; contract?: string | null; paidFee?: boolean | null; at?: string; usd?: number | null }) {
	n++;
	const out = o.from === ME;
	return mapOnchainRow({
		id: String(n), wallet_id: 'w1', chain: 'ethereum', hash: `0x${String(n).padStart(64, '0')}`,
		timestamp: o.at ?? `2026-12-${String((n % 17) + 1).padStart(2, '0')}T00:00:00.000Z`,
		from_address: o.from, to_address: o.to, value: `${o.amount ?? '500'}000000`, token_symbol: o.symbol ?? 'USDC', token_decimals: 6,
		contract_address: o.contract === undefined ? REAL_USDC : o.contract, wallet_paid_fee: o.paidFee ?? false,
		tx_type: out ? 'token_out' : 'token_in', status: 'confirmed', usd_value: o.usd ?? null, wallet_address: ME,
	});
}
const dustFrom = (address: string) => stored({ from: address, to: ME, amount: '0', usd: 0 });
const flags = (rows: ReturnType<typeof stored>[], addresses: string[], book: AddressBookEntry[] = []) => flagsFor(addresses, transfersFromHistory(rows), book, [ME]);
const sentTo = (rows: ReturnType<typeof stored>[], address: string) =>
	activityByAddress(rows.map(factOf).filter((f): f is HistoryFact => f !== null)).get(address)?.sent ?? 0;

describe('the rule', () => {
	const t = (o: Partial<Parameters<typeof transferDoubt>[0]>) => transferDoubt({ chain: 'ethereum', symbol: 'USDC', contract: REAL_USDC, direction: 'out', signed: false, ...o });

	it('the real coin is a payment whoever sent the transaction, under any spelling of its symbol', () => {
		expect(t({})).toBeNull();
		expect(t({ symbol: 'USDC.e' })).toBeNull();
	});

	it('a known symbol at another contract is fake, unless the wallet sent it', () => {
		expect(t({ contract: FAKE })).toBe('fake');
		expect(t({ contract: FAKE, signed: null })).toBe('fake');
		expect(t({ contract: FAKE, signed: true })).toBeNull();
		expect(t({ contract: FAKE, direction: 'in' })).toBe('fake');
	});

	it('a token nobody knows is undecided only when the record says the wallet did not send it', () => {
		const unknown = { symbol: 'NEWCOIN', contract: FAKE };
		expect(t({ ...unknown })).toBe('undecided');
		expect(t({ ...unknown, signed: null })).toBeNull();
		expect(t({ ...unknown, signed: true })).toBeNull();
		expect(t({ ...unknown, direction: 'in' })).toBeNull();
	});

	it("the chain's own coin, and a row that names no contract, are never in doubt", () => {
		expect(t({ contract: null })).toBeNull();
		expect(t({ contract: '' })).toBeNull();
	});

	it('a missing fee says nothing about a transaction from before fees were always kept', () => {
		expect(signedFromFee(false, '2026-12-05T00:00:00.000Z')).toBe(false);
		expect(signedFromFee(false, '2026-06-05T00:00:00.000Z')).toBeNull();
		expect(signedFromFee(true, '2026-06-05T00:00:00.000Z')).toBe(true);
		expect(signedFromFee(null, '2026-12-05T00:00:00.000Z')).toBeNull();
	});
});

describe('a fake payment in the history', () => {
	it('does not clear the dust warning, and is not a payment in the address book', () => {
		const rows = [dustFrom(COPY), stored({ from: ME, to: COPY, contract: FAKE, usd: 500 })];
		expect(flags(rows, [COPY]).get(COPY)).toEqual({ signal: 'dust-only', imitates: null });
		expect(sentTo(rows, COPY)).toBe(0);
	});

	it('a real payment still clears it and counts', () => {
		const rows = [dustFrom(FRIEND), stored({ from: ME, to: FRIEND, paidFee: true })];
		expect(flags(rows, [FRIEND]).size).toBe(0);
		expect(sentTo(rows, FRIEND)).toBe(1);
	});

	it('a token nobody knows counts when the wallet paid the fee', () => {
		expect(sentTo([stored({ from: ME, to: FRIEND, symbol: 'NEWCOIN', contract: FAKE, paidFee: true })], FRIEND)).toBe(1);
	});

	it('an undecided send neither clears a dust warning nor makes one', () => {
		const undecided = stored({ from: ME, to: FRIEND, symbol: 'NEWCOIN', contract: FAKE });
		expect(flags([dustFrom(FRIEND), undecided], [FRIEND]).get(FRIEND)?.signal).toBe('dust-only');
		expect(flags([undecided], [FRIEND]).size).toBe(0);
	});

	it('a fake coin that arrives is dust even with a price on it', () => {
		expect(flags([stored({ from: COPY, to: ME, contract: FAKE, usd: 500 })], [COPY]).get(COPY)?.signal).toBe('dust-only');
	});

	it('the row itself stays, with its amount', () => {
		expect(stored({ from: ME, to: COPY, contract: FAKE })).toMatchObject({ direction: 'out', amount: '500', asset: 'USDC', doubt: 'fake' });
		expect(stored({ from: ME, to: FRIEND })).not.toHaveProperty('doubt');
	});
});

describe('a look-alike of an address the user paid but never saved', () => {
	const paidFirst = () => stored({ from: ME, to: LANDLORD, paidFee: true, at: '2026-12-01T00:00:00.000Z' });

	it('is flagged, also when the paid address is not on the screen', () => {
		expect(flags([paidFirst(), dustFrom(COPY)], [COPY]).get(COPY)).toEqual({ signal: 'both', imitates: null });
		expect(flags([paidFirst()], [COPY]).get(COPY)).toEqual({ signal: 'lookalike', imitates: null });
	});

	it('the address that was paid is not flagged for its copy', () => {
		expect(flags([paidFirst(), dustFrom(COPY)], [LANDLORD]).size).toBe(0);
	});

	it('when both were paid, the one paid first is the original', () => {
		const rows = [paidFirst(), stored({ from: ME, to: COPY, paidFee: true, at: '2026-12-10T00:00:00.000Z' })];
		const found = flags(rows, [LANDLORD, COPY]);
		expect([...found.keys()]).toEqual([COPY]);
	});

	it('a fake payment to the copy does not make it the original', () => {
		const rows = [stored({ from: ME, to: COPY, contract: FAKE, at: '2026-11-01T00:00:00.000Z' }), paidFirst()];
		expect(findPaidLookalike(LANDLORD, paidAddresses(transfersFromHistory(rows)))).toBeNull();
		expect(findPaidLookalike(COPY, paidAddresses(transfersFromHistory(rows)))).toBe(LANDLORD);
	});

	it("a saved entry is named before a paid address, and an address the user saved is never flagged", () => {
		const transfers = transfersFromHistory([paidFirst(), dustFrom(COPY)]);
		const saved = { address: LANDLORD, label: 'Landlord', source: 'user' };
		expect(poisoningFindings(transfers, [saved]).get(COPY)).toMatchObject({ signal: 'both', imitates: saved });
		expect(poisoningFindings(transfers, [{ ...saved, address: COPY }]).has(COPY)).toBe(false);
	});

	it('goes to Quarantine with the address it copies and no name', () => {
		const [entry] = buildQuarantine(transfersFromHistory([paidFirst(), dustFrom(COPY)]), [], [ME], []);
		expect(entry).toMatchObject({ address: COPY, signal: 'both', imitates: { address: LANDLORD, label: null } });
	});

	it('the warning says what it looks like, in every language', () => {
		for (const lang of ['en', 'es', 'fr'] as const) {
			const t = getPoisonWarning(lang);
			expect(poisonSentence(t, 'lookalike', null)).toContain(t.sentTo);
			expect(poisonSentence(t, 'both', null)).toContain(t.sentTo);
			expect(poisonSentence(t, 'both', null)).not.toMatch(/null|undefined/);
		}
	});
});
