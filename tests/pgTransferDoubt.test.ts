// REAL-POSTGRES TEST, opt-in (RUN_PG_TRANSFER_DOUBT=1 + a DATABASE_URL on localhost); it WRITES and
// CREATES TABLES. Point it at an EMPTY, THROWAWAY database.
//
// Who sent a transaction is asked inside the history's own query (src/lib/historyRows.ts), so a real
// database runs it: the fee is on another row of the same transaction, for the same wallet.
//
//   RUN_PG_TRANSFER_DOUBT=1 DATABASE_URL=postgres://postgres@127.0.0.1:54329/transfer_doubt_test \
//     npx vitest run tests/pgTransferDoubt.test.ts
import { beforeAll, describe, expect, it } from 'vitest';

const OPT_IN = process.env.RUN_PG_TRANSFER_DOUBT === '1';
const URL_HOST = (() => { try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; } })();
if (OPT_IN && !/^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(URL_HOST)) {
	throw new Error('RUN_PG_TRANSFER_DOUBT=1 needs DATABASE_URL on localhost or 127.0.0.1: this test writes rows and creates tables.');
}
const d = OPT_IN ? describe : describe.skip;

const ME = `0x${'0'.repeat(38)}Aa`;
const OTHER_WALLET = `0x${'0'.repeat(39)}2`;
const STRANGER = `0x${'6'.repeat(40)}`;
const TOKEN = `0x${'f'.repeat(40)}`;
const hash = (n: number) => `0x${String(n).padStart(64, '0')}`;

d('who sent a transaction, read with the history on a real Postgres', () => {
	let load: typeof import('../src/lib/historyRows').loadHistoryRows;

	beforeAll(async () => {
		const { db } = await import('../src/lib/db');
		const run = (sql: string, args: Array<string | number | null> = []) => db.execute({ sql, args });
		for (const sql of [
			`CREATE TABLE IF NOT EXISTS wallets (id TEXT PRIMARY KEY, tenant_id TEXT, address TEXT, label TEXT, chains TEXT, wallet_type TEXT)`,
			`CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, tenant_id TEXT, wallet_id TEXT, hash TEXT, leg TEXT, chain TEXT, block_number BIGINT, timestamp TEXT, from_address TEXT, to_address TEXT, value TEXT, token_symbol TEXT, token_decimals INTEGER, contract_address TEXT, tx_type TEXT, status TEXT, fee_paid TEXT, usd_value REAL, metadata_json TEXT, is_duplicate INTEGER DEFAULT 0)`,
			`CREATE TABLE IF NOT EXISTS transaction_annotations (id TEXT, tenant_id TEXT, transaction_id TEXT, note TEXT, category TEXT)`,
			`CREATE TABLE IF NOT EXISTS import_transactions (id TEXT, tenant_id TEXT, source TEXT, timestamp_utc TEXT, description TEXT, currency TEXT, amount REAL, to_currency TEXT, to_amount REAL, native_currency TEXT, native_amount REAL, native_usd REAL, kind TEXT, tx_hash TEXT, direction TEXT, asset_symbol TEXT, notes TEXT)`,
			`CREATE TABLE IF NOT EXISTS sui_transactions (id TEXT, tenant_id TEXT, wallet_id TEXT, digest TEXT, coin_type TEXT, symbol TEXT, amount TEXT, decimals INTEGER, timestamp TEXT, fee_mist TEXT, status TEXT, note TEXT, category TEXT)`,
		]) await run(sql);
		await run(`INSERT INTO wallets (id, tenant_id, address) VALUES ('w1', 'a', ?), ('w2', 'a', ?)`, [ME, OTHER_WALLET]);
		const row = (id: string, n: number, o: { wallet?: string; from: string; contract: string | null; fee: string | null }) =>
			run(
				`INSERT INTO transactions (id, tenant_id, wallet_id, hash, leg, chain, timestamp, from_address, to_address, value, token_symbol, token_decimals, contract_address, tx_type, status, fee_paid)
				 VALUES (?, 'a', ?, ?, ?, 'ethereum', '2026-12-05T00:00:00.000Z', ?, ?, '5000000', ?, 6, ?, ?, 'confirmed', ?)`,
				[id, o.wallet ?? 'w1', hash(n), id, o.from, STRANGER, o.contract ? 'NEWCOIN' : 'native', o.contract, o.contract ? 'token_out' : 'outgoing', o.fee],
			);
		// 1: the wallet sent it (its fee is on another row). 2: nobody's fee. 3: a fee on the other wallet's row only.
		// 4: a fee, but paid by somebody else.
		await row('signed', 1, { from: ME.toLowerCase(), contract: TOKEN, fee: null });
		await row('signed-fee', 1, { from: ME.toLowerCase(), contract: null, fee: '21000' });
		await row('planted', 2, { from: ME.toLowerCase(), contract: TOKEN, fee: null });
		await row('others', 3, { from: ME.toLowerCase(), contract: TOKEN, fee: null });
		await row('others-fee', 3, { wallet: 'w2', from: OTHER_WALLET, contract: null, fee: '21000' });
		await row('relayed', 4, { from: ME.toLowerCase(), contract: TOKEN, fee: null });
		await row('relayed-fee', 4, { from: STRANGER, contract: null, fee: '21000' });
		({ loadHistoryRows: load } = await import('../src/lib/historyRows'));
	});

	it('finds the fee on the transaction\'s other row, for this wallet, paid by this wallet', async () => {
		const doubts = Object.fromEntries((await load('a')).map((r) => [r.id, r.doubt ?? null]));
		expect(doubts).toMatchObject({ signed: null, planted: 'undecided', others: 'undecided', relayed: 'undecided' });
	});

	it('answers the same when only one address is asked about', async () => {
		const doubts = Object.fromEntries((await load('a', { counterparty: STRANGER })).map((r) => [r.id, r.doubt ?? null]));
		expect(doubts).toMatchObject({ signed: null, planted: 'undecided' });
	});

	it('limits and counts as before', async () => {
		expect(await load('a', {}, 100)).toHaveLength(7);
	});
});
