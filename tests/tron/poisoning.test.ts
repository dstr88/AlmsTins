import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/db', () => ({ db: { execute: vi.fn() } }));

import { mapImportRow } from '../../src/lib/historyRows';
import { flagsFor, transferFromHistoryRow } from '../../src/lib/poisoningFlags';
import { buildQuarantine } from '../../src/lib/quarantine';
import { classifyContract, isKnownTokenContract } from '../../src/lib/knownContracts';
import { isLookalike, sameAddressKey, type AddressBookEntry } from '../../src/lib/addressPoisoning';
import { TRON_USDT_CONTRACT } from '../../src/lib/tron/assets';
import { isTronSpamToken } from '../../src/lib/sync/syncTronAddress';
import { ALICE, BOB, CAROL, TOKEN } from './fixtures';

/**
 * Tron in the address-poisoning rules and Quarantine. A Tron wallet's rows, as the sync stores them
 * in import_transactions (source 'tron', the other address in counterparty_address), reach the same
 * rules as every other chain through the history: a zero-value USDT transfer to a look-alike, tiny
 * TRX from it, or a fake "USDT" token from another contract is dust; a look-alike of a saved
 * address is flagged. Every address is invented except Tether's public USDT contract.
 */

/** A look-alike of BOB: the same 4 characters after the T and the same last 4, a different middle. */
const BOB_LOOKALIKE = `T${BOB.slice(1, 5)}${'z'.repeat(25)}${BOB.slice(-4)}`;

let n = 0;
/** One stored Tron row, as syncTronAddress writes it. */
function stored(o: { asset: string; direction: 'in' | 'out'; amount: number; usd: number | null; counterparty: string; category?: string }) {
	n++;
	return mapImportRow({
		id: `r${n}`,
		source: 'tron',
		wallet_id: 'w-alice',
		account_id: 'acct-tron',
		timestamp_utc: `2026-11-${String(n).padStart(2, '0')}T00:00:00.000Z`,
		asset_symbol: o.asset,
		currency: o.asset,
		amount: o.direction === 'out' && o.amount !== 0 ? -o.amount : o.amount,
		native_usd: o.usd,
		native_currency: 'USD',
		direction: o.direction,
		kind: o.direction === 'in' ? 'receive' : 'send',
		tx_hash: n.toString(16).padStart(64, 'a'),
		counterparty_address: o.counterparty,
		category: o.category ?? null,
	});
}

const transfers = (rows: ReturnType<typeof stored>[]) => rows.map(transferFromHistoryRow).filter((t) => t !== null);
const book: AddressBookEntry[] = [{ address: BOB, label: 'Exchange deposit', source: 'user' }];

describe('Tron addresses in the rules', () => {
	it('a Tron address keeps its case, and a look-alike of a saved one is caught after the T', () => {
		expect(sameAddressKey(ALICE)).toBe(ALICE);
		expect(isLookalike(BOB_LOOKALIKE, BOB)).toBe(true);
		expect(isLookalike(CAROL, BOB)).toBe(false);
	});

	it('Tether\'s USDT contract is a known token; any other "USDT" or a TRC-20 "TRX" is a fake', () => {
		expect(isKnownTokenContract(TRON_USDT_CONTRACT)).toBe(true);
		expect(classifyContract('tron', 'USDT', TRON_USDT_CONTRACT)).toBe('legitimate');
		expect(classifyContract('tron', 'USDT', TOKEN)).toBe('scam');
		expect(classifyContract('tron', 'TRX', TOKEN)).toBe('scam');
		expect(classifyContract('tron', 'ABC', TOKEN)).toBe('unknown');
		expect(isTronSpamToken({ symbol: 'USDT', name: 'Tether USD' }, TOKEN)).toBe(true);
		expect(isTronSpamToken({ symbol: 'GIFT', name: 'Visit t.me/claim' }, TOKEN)).toBe(true);
		expect(isTronSpamToken({ symbol: 'ABC', name: 'Abc' }, TOKEN)).toBe(false);
		expect(isTronSpamToken({ symbol: 'USDT', name: 'Tether USD' }, TRON_USDT_CONTRACT)).toBe(false);
	});
});

describe('Tron transfers in the poisoning flags', () => {
	it('flags the classic shape: a zero-value USDT send to a look-alike, then tiny TRX from it', () => {
		const rows = [
			stored({ asset: 'USDT', direction: 'out', amount: 500, usd: 500, counterparty: BOB }),
			stored({ asset: 'USDT', direction: 'out', amount: 0, usd: 0, counterparty: BOB_LOOKALIKE, category: 'dust' }),
			stored({ asset: 'TRX', direction: 'in', amount: 0.000001, usd: 0.0000003, counterparty: BOB_LOOKALIKE }),
		];
		const flags = flagsFor([BOB, BOB_LOOKALIKE], transfers(rows), book, [ALICE]);
		expect(flags.get(BOB_LOOKALIKE)).toEqual({ signal: 'both', imitates: 'Exchange deposit' });
		expect(flags.has(BOB)).toBe(false);
	});

	it('a fake "USDT" token (SYMBOL@contract, unpriced) from a stranger is dust: only-dust is flagged', () => {
		const rows = [stored({ asset: `USDT@${TOKEN}`, direction: 'in', amount: 1000, usd: null, counterparty: CAROL })];
		expect(flagsFor([CAROL], transfers(rows), book, [ALICE]).get(CAROL)).toEqual({ signal: 'dust-only', imitates: null });
	});

	it('a real USDT payment from an address clears it', () => {
		const rows = [
			stored({ asset: `USDT@${TOKEN}`, direction: 'in', amount: 1000, usd: null, counterparty: CAROL }),
			stored({ asset: 'USDT', direction: 'in', amount: 250, usd: 250, counterparty: CAROL }),
		];
		expect(flagsFor([CAROL], transfers(rows), book, [ALICE]).has(CAROL)).toBe(false);
	});

	it('Quarantine lists the Tron look-alike, never the wallet itself or the saved address', () => {
		const rows = [
			stored({ asset: 'USDT', direction: 'out', amount: 0, usd: 0, counterparty: BOB_LOOKALIKE, category: 'dust' }),
			stored({ asset: 'USDT', direction: 'out', amount: 75, usd: 75, counterparty: BOB }),
		];
		const list = buildQuarantine(transfers(rows), book, [ALICE], []);
		expect(list.map((e) => [e.address, e.signal])).toEqual([[BOB_LOOKALIKE, 'both']]);
	});
});
