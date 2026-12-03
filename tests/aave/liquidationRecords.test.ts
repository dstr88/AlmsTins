import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { insertColumns } from '../helpers/migrationColumns';

/**
 * An Aave liquidation reaches the records through src/lib/aave/syncAaveLiquidations.ts. On
 * Dec 3, 2026 two liquidations on the owner's account showed on the Vault with the seized
 * collateral as 0.000000: Aave's API gives an amount as `{ raw, value, decimals }`, where `raw`
 * is the integer in base units and `value` the human figure ("0.0963"), and the sync handed
 * `value` to BigInt, which throws on a decimal point and fell back to 0. A zero-quantity row is
 * one both bookkeeping engines skip, so the seizure would never have been booked.
 *
 * These pin: `raw` wins and is exact; `value` alone still parses; a liquidation whose amount
 * cannot be read is refused rather than written; and the Vault can ask which events the records
 * already hold. No database and no network: '@/lib/db' is stubbed and fetch returns what the
 * test says.
 */

const state = vi.hoisted(() => ({
	calls: [] as Array<{ sql: string; args: unknown[] }>,
	recordedHashes: [] as string[],
}));

vi.mock('@/lib/db', () => {
	const execute = async (stmt: { sql: string; args?: unknown[] }) => {
		state.calls.push({ sql: stmt.sql, args: stmt.args ?? [] });
		if (/INSERT INTO import_transactions/.test(stmt.sql)) return { rows: [], rowsAffected: 1 };
		if (/SELECT row_hash FROM import_transactions/.test(stmt.sql)) {
			return { rows: state.recordedHashes.map((row_hash) => ({ row_hash })), rowsAffected: 0 };
		}
		return { rows: [], rowsAffected: 0 };
	};
	return {
		db: {
			execute,
			batch: async (stmts: Array<{ sql: string; args?: unknown[] }>) => Promise.all(stmts.map(execute)),
		},
	};
});
vi.mock('@/lib/email', () => ({ sendMail: vi.fn(async () => undefined) }));
vi.mock('@/lib/i18n/userLang', () => ({ ensureUserLangColumn: async () => {} }));

import {
	liquidationRowHash,
	parseAaveAmount,
	recordedLiquidationRowHashes,
	syncLiquidationsToImportTransactions,
} from '../../src/lib/aave/syncAaveLiquidations';

const WALLET = '0x00000000000000000000000000000000000000e1';
const TX = '0x00000000000000000000000000000000000000000000000000000000000000ab';

// What api.v3.aave.com returns for one liquidation: 0.0963 of an 8-decimal token worth $8,100,
// clearing $6,500 of a 6-decimal stablecoin debt. Invented figures.
const liquidation = (collateral: Record<string, unknown>) => ({
	__typename: 'UserLiquidationCallTransaction',
	txHash: TX,
	timestamp: '2026-12-03T05:12:00.000Z',
	blockExplorerUrl: 'https://explorer.test/tx',
	collateral: {
		amount: { amount: collateral, usd: '8100.00', usdPerToken: '84112.15' },
		reserve: { underlyingToken: { symbol: 'WBTC', address: '0x00000000000000000000000000000000000000c0' } },
	},
	debtRepaid: {
		amount: { amount: { raw: '6500000000', value: '6500', decimals: 6 }, usd: '6500.00' },
		reserve: { underlyingToken: { symbol: 'USDC' } },
	},
});

function answerWith(items: unknown[], chainId = 137) {
	vi.stubGlobal(
		'fetch',
		vi.fn(async (_url: string, init?: { body?: string }) => {
			const asked = JSON.parse(String(init?.body ?? '{}'))?.variables?.request?.chainId;
			return new Response(
				JSON.stringify({ data: { userTransactionHistory: { items: asked === chainId ? items : [], pageInfo: { next: null } } } }),
				{ status: 200 },
			);
		}),
	);
}

const inserted = () => state.calls.filter((c) => /INSERT INTO import_transactions/.test(c.sql));
const column = (call: { sql: string; args: unknown[] }, name: string) => call.args[insertColumns(call.sql)!.columns.indexOf(name)];

beforeEach(() => {
	state.calls = [];
	state.recordedHashes = [];
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('parseAaveAmount', () => {
	it('reads raw base units with decimals, exactly', () => {
		expect(parseAaveAmount({ raw: '9630000', value: '0.0963', decimals: 8 })).toBe(0.0963);
		expect(parseAaveAmount({ raw: '6500000000', value: '6500', decimals: 6 })).toBe(6500);
	});

	it('falls back to the decimal value when raw is absent', () => {
		expect(parseAaveAmount({ value: '0.0963', decimals: 8 })).toBe(0.0963);
		expect(parseAaveAmount({ value: 12.5, decimals: 18 })).toBe(12.5);
	});

	it('is 0 for anything it cannot read, never a throw', () => {
		expect(parseAaveAmount(undefined)).toBe(0);
		expect(parseAaveAmount({ raw: 'abc', value: 'n/a', decimals: 8 })).toBe(0);
		expect(parseAaveAmount({ value: '-1', decimals: 8 })).toBe(0);
	});
});

describe('the liquidation sync', () => {
	it('writes the seized amount from Aave\'s real shape (the Dec 3, 2026 fault: 0.000000)', async () => {
		answerWith([liquidation({ raw: '9630000', value: '0.0963', decimals: 8 })]);
		const imported = await syncLiquidationsToImportTransactions('tenant-a', WALLET);
		expect(imported).toBe(1);
		const rows = inserted();
		expect(rows).toHaveLength(1);
		expect(column(rows[0], 'amount')).toBe(0.0963);
		expect(column(rows[0], 'native_usd')).toBe(8100);
		expect(column(rows[0], 'category')).toBe('liquidation');
		expect(column(rows[0], 'source')).toBe('aave_polygon');
		expect(column(rows[0], 'row_hash')).toBe(liquidationRowHash({ txHash: TX, chain: 'polygon' }));
		expect(String(column(rows[0], 'description'))).toMatch(/0\.096300 WBTC seized to repay USDC loan/);
	});

	it('still reads an answer that carries only the decimal value', async () => {
		answerWith([liquidation({ value: '0.0963', decimals: 8 })]);
		expect(await syncLiquidationsToImportTransactions('tenant-a', WALLET)).toBe(1);
		expect(column(inserted()[0], 'amount')).toBe(0.0963);
	});

	it('refuses a liquidation whose amount cannot be read instead of writing a zero row', async () => {
		answerWith([liquidation({ raw: 'not-a-number', value: 'n/a', decimals: 8 })]);
		const imported = await syncLiquidationsToImportTransactions('tenant-a', WALLET);
		expect(imported).toBe(0);
		expect(inserted()).toHaveLength(0);
		expect(console.warn).toHaveBeenCalledWith(
			'[syncLiquidations] refused a liquidation with no collateral amount',
			expect.objectContaining({ chain: 'polygon', txHash: TX }),
		);
	});
});

describe('recordedLiquidationRowHashes', () => {
	it('asks the tenant\'s records for the row hashes and returns the ones found', async () => {
		const events = [
			{ txHash: TX, chain: 'polygon' },
			{ txHash: TX, chain: 'avalanche' },
		];
		state.recordedHashes = [liquidationRowHash(events[0])];
		const recorded = await recordedLiquidationRowHashes('tenant-a', events);
		expect(recorded).toEqual(new Set([liquidationRowHash(events[0])]));
		const query = state.calls.find((c) => /SELECT row_hash FROM import_transactions/.test(c.sql))!;
		expect(query.sql).toMatch(/tenant_id = \?/);
		expect(query.args).toEqual(['tenant-a', liquidationRowHash(events[0]), liquidationRowHash(events[1])]);
	});

	it('asks nothing when there are no events', async () => {
		expect(await recordedLiquidationRowHashes('tenant-a', [])).toEqual(new Set());
		expect(state.calls).toHaveLength(0);
	});
});
