/**
 * Tron wallets in the tax engine. Pure: no database. Every address, id and amount is invented.
 *
 *   - Each Tron address is its own wallet: the key is tron:{address}, from the row's wallet, with
 *     the address's case kept (base58), although the rows share one `tron` exchange account.
 *   - A send from one of the owner's Tron wallets to another pairs by transaction id and is a MOVE:
 *     no sale and no second lot, for TRX and for USDT alike.
 */

import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [], rowsAffected: 0 }) } }));

import { pipelineToLedger } from '../../src/lib/tax/ledgerAdapters/pipeline';
import { runLotLedger } from '../../src/lib/tax/lotLedger';
import { walletOfRow } from '../../src/lib/tax/walletOfRow';
import type { OwnerIndex } from '../../src/lib/walletIdentity';
import type { ClassificationResult, RawImportTx } from '../../src/lib/yearEnd/types';
import { ALICE, BOB } from '../tron/fixtures';

const noOwners: OwnerIndex = { byKey: new Map(), byAddress: new Map() };
const TX = 'cd'.repeat(32);
const walletMap = new Map([
	['w-alice', { address: ALICE }],
	['w-bob', { address: BOB }],
]);

function irow(o: Partial<RawImportTx> & { id: string; timestamp_utc: string }): RawImportTx {
	return {
		asset_symbol: 'TRX', direction: 'in', kind: 'receive', amount: 1000, to_amount: null, native_usd: 250, tx_hash: null,
		source: 'tron', notes: null, category: null, description: 'receive', account_id: 'acct-tron', wallet_id: 'w-alice', ...o,
	} as RawImportTx;
}
const transfers = (...ids: string[]) =>
	new Map<string, ClassificationResult>(ids.map((id) => [`import:${id}`, { sourceType: 'import', sourceId: id, category: 'transfer', confidence: 0.95 }]));

describe('each Tron address is its own wallet', () => {
	it('keys on tron:{address}, from the row\'s wallet, case kept', () => {
		const ctx = { wallets: walletMap, owned: new Set<string>() };
		expect(walletOfRow({ origin: 'import', source: 'tron', walletId: 'w-alice', accountId: 'acct-tron' }, ctx).legs).toEqual([{ side: null, wallet: `tron:${ALICE}` }]);
		expect(walletOfRow({ origin: 'import', source: 'tron', walletId: 'w-bob', accountId: 'acct-tron' }, ctx).legs).toEqual([{ side: null, wallet: `tron:${BOB}` }]);
	});
});

describe('between the owner\'s own Tron wallets', () => {
	for (const asset of ['TRX', 'USDT']) {
		it(`${asset}: the two legs pair by transaction id into a move, with no sale`, () => {
			const rows = [
				irow({ id: 'buy', asset_symbol: asset, timestamp_utc: '2026-03-01T00:00:00Z', amount: 1000, native_usd: 250 }),
				irow({ id: 'out', asset_symbol: asset, timestamp_utc: '2026-04-01T00:00:00Z', direction: 'out', kind: 'send', amount: 400, native_usd: 100, tx_hash: TX }),
				irow({ id: 'in', asset_symbol: asset, timestamp_utc: '2026-04-01T00:00:00Z', direction: 'in', kind: 'receive', amount: 400, native_usd: 100, tx_hash: TX, wallet_id: 'w-bob' }),
			];
			const { events } = pipelineToLedger({
				importRows: rows, onchainRows: [], ownerIndex: noOwners, wallets: walletMap,
				classifications: new Map<string, ClassificationResult>([
					['import:buy', { sourceType: 'import', sourceId: 'buy', category: 'income', confidence: 1 }],
					...transfers('out', 'in'),
				]),
			});
			expect(events.find((e) => e.kind === 'move')).toMatchObject({ kind: 'move', link: 'hash', fromWallet: `tron:${ALICE}`, toWallet: `tron:${BOB}`, asset });
			expect(events.filter((e) => e.kind === 'dispose')).toEqual([]);
			expect(runLotLedger(events).slices.filter((s) => s.taxable)).toEqual([]);
		});
	}
});
