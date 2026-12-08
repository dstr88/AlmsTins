import { describe, expect, it } from 'vitest';
import { trxFeeOf } from '@/lib/tron/history';
import { ALICE, HEX_ALICE, HEX_BOB, TXID, contractCallTx, trxTx } from './fixtures';

describe('trxFeeOf', () => {
	it('reads the fee the address paid on a token send as TRX out, marked fee, with no other side', () => {
		const fee = trxFeeOf(ALICE, contractCallTx(4, HEX_ALICE, 345_000));
		expect(fee).toMatchObject({ txId: TXID(4), asset: 'TRX', amount: 0.345, units: '345000', direction: 'out', fee: true, counterparty: '', contract: null });
	});

	it('reads the fee of a failed transaction too: it still burned it', () => {
		expect(trxFeeOf(ALICE, trxTx(5, HEX_ALICE, HEX_BOB, 1_000_000, { result: 'OUT_OF_ENERGY', fee: 1_100_000 }))?.amount).toBe(1.1);
	});

	it('nothing for a transaction the address received: the sender paid', () => {
		expect(trxFeeOf(ALICE, trxTx(6, HEX_BOB, HEX_ALICE, 1_000_000, { fee: 268_000 }))).toBeNull();
	});

	it('nothing when the transaction burned nothing (free bandwidth)', () => {
		expect(trxFeeOf(ALICE, trxTx(7, HEX_ALICE, HEX_BOB, 1_000_000))).toBeNull();
	});

	it('nothing for a malformed answer', () => {
		expect(trxFeeOf(ALICE, { txID: 'x', ret: [{ fee: 5 }] })).toBeNull();
		expect(trxFeeOf(ALICE, null)).toBeNull();
	});
});
