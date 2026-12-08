import { describe, expect, it } from 'vitest';
import { readTronHistory, trxTransferOf, trc20TransferOf, TRON_PAGE_SIZE, type TronTransfer } from '@/lib/tron/history';
import { TronUnavailableError } from '@/lib/tron/client';
import { ALICE, AT, BOB, CAROL, HEX_ALICE, HEX_BOB, HEX_CAROL, TXID, contractCallTx, fakeFetch, page, TOKEN, tokenTx, trxTx, usdtTx } from './fixtures';

/**
 * A Tron address's history: plain TRX transfers that succeeded from the /transactions list, and
 * transfers of every TRC-20 token from the /transactions/trc20 list (only Tether's contract is
 * USDT; any other is SYMBOL@contract; zero-value transfers are kept). Tokens are read first. Each
 * list is read oldest first, from its own `after`, page by page along TronGrid's fingerprint, and
 * every page reaches onPage (with the newest block time on it) before the next is read.
 */

describe('trxTransferOf', () => {
	it('reads a received and a sent TRX transfer, in T… form and 6 decimals', () => {
		const inn = trxTx(1, HEX_BOB, HEX_ALICE, 2_500_000)!;
		expect(trxTransferOf(ALICE, inn)).toMatchObject({ txId: TXID(1), asset: 'TRX', amount: 2.5, units: '2500000', direction: 'in', counterparty: BOB, from: BOB, to: ALICE, timestamp: new Date(AT(1)).toISOString() });
		const out = trxTx(2, HEX_ALICE, HEX_CAROL, 1)!;
		expect(trxTransferOf(ALICE, out)).toMatchObject({ amount: 0.000001, direction: 'out', counterparty: CAROL });
	});

	it('skips a failed transaction, a contract call, a send to itself and a stranger\'s transfer', () => {
		expect(trxTransferOf(ALICE, trxTx(3, HEX_BOB, HEX_ALICE, 5_000_000, { result: 'REVERT' }))).toBeNull();
		expect(trxTransferOf(ALICE, contractCallTx(4, HEX_ALICE))).toBeNull();
		expect(trxTransferOf(ALICE, trxTx(5, HEX_ALICE, HEX_ALICE, 5_000_000))).toBeNull();
		expect(trxTransferOf(ALICE, trxTx(6, HEX_BOB, HEX_CAROL, 5_000_000))).toBeNull();
		expect(trxTransferOf(ALICE, trxTx(7, HEX_BOB, HEX_ALICE, 0))).toBeNull();
		expect(trxTransferOf(ALICE, null)).toBeNull();
	});
});

describe('trc20TransferOf', () => {
	it('reads a Tether USDT transfer as USDT', () => {
		expect(trc20TransferOf(ALICE, usdtTx(1, BOB, ALICE, '100500000'))).toMatchObject({ asset: 'USDT', amount: 100.5, decimals: 6, direction: 'in', counterparty: BOB, contract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' });
		expect(trc20TransferOf(ALICE, usdtTx(2, ALICE, CAROL, '1'))).toMatchObject({ amount: 0.000001, direction: 'out', counterparty: CAROL });
	});

	it('reads a look-alike token that calls itself USDT as SYMBOL@contract, never as USDT', () => {
		const t = trc20TransferOf(ALICE, usdtTx(3, BOB, ALICE, '100000000', TOKEN));
		expect(t).toMatchObject({ asset: `USDT@${TOKEN}`, amount: 100, contract: TOKEN, tokenSymbol: 'USDT', tokenName: 'Tether USD' });
	});

	it('reads any other token in its own decimals', () => {
		expect(trc20TransferOf(ALICE, tokenTx(4, BOB, ALICE, '2500000000000000000', { contract: TOKEN, symbol: 'abc', decimals: 18 }))).toMatchObject({ asset: `ABC@${TOKEN}`, amount: 2.5, decimals: 18 });
		expect(trc20TransferOf(ALICE, tokenTx(5, BOB, ALICE, '7', { contract: TOKEN, symbol: 'Free Claim', decimals: '0' }))).toMatchObject({ asset: `FREECLAIM@${TOKEN}`, amount: 7, tokenSymbol: 'Free Claim' });
	});

	it('keeps a zero-value transfer: the usual poisoning shape', () => {
		expect(trc20TransferOf(ALICE, usdtTx(6, ALICE, CAROL, '0'))).toMatchObject({ asset: 'USDT', amount: 0, direction: 'out', counterparty: CAROL });
		expect(trc20TransferOf(ALICE, usdtTx(7, BOB, ALICE, '0', TOKEN))).toMatchObject({ amount: 0, direction: 'in' });
	});

	it('skips an approval, a stranger\'s transfer, a send to itself, and a token with no readable contract or decimals', () => {
		expect(trc20TransferOf(ALICE, { ...usdtTx(8, ALICE, BOB, '5'), type: 'Approval' })).toBeNull();
		expect(trc20TransferOf(ALICE, usdtTx(9, BOB, CAROL, '5'))).toBeNull();
		expect(trc20TransferOf(ALICE, usdtTx(10, ALICE, ALICE, '5'))).toBeNull();
		expect(trc20TransferOf(ALICE, tokenTx(11, BOB, ALICE, '5', { contract: 'not-a-contract', symbol: 'X', decimals: 6 }))).toBeNull();
		expect(trc20TransferOf(ALICE, tokenTx(12, BOB, ALICE, '5', { contract: TOKEN, symbol: 'X', decimals: 99 }))).toBeNull();
		expect(trc20TransferOf(ALICE, tokenTx(13, BOB, ALICE, '5', { contract: TOKEN, symbol: 'X', decimals: 'six' }))).toBeNull();
	});
});

function fullPage<T>(make: (i: number) => T): T[] {
	return Array.from({ length: TRON_PAGE_SIZE }, (_, i) => make(i));
}

describe('readTronHistory', () => {
	it('reads every token first, then TRX, oldest first, following the fingerprint, from each list\'s own start', async () => {
		const seen: string[] = [];
		const usdtPage1 = fullPage((i) => usdtTx(100 + i, BOB, ALICE, '1000000'));
		const route = (url: URL) => {
			if (url.pathname.endsWith('/transactions/trc20')) {
				return url.searchParams.get('fingerprint') === 'fp-usdt-2' ? page([usdtTx(400, ALICE, CAROL, '2000000')]) : page(usdtPage1, 'fp-usdt-2');
			}
			return page([trxTx(500, HEX_BOB, HEX_ALICE, 7_000_000), contractCallTx(501, HEX_ALICE)]);
		};
		const pages: Array<{ stream: string; transfers: TronTransfer[]; lastSeenMs: number | null }> = [];
		const result = await readTronHistory(ALICE, {
			fetchImpl: fakeFetch(route, seen),
			apiKey: null,
			after: { trc20: new Date(AT(50)).toISOString(), trx: null },
			onPage: async (p) => { pages.push(p); },
		});
		expect(result).toEqual({ complete: true, pages: 3 });
		expect(pages.map((p) => [p.stream, p.transfers.length])).toEqual([['trc20', 200], ['trc20', 1], ['trx', 1]]);
		// The TRX page's newest time counts the contract call too: how far the list was read.
		expect(pages[2].lastSeenMs).toBe(AT(501));

		const first = new URL(seen[0]);
		expect(first.pathname).toBe(`/v1/accounts/${ALICE}/transactions/trc20`);
		// Every token, not only USDT.
		expect(first.searchParams.get('contract_address')).toBeNull();
		expect(first.searchParams.get('only_confirmed')).toBe('true');
		expect(first.searchParams.get('order_by')).toBe('block_timestamp,asc');
		expect(first.searchParams.get('limit')).toBe('200');
		expect(first.searchParams.get('min_timestamp')).toBe(String(AT(50)));
		expect(new URL(seen[1]).searchParams.get('fingerprint')).toBe('fp-usdt-2');
		const trx = new URL(seen[2]);
		expect(trx.pathname).toBe(`/v1/accounts/${ALICE}/transactions`);
		expect(trx.searchParams.get('min_timestamp')).toBeNull();
	});

	it('stops at the budget, keeps what was handed over, and says it is not complete', async () => {
		let clock = 0;
		const route = (url: URL) => page(fullPage((i) => usdtTx(i + Number(url.searchParams.get('fingerprint') ?? 0) * 1000, BOB, ALICE, '1')), String(Number(url.searchParams.get('fingerprint') ?? 0) + 1));
		let handed = 0;
		const result = await readTronHistory(ALICE, {
			fetchImpl: fakeFetch(route),
			apiKey: null,
			budgetMs: 25,
			now: () => clock,
			onPage: async () => { handed += 1; clock += 10; },
		});
		expect(result.complete).toBe(false);
		expect(handed).toBe(3);
	});

	it('throws when a page cannot be read, after handing over the pages before it', async () => {
		let calls = 0;
		const route = () => (++calls === 1 ? page(fullPage((i) => usdtTx(i, BOB, ALICE, '1')), 'next') : { status: 500 });
		let handed = 0;
		await expect(readTronHistory(ALICE, { fetchImpl: fakeFetch(route), apiKey: null, retryPauseMs: 0, onPage: async () => { handed += 1; } })).rejects.toBeInstanceOf(TronUnavailableError);
		expect(handed).toBe(1);
	});
});
