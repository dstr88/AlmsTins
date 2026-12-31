/**
 * GET /api/demo/start
 *
 * Wipes any existing demo data, sets the demo session cookie, and redirects
 * the visitor to the vault. Seeds 3 self-custody wallets (BTC, ETH, SOL)
 * plus Coinbase and Crypto.com exchange accounts every time.
 *
 * Performance: uses db.batch() for single-round-trip grouped inserts and
 * Promise.all() for independent phases — ~5 network round-trips vs ~60.
 */

import { randomUUID } from 'node:crypto';
import { networthSummaryCacheKey } from '@/lib/snapshotRows';
import { networthSummaryMemCache, networthSummaryMemKey } from '@/lib/networth/summaryCache';
import { safeNextPath } from '@/lib/safeNext';
import type { APIRoute } from 'astro';
import { demoCookieSet, DEMO_TENANT_ID } from '../../../lib/demo';
import { db } from '../../../lib/db';
import { insertImportBatch, type ImportBatch, type ImportTxRow } from '../../../lib/importRows';
import { hashWithSalt } from '../../../lib/analytics/hash';
import { setCache } from '../../../lib/tursoCache';
import { getAuthSession } from '../../../lib/authSession';
import { PETRO_TINS_PUBLIC, isPetroTinsOwnerSession, isPetroTinsPath } from '../../../lib/petroTinsAccess';
import { ensureWalletIdentityTable } from '../../../lib/walletIdentity';
import { walletKeysFromChains } from '../../../lib/walletOwnerLabel';
import { cexWalletKey } from '../../../lib/walletKey';
import { DEMO_ADDRESS_BOOK_TABLES, DEMO_WALLET_ADDRESSES, demoAddressBookStatements, demoBitcoinCounterpartyStatements, demoBitcoinRows } from '../../../lib/demoAddressBook';
import { fillCounterparties } from '../../../lib/counterpartyColumn';
import { ensureQuarantineDetails, ensureQuarantineTable } from '../../../lib/quarantineMarks';
import { ensureDoNotSendColumn } from '../../../lib/addressLabels/server/doNotSendColumn';

type Stmt = { sql: string; args?: (string | number | null)[] };

/** Run a batch of statements in a single round-trip. Logs errors but never throws. */
const batch = async (label: string, stmts: Stmt[]): Promise<boolean> => {
	try {
		await db.batch(stmts.map((s) => ({ sql: s.sql, args: s.args ?? [] })));
		return true;
	} catch (e) {
		console.error(`[demo-seed] batch "${label}" failed:`, String(e));
		return false;
	}
};

/** Store groups of demo imported transactions through the shared writer. Logs errors but never throws. */
const importBatches = async (
	label: string,
	groups: Array<Pick<ImportBatch, 'source' | 'batchId' | 'accountId' | 'walletId' | 'rows'>>,
): Promise<boolean> => {
	try {
		for (const g of groups) await insertImportBatch({ tenantId: DEMO_TENANT_ID, ...g });
		return true;
	} catch (e) {
		console.error(`[demo-seed] batch "${label}" failed:`, String(e));
		return false;
	}
};

/** One demo imported transaction; created_at is its own timestamp, as the demo has always stored. */
const demoImport = (
	id: string, timestampUtc: string, description: string, symbol: string,
	amount: number, nativeUsd: number, kind: string, rowHash: string, direction: 'in' | 'out' = 'in',
): ImportTxRow => ({
	id, timestampUtc, description, currency: symbol, amount, nativeUsd, direction, kind,
	assetSymbol: symbol, rowHash, createdAt: timestampUtc,
});

/** Tables to clear on each new demo session (order avoids FK issues). */
const DEMO_TABLES = [
	'vault_notes',
	'wallet_defi_sync',
	'asset_lifecycle_events',
	'asset_lifecycle_groups',
	'tax_wash_sales',
	'tax_disposals',
	'tax_lots',
	'tax_classifications',
	'tax_pipeline_runs',
	'import_transactions',
	'transactions',
	'wallet_snapshots',
	'exchange_accounts',
	'wallets',
];

const ADDR_BTC  = DEMO_WALLET_ADDRESSES.btc;
const ADDR_LTC  = 'ltc1qltcdemo0wallet00000000000000000000000';
const ADDR_ETH  = DEMO_WALLET_ADDRESSES.eth;
const ADDR_POL  = DEMO_WALLET_ADDRESSES.pol;
const ADDR_AVAX = DEMO_WALLET_ADDRESSES.avax;

// Demo addresses for wallet checker community trust demo
const ADDR_SCAM_DEMO = '0xba5eba110000000000000000000000000000dead'; // fraud flag demo — shows the safety system

const GRP_BTC  = 'DEMO-GRP-BTC-000000000000000000000001';
const GRP_LTC  = 'DEMO-GRP-LTC-000000000000000000000001';
const GRP_ETH  = 'DEMO-GRP-ETH-000000000000000000000001';
const GRP_AVAX = 'DEMO-GRP-AVX-000000000000000000000001';
const GRP_MATIC = 'DEMO-GRP-MAT-000000000000000000000001';
const GRP_CRO  = 'DEMO-GRP-CRO-000000000000000000000001';
const GRP_LUNA = 'DEMO-GRP-LUN-000000000000000000000001';
const GRP_SHIB = 'DEMO-GRP-SHI-000000000000000000000001';
const GRP_DOGE = 'DEMO-GRP-DOG-000000000000000000000001';

// "Whose account is this?" on the demo wallets and accounts: generic roles, never a name.
const DEMO_OWNER_ME = 'Me';
const DEMO_OWNER_SPOUSE = 'Spouse';

const BATCH_CB       = 'demo-batch-coinbase-0000000000000000000';
const BATCH_CRY      = 'demo-batch-crypto-000000000000000000000';
const BATCH_CRY_2025 = 'demo-batch-cry-2025-0000000000000000000';

export const GET: APIRoute = async ({ request }) => {
	// The demo is not available to anyone signed in: a signed-in account goes to the real
	// page the demo link was for (the same `next`, sanitized), never logged out into a demo.
	// While PetroTins is owner-only, a PetroTins `next` is kept for the owner alone.
	const session = await getAuthSession(request).catch(() => null);
	if (session?.user?.id) {
		const safeNext = safeNextPath(new URL(request.url).searchParams.get('next'));
		const keep =
			safeNext &&
			(PETRO_TINS_PUBLIC || !isPetroTinsPath(safeNext) || (await isPetroTinsOwnerSession(request, session)));
		return new Response(null, { status: 302, headers: { Location: keep ? safeNext : '/dashboard' } });
	}

	// ── Pre-generate all UUIDs synchronously ─────────────────────────────────
	const W_BTC   = randomUUID();
	const W_ETH   = randomUUID();
	const W_POL   = randomUUID();
	const W_AVAX  = randomUUID();
	const ACCT_CB  = randomUUID();
	const ACCT_CRY = randomUUID();
	const W_CB    = randomUUID();
	const W_CRY   = randomUUID();

	// ── Phase 0: Clear all demo data (1 round-trip) ───────────────────────────
	await batch('clear', [
		...DEMO_TABLES.map((t) => ({
			sql: `DELETE FROM ${t} WHERE tenant_id = ?`,
			args: [DEMO_TENANT_ID],
		})),
		{ sql: `DELETE FROM cache WHERE cache_key = ?`, args: [`aave:health:${ADDR_ETH.toLowerCase()}`] },
		{ sql: `DELETE FROM cache WHERE cache_key = ?`, args: [`aave:health:${ADDR_AVAX.toLowerCase()}`] },
		{ sql: `DELETE FROM cache WHERE cache_key = ?`, args: [`aave:health:${ADDR_POL.toLowerCase()}`] },
		{ sql: `DELETE FROM cache WHERE cache_key = ?`, args: [networthSummaryCacheKey(DEMO_TENANT_ID)] },
		{ sql: `DELETE FROM cache WHERE cache_key = ?`, args: [`t:${DEMO_TENANT_ID}:networth:summary:v2`] },
	]);
	networthSummaryMemCache.delete(networthSummaryMemKey(DEMO_TENANT_ID));
	// Community trust tables may not exist yet — separate batch so failure here never blocks the main clear
	await batch('clear-community-trust', [
		{ sql: `DELETE FROM wallet_claims          WHERE address IN (?, ?)`, args: [ADDR_ETH, ADDR_SCAM_DEMO] },
		{ sql: `DELETE FROM address_reviews        WHERE address IN (?, ?)`, args: [ADDR_ETH, ADDR_SCAM_DEMO] },
		{ sql: `DELETE FROM community_wallet_flags WHERE address IN (?, ?)`, args: [ADDR_ETH, ADDR_SCAM_DEMO] },
	]);

	// ── Phase 1: Independent inserts + cache — all run concurrently ───────────
	// ── Demo portfolio: total wallet value ~$478 (well under $500 cap per tin) ──
	// BTC: 0.001 × $100k = $100
	const btcTokens = [
		{ symbol: 'BTC', amount: 0.001, priceUsd: 100_000, valueUsd: 100.00, tokenAddress: null },
	];
	// LTC: 0.625 × $80 = $50 — shares the BTC / LTC tin
	const ltcTokens = [
		{ symbol: 'LTC', amount: 0.625, priceUsd: 80, valueUsd: 50.00, tokenAddress: null },
	];
	// ETH wallet (ethereum chain): 0.018 ETH + 8 USDC = $53
	const ethTokens = [
		{ symbol: 'ETH',  amount: 0.018, priceUsd: 2_500, valueUsd: 45.00, tokenAddress: null },
		{ symbol: 'USDC', amount: 8,     priceUsd: 1,     valueUsd:  8.00, tokenAddress: null },
	];
	// Polygon wallet: WBTC + WETH + USDC = $14 + $20 + $20 = $54
	const polTokens = [
		{ symbol: 'WBTC', amount: 0.0002, priceUsd: 70_000, valueUsd: 14.00, tokenAddress: null },
		{ symbol: 'WETH', amount: 0.008,  priceUsd: 2_500,  valueUsd: 20.00, tokenAddress: null },
		{ symbol: 'USDC', amount: 20,     priceUsd: 1,      valueUsd: 20.00, tokenAddress: null },
	];
	// AVAX wallet: AVAX + USDC.e + WAVAX = $42 + $8 + $14 = $64
	// Aave V3 Avalanche: 50 USDC.e collateral, 45 USDC.e borrowed → health factor 1.05
	const avaxTokens = [
		{ symbol: 'AVAX',   amount: 1.5,  priceUsd: 28, valueUsd: 42.00, tokenAddress: null },
		{ symbol: 'USDC',   amount: 8,    priceUsd: 1,  valueUsd:  8.00, tokenAddress: null },
		{ symbol: 'WAVAX',  amount: 0.5,  priceUsd: 28, valueUsd: 14.00, tokenAddress: null },
	];

	// Aave V3 Avalanche — USDC.e collateral only, very close to liquidation
	// HF = (50 × 0.90) / 45 = 1.00 → using 1.05 with slight buffer
	const avaxAaveCachePayload = {
		ok: true,
		address: ADDR_AVAX.toLowerCase(),
		asOf: new Date().toISOString(),
		chains: {
			avalanche: {
				chainId: 43114,
				market: '0x794a61358D6845594F94dc1DB02A252b5b4814aD',
				healthFactor: 1.05,
				totalCollateralBase: 50.00,
				totalDebtBase: 45.00,
				userSupplies: [{ currency: { symbol: 'USDC' }, balance: { amount: { value: '50' } } }],
				userBorrows:  [{ currency: { symbol: 'USDC' }, debt:    { amount: { value: '45' } } }],
			},
		},
	};
	// Aave V3 Polygon — healthy position, HF 2.88 (green zone)
	// Collateral: WBTC $14 + WETH $20 + USDC $20 = $54 | Debt: 15 USDC
	const polAaveCachePayload = {
		ok: true,
		address: ADDR_POL.toLowerCase(),
		asOf: new Date().toISOString(),
		chains: {
			polygon: {
				chainId: 137,
				market: '0x794a61358D6845594F94dc1DB02A252b5b4814aD',
				healthFactor: 2.88,
				totalCollateralBase: 54.00,
				totalDebtBase: 15.00,
				userSupplies: [
					{ currency: { symbol: 'WBTC' }, balance: { amount: { value: '0.0002' } } },
					{ currency: { symbol: 'WETH' }, balance: { amount: { value: '0.008'  } } },
					{ currency: { symbol: 'USDC' }, balance: { amount: { value: '20'     } } },
				],
				userBorrows: [{ currency: { symbol: 'USDC' }, debt: { amount: { value: '15.0' } } }],
			},
		},
	};

	const cbTokens  = [{ symbol: 'USDC', amount: 85, priceUsd: 1, valueUsd: 85, tokenAddress: null }];
	const cryTokens = [{ symbol: 'USDC', amount: 72, priceUsd: 1, valueUsd: 72, tokenAddress: null }];

	// Aave V3 Ethereum — WBTC + WETH + USDC as collateral, USDC borrow
	// Collateral: 0.0003 WBTC ($21) + 0.012 WETH ($30) + 15 USDC ($15) = $66 total
	// Debt: 35 USDC | Health factor: ($66 × 0.80) / $35 ≈ 1.51
	const aaveCachePayload = {
		ok: true,
		address: ADDR_ETH.toLowerCase(),
		asOf: new Date().toISOString(),
		chains: {
			ethereum: {
				chainId: 1,
				market: '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2',
				healthFactor: 1.51,
				totalCollateralBase: 66.00,
				totalDebtBase: 35.00,
				userSupplies: [
					{ currency: { symbol: 'WBTC' }, balance: { amount: { value: '0.0003' } } },
					{ currency: { symbol: 'WETH' }, balance: { amount: { value: '0.012'  } } },
					{ currency: { symbol: 'USDC' }, balance: { amount: { value: '15'     } } },
				],
				userBorrows: [{ currency: { symbol: 'USDC' }, debt: { amount: { value: '35.0' } } }],
			},
		},
	};

	await Promise.all([
		// 4 self-custody wallets
		batch('wallets', [
			{
				sql: `INSERT INTO wallets (id, tenant_id, address, label, chains, is_default, wallet_type)
				      VALUES (?, ?, ?, ?, ?, 0, 'onchain')`,
				args: [W_BTC, DEMO_TENANT_ID, ADDR_BTC, 'Bitcoin Cold Storage', JSON.stringify(['bitcoin', 'litecoin'])],
			},
			{
				sql: `INSERT INTO wallets (id, tenant_id, address, label, chains, is_default, wallet_type)
				      VALUES (?, ?, ?, ?, ?, 0, 'onchain')`,
				args: [W_ETH, DEMO_TENANT_ID, ADDR_ETH, 'Ethereum Main', JSON.stringify(['ethereum'])],
			},
			{
				sql: `INSERT INTO wallets (id, tenant_id, address, label, chains, is_default, wallet_type)
				      VALUES (?, ?, ?, ?, ?, 0, 'onchain')`,
				args: [W_POL, DEMO_TENANT_ID, ADDR_POL, 'Polygon DeFi', JSON.stringify(['polygon'])],
			},
			{
				sql: `INSERT INTO wallets (id, tenant_id, address, label, chains, is_default, wallet_type)
				      VALUES (?, ?, ?, ?, ?, 0, 'onchain')`,
				args: [W_AVAX, DEMO_TENANT_ID, ADDR_AVAX, 'Avalanche DeFi', JSON.stringify(['avalanche'])],
			},
		]),

		// 8 asset lifecycle groups (no wallet dependency)
		batch('lifecycle-groups', [
			{ sql: `INSERT INTO asset_lifecycle_groups (id, tenant_id, asset_symbol, total_quantity, weighted_avg_cost_usd, latest_acquired_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO NOTHING`, args: [GRP_BTC,  DEMO_TENANT_ID, 'BTC',  0.001,      28_500, '2021-06-15T00:00:00.000Z', '2021-06-15T00:00:00.000Z', '2021-06-15T00:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_groups (id, tenant_id, asset_symbol, total_quantity, weighted_avg_cost_usd, latest_acquired_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO NOTHING`, args: [GRP_LTC,  DEMO_TENANT_ID, 'LTC',  0.625,         55, '2022-11-01T00:00:00.000Z', '2022-11-01T00:00:00.000Z', '2022-11-01T00:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_groups (id, tenant_id, asset_symbol, total_quantity, weighted_avg_cost_usd, latest_acquired_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO NOTHING`, args: [GRP_ETH,  DEMO_TENANT_ID, 'ETH',  0.018,       3_200, '2021-10-05T00:00:00.000Z', '2021-10-05T00:00:00.000Z', '2021-10-05T00:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_groups (id, tenant_id, asset_symbol, total_quantity, weighted_avg_cost_usd, latest_acquired_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO NOTHING`, args: [GRP_AVAX, DEMO_TENANT_ID, 'AVAX', 1.5,            18, '2024-03-10T00:00:00.000Z', '2024-03-10T00:00:00.000Z', '2024-03-10T00:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_groups (id, tenant_id, asset_symbol, total_quantity, weighted_avg_cost_usd, latest_acquired_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO NOTHING`, args: [GRP_MATIC,DEMO_TENANT_ID, 'POL',  300,          0.80, '2021-09-01T00:00:00.000Z', '2021-09-01T00:00:00.000Z', '2021-09-01T00:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_groups (id, tenant_id, asset_symbol, total_quantity, weighted_avg_cost_usd, latest_acquired_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO NOTHING`, args: [GRP_CRO,  DEMO_TENANT_ID, 'CRO',  30,           0.09, '2026-05-15T09:00:00.000Z', '2026-05-15T09:00:00.000Z', '2026-05-15T09:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_groups (id, tenant_id, asset_symbol, total_quantity, weighted_avg_cost_usd, latest_acquired_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO NOTHING`, args: [GRP_LUNA, DEMO_TENANT_ID, 'LUNA', 0,           0.035, '2022-01-01T00:00:00.000Z', '2022-01-01T00:00:00.000Z', '2022-01-01T00:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_groups (id, tenant_id, asset_symbol, total_quantity, weighted_avg_cost_usd, latest_acquired_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO NOTHING`, args: [GRP_SHIB, DEMO_TENANT_ID, 'SHIB', 0,         0.00008, '2021-10-29T00:00:00.000Z', '2021-10-29T00:00:00.000Z', '2021-10-29T00:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_groups (id, tenant_id, asset_symbol, total_quantity, weighted_avg_cost_usd, latest_acquired_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT DO NOTHING`, args: [GRP_DOGE, DEMO_TENANT_ID, 'DOGE', 0,            0.68, '2021-05-07T00:00:00.000Z', '2021-05-07T00:00:00.000Z', '2021-05-07T00:00:00.000Z'] },
		]),

		// 2 exchange accounts (no wallet dependency)
		batch('exchange-accounts', [
			{
				sql: `INSERT INTO exchange_accounts (id, tenant_id, source, name, created_at)
				      VALUES (?, ?, 'coinbase', 'Coinbase', '2021-06-01T10:00:00.000Z')`,
				args: [ACCT_CB, DEMO_TENANT_ID],
			},
			{
				sql: `INSERT INTO exchange_accounts (id, tenant_id, source, name, created_at)
				      VALUES (?, ?, 'crypto_com', 'Crypto.com', '2021-06-01T10:00:00.000Z')`,
				args: [ACCT_CRY, DEMO_TENANT_ID],
			},
		]),

		// owner labels (keys are computed from the addresses and pre-generated account ids).
		// wallet_identity is created at runtime, so it is ensured first and cleared here rather
		// than in the clear batch, where a missing table would undo the whole clear.
		ensureWalletIdentityTable()
			.then(() => {
				const owned: Array<[string, string]> = [
					...walletKeysFromChains(ADDR_BTC, ['bitcoin', 'litecoin']).map((k): [string, string] => [k, DEMO_OWNER_ME]),
					...walletKeysFromChains(ADDR_ETH, ['ethereum']).map((k): [string, string] => [k, DEMO_OWNER_ME]),
					...walletKeysFromChains(ADDR_POL, ['polygon']).map((k): [string, string] => [k, DEMO_OWNER_SPOUSE]),
					...walletKeysFromChains(ADDR_AVAX, ['avalanche']).map((k): [string, string] => [k, DEMO_OWNER_ME]),
					[cexWalletKey('coinbase', ACCT_CB), DEMO_OWNER_ME],
					[cexWalletKey('crypto_com', ACCT_CRY), DEMO_OWNER_SPOUSE],
				];
				return batch('owner-labels', [
					{ sql: `DELETE FROM wallet_identity WHERE tenant_id = ?`, args: [DEMO_TENANT_ID] },
					...owned.map(([key, owner]) => ({
						sql: `INSERT INTO wallet_identity (tenant_id, wallet_key, owner_label) VALUES (?, ?, ?)
						      ON CONFLICT (tenant_id, wallet_key) DO UPDATE SET owner_label = excluded.owner_label`,
						args: [DEMO_TENANT_ID, key, owner],
					})),
				]);
			})
			.catch((e) => console.error('[demo-seed] owner labels failed:', String(e))),

		// vault note (no dependency)
		batch('vault-notes', [
			{
				sql: `CREATE TABLE IF NOT EXISTS vault_notes (
					id TEXT NOT NULL PRIMARY KEY,
					tenant_id TEXT NOT NULL,
					body TEXT NOT NULL,
					created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')),
					resolved_at TEXT
				)`,
			},
			{
				sql: `INSERT INTO vault_notes (id, tenant_id, body, created_at) VALUES (?, ?, ?, ?)
ON CONFLICT DO NOTHING`,
				args: ['demo-note-0001', DEMO_TENANT_ID, 'sent 30 cro tokens to sis yesterday', '2026-05-15T18:42:00.000Z'],
			},
		]),

		// cache seeds (no DB dependency)
		setCache(`aave:health:${ADDR_ETH.toLowerCase()}`, aaveCachePayload, 24 * 60 * 60),
		// Avalanche Aave position — health factor 1.05, near liquidation
		setCache(`aave:health:${ADDR_AVAX.toLowerCase()}`, avaxAaveCachePayload, 24 * 60 * 60),
		// Polygon Aave position — health factor 2.88, healthy (green)
		setCache(`aave:health:${ADDR_POL.toLowerCase()}`, polAaveCachePayload, 24 * 60 * 60),
	]);

	// The address book (src/lib/demoAddressBook.ts): transfers with other addresses, saved names,
	// a "Do not send" mark and a quarantined address. Its tables may be created lazily, so they are
	// ensured first; a failure here costs only the address book, never the rest of the demo.
	await Promise.all([ensureQuarantineTable(), ensureDoNotSendColumn()])
		.then(() => ensureQuarantineDetails())
		.then(() =>
			batch('address-book', [
				...DEMO_ADDRESS_BOOK_TABLES.map((t) => ({ sql: `DELETE FROM ${t} WHERE tenant_id = ?`, args: [DEMO_TENANT_ID] })),
				...demoAddressBookStatements(DEMO_TENANT_ID, { eth: W_ETH, pol: W_POL }),
			]),
		)
		.catch((e) => console.error('[demo-seed] address book failed:', String(e)));

	console.log('[demo-seed] phase 1 done — wallets:', { W_BTC, W_ETH, W_POL, W_AVAX }, 'accounts:', { ACCT_CB, ACCT_CRY });

	// ── Phase 2: Things that depend on wallets/groups/accounts — all concurrent ─
	const ethDefiHealth = JSON.stringify({
		ok: true, address: ADDR_ETH,
		chains: { ethereum: { healthFactor: 1.51, totalCollateralBase: 66.00, totalDebtBase: 35.00, availableBorrowsBase: 0 } },
	});
	const ethDefiPositions = JSON.stringify({
		ok: true, address: ADDR_ETH,
		chains: { ethereum: {
			chainId: 1,
			market: '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2',
			positions: [
				{ side: 'supply', marketName: 'Aave V3 Ethereum', assetSymbol: 'WBTC', amount: 0.0003, apy: 0.009 },
				{ side: 'supply', marketName: 'Aave V3 Ethereum', assetSymbol: 'WETH', amount: 0.012,  apy: 0.024 },
				{ side: 'supply', marketName: 'Aave V3 Ethereum', assetSymbol: 'USDC', amount: 15,     apy: 0.048 },
				{ side: 'borrow', marketName: 'Aave V3 Ethereum', assetSymbol: 'USDC', amount: 35.00,  apy: 0.067 },
			],
		}},
	});

	await Promise.all([
		// wallet snapshots (need wallet IDs)
		batch('wallet-snapshots', [
			{
				sql: `INSERT INTO wallet_snapshots (tenant_id, wallet_id, chain, totals_usd, collateral_usd, debt_usd, collateral_apy_pct, borrow_apy_pct, net_rate_pct, payload_json, captured_at)
				      VALUES (?, ?, ?, ?, 0, 0, NULL, NULL, 0, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`,
				args: [DEMO_TENANT_ID, W_BTC, 'bitcoin',  100.00, JSON.stringify(btcTokens)],
			},
			{
				sql: `INSERT INTO wallet_snapshots (tenant_id, wallet_id, chain, totals_usd, collateral_usd, debt_usd, collateral_apy_pct, borrow_apy_pct, net_rate_pct, payload_json, captured_at)
				      VALUES (?, ?, ?, ?, 0, 0, NULL, NULL, 0, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`,
				args: [DEMO_TENANT_ID, W_BTC, 'litecoin', 50.00, JSON.stringify(ltcTokens)],
			},
			{
				sql: `INSERT INTO wallet_snapshots (tenant_id, wallet_id, chain, totals_usd, collateral_usd, debt_usd, collateral_apy_pct, borrow_apy_pct, net_rate_pct, payload_json, captured_at)
				      VALUES (?, ?, ?, ?, 0, 0, NULL, NULL, 0, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`,
				args: [DEMO_TENANT_ID, W_ETH, 'ethereum', 53.00, JSON.stringify(ethTokens)],
			},
			{
				sql: `INSERT INTO wallet_snapshots (tenant_id, wallet_id, chain, totals_usd, collateral_usd, debt_usd, collateral_apy_pct, borrow_apy_pct, net_rate_pct, payload_json, captured_at)
				      VALUES (?, ?, ?, ?, 0, 0, NULL, NULL, 0, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`,
				args: [DEMO_TENANT_ID, W_POL, 'polygon',  54.00, JSON.stringify(polTokens)],
			},
			{
				sql: `INSERT INTO wallet_snapshots (tenant_id, wallet_id, chain, totals_usd, collateral_usd, debt_usd, collateral_apy_pct, borrow_apy_pct, net_rate_pct, payload_json, captured_at)
				      VALUES (?, ?, ?, ?, 0, 0, NULL, NULL, 0, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`,
				args: [DEMO_TENANT_ID, W_AVAX, 'avalanche', 64.00, JSON.stringify(avaxTokens)],
			},
		]),

		// lifecycle events (need group IDs)
		batch('lifecycle-events', [
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-btc-buy',    DEMO_TENANT_ID, GRP_BTC,   '2021-06-15T14:22:00.000Z', 'in',  'wallet', 'demo-evt-btc-buy-tx',    0.001,      28.50, '2021-06-15T14:22:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-ltc-buy',    DEMO_TENANT_ID, GRP_LTC,   '2022-11-01T10:00:00.000Z', 'in',  'wallet', 'demo-evt-ltc-buy-tx',    0.625,      34.38, '2022-11-01T10:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-eth-buy',    DEMO_TENANT_ID, GRP_ETH,   '2021-10-05T11:00:00.000Z', 'in',  'wallet', 'demo-evt-eth-buy-tx',    0.023,      73.60, '2021-10-05T11:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-matic-buy',  DEMO_TENANT_ID, GRP_MATIC, '2021-09-01T10:00:00.000Z', 'in',  'wallet', 'demo-evt-matic-buy-tx',  500,       400.00, '2021-09-01T10:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-eth-sell',   DEMO_TENANT_ID, GRP_ETH,   '2023-08-10T09:30:00.000Z', 'out', 'wallet', 'demo-evt-eth-sell-tx',   0.005,       9.00, '2023-08-10T09:30:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-matic-sell', DEMO_TENANT_ID, GRP_MATIC, '2023-04-15T14:00:00.000Z', 'out', 'wallet', 'demo-evt-matic-sell-tx', 200,       300.00, '2023-04-15T14:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-avax-buy',   DEMO_TENANT_ID, GRP_AVAX,  '2024-03-10T12:00:00.000Z', 'in',  'wallet', 'demo-evt-avax-buy-tx',   2.0,        36.00, '2024-03-10T12:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-avax-sell',  DEMO_TENANT_ID, GRP_AVAX,  '2024-11-05T15:00:00.000Z', 'out', 'wallet', 'demo-evt-avax-sell-tx',  0.5,        12.00, '2024-11-05T15:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-cro-send',   DEMO_TENANT_ID, GRP_CRO,   '2026-05-15T09:00:00.000Z', 'out', 'wallet', 'demo-evt-cro-send-tx',   30,          2.70, '2026-05-15T09:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-luna-buy',   DEMO_TENANT_ID, GRP_LUNA,  '2022-01-01T10:00:00.000Z', 'in',  'wallet', 'demo-evt-luna-buy-tx',   5000,      175.00, '2022-01-01T10:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-luna-sell',  DEMO_TENANT_ID, GRP_LUNA,  '2022-05-13T12:00:00.000Z', 'out', 'wallet', 'demo-evt-luna-sell-tx',  5000,        0.05, '2022-05-13T12:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-shib-buy',   DEMO_TENANT_ID, GRP_SHIB,  '2021-10-29T09:00:00.000Z', 'in',  'wallet', 'demo-evt-shib-buy-tx',   10000000,  800.00, '2021-10-29T09:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-shib-sell',  DEMO_TENANT_ID, GRP_SHIB,  '2022-06-30T15:00:00.000Z', 'out', 'wallet', 'demo-evt-shib-sell-tx',  10000000,  110.00, '2022-06-30T15:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-doge-buy',   DEMO_TENANT_ID, GRP_DOGE,  '2021-05-07T08:00:00.000Z', 'in',  'wallet', 'demo-evt-doge-buy-tx',   2000,     1360.00, '2021-05-07T08:00:00.000Z'] },
			{ sql: `INSERT INTO asset_lifecycle_events (id, tenant_id, group_id, timestamp_utc, direction, source_type, source_id, amount, native_usd, transaction_class, linked_transfer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'trade', 0, ?)
ON CONFLICT DO NOTHING`, args: ['demo-evt-doge-sell',  DEMO_TENANT_ID, GRP_DOGE,  '2022-03-01T14:00:00.000Z', 'out', 'wallet', 'demo-evt-doge-sell-tx',  2000,      160.00, '2022-03-01T14:00:00.000Z'] },
		]),

		// DeFi sync (needs W_ETH and W_AVAX)
		batch('defi-sync', [
			{
				sql: `INSERT INTO wallet_defi_sync
				      (tenant_id, wallet_id, last_defi_sync_at, interest_paid_total, interest_earned_total, net_interest_total, health_payload, positions_payload, updated_at)
				      VALUES (?, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'), 0, 0, 0, ?, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
ON CONFLICT (wallet_id) DO UPDATE SET tenant_id = excluded.tenant_id, last_defi_sync_at = excluded.last_defi_sync_at, interest_paid_total = excluded.interest_paid_total, interest_earned_total = excluded.interest_earned_total, net_interest_total = excluded.net_interest_total, health_payload = excluded.health_payload, positions_payload = excluded.positions_payload, updated_at = excluded.updated_at`,
				args: [DEMO_TENANT_ID, W_ETH, ethDefiHealth, ethDefiPositions],
			},
			{
				sql: `INSERT INTO wallet_defi_sync
				      (tenant_id, wallet_id, last_defi_sync_at, interest_paid_total, interest_earned_total, net_interest_total, health_payload, positions_payload, updated_at)
				      VALUES (?, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'), 0, 0, 0, ?, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
ON CONFLICT (wallet_id) DO UPDATE SET tenant_id = excluded.tenant_id, last_defi_sync_at = excluded.last_defi_sync_at, interest_paid_total = excluded.interest_paid_total, interest_earned_total = excluded.interest_earned_total, net_interest_total = excluded.net_interest_total, health_payload = excluded.health_payload, positions_payload = excluded.positions_payload, updated_at = excluded.updated_at`,
				args: [
					DEMO_TENANT_ID, W_POL,
					JSON.stringify({ ok: true, address: ADDR_POL, chains: { polygon: { healthFactor: 2.88, totalCollateralBase: 54.00, totalDebtBase: 15.00, availableBorrowsBase: 0 } } }),
					JSON.stringify({ ok: true, address: ADDR_POL, chains: { polygon: {
						chainId: 137,
						market: '0x794a61358D6845594F94dc1DB02A252b5b4814aD',
						positions: [
							{ side: 'supply', marketName: 'Aave V3 Polygon', assetSymbol: 'WBTC', amount: 0.0002, apy: 0.009 },
							{ side: 'supply', marketName: 'Aave V3 Polygon', assetSymbol: 'WETH', amount: 0.008,  apy: 0.024 },
							{ side: 'supply', marketName: 'Aave V3 Polygon', assetSymbol: 'USDC', amount: 20,     apy: 0.048 },
							{ side: 'borrow', marketName: 'Aave V3 Polygon', assetSymbol: 'USDC', amount: 15.00,  apy: 0.060 },
						],
					}}}),
				],
			},
			{
				sql: `INSERT INTO wallet_defi_sync
				      (tenant_id, wallet_id, last_defi_sync_at, interest_paid_total, interest_earned_total, net_interest_total, health_payload, positions_payload, updated_at)
				      VALUES (?, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'), 0, 0, 0, ?, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
ON CONFLICT (wallet_id) DO UPDATE SET tenant_id = excluded.tenant_id, last_defi_sync_at = excluded.last_defi_sync_at, interest_paid_total = excluded.interest_paid_total, interest_earned_total = excluded.interest_earned_total, net_interest_total = excluded.net_interest_total, health_payload = excluded.health_payload, positions_payload = excluded.positions_payload, updated_at = excluded.updated_at`,
				args: [
					DEMO_TENANT_ID, W_AVAX,
					JSON.stringify({ ok: true, address: ADDR_AVAX, chains: { avalanche: { healthFactor: 1.05, totalCollateralBase: 50.00, totalDebtBase: 45.00, availableBorrowsBase: 0 } } }),
					JSON.stringify({ ok: true, address: ADDR_AVAX, chains: { avalanche: {
						chainId: 43114,
						market: '0x794a61358D6845594F94dc1DB02A252b5b4814aD',
						positions: [
							{ side: 'supply', marketName: 'Aave V3 Avalanche', assetSymbol: 'USDC', amount: 50, apy: 0.052 },
							{ side: 'borrow', marketName: 'Aave V3 Avalanche', assetSymbol: 'USDC', amount: 45, apy: 0.071 },
						],
					}}}),
				],
			},
		]),

		// exchange CEX wallets (need ACCT_CB, ACCT_CRY)
		batch('exchange-wallets', [
			{
				sql: `INSERT INTO wallets (id, tenant_id, address, label, chains, is_default, wallet_type)
				      VALUES (?, ?, ?, ?, '[]', 0, 'exchange')`,
				args: [W_CB,  DEMO_TENANT_ID, `cex:coinbase:${ACCT_CB}`,    'Coinbase'],
			},
			{
				sql: `INSERT INTO wallets (id, tenant_id, address, label, chains, is_default, wallet_type)
				      VALUES (?, ?, ?, ?, '[]', 0, 'exchange')`,
				args: [W_CRY, DEMO_TENANT_ID, `cex:crypto_com:${ACCT_CRY}`, 'Crypto.com'],
			},
		]),
	]);

	console.log('[demo-seed] phase 2 done — exchange wallets:', { W_CB, W_CRY });

	// ── Phase 3: Things that depend on exchange wallets — all concurrent ──────
	await Promise.all([
		// exchange wallet snapshots (need W_CB, W_CRY)
		batch('exchange-snapshots', [
			{
				sql: `INSERT INTO wallet_snapshots (tenant_id, wallet_id, chain, totals_usd, collateral_usd, debt_usd, collateral_apy_pct, borrow_apy_pct, net_rate_pct, payload_json, captured_at)
				      VALUES (?, ?, 'exchange', ?, 0, 0, NULL, NULL, 0, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`,
				args: [DEMO_TENANT_ID, W_CB,  85, JSON.stringify(cbTokens)],
			},
			{
				sql: `INSERT INTO wallet_snapshots (tenant_id, wallet_id, chain, totals_usd, collateral_usd, debt_usd, collateral_apy_pct, borrow_apy_pct, net_rate_pct, payload_json, captured_at)
				      VALUES (?, ?, 'exchange', ?, 0, 0, NULL, NULL, 0, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`,
				args: [DEMO_TENANT_ID, W_CRY, 72, JSON.stringify(cryTokens)],
			},
		]),

		// all import transactions (need ACCT_CB, ACCT_CRY)
		importBatches('import-transactions', [
			// Coinbase USDC buys
			{ source: 'coinbase', batchId: BATCH_CB, accountId: ACCT_CB, rows: [
				demoImport('demo-itx-cb-usdc-1', '2022-03-10T09:00:00.000Z', 'Buy USDC', 'USDC', 150, 150, 'trade', 'demo-rh-cb-usdc-1'),
				demoImport('demo-itx-cb-usdc-2', '2023-07-22T14:30:00.000Z', 'Buy USDC', 'USDC',  65,  65, 'trade', 'demo-rh-cb-usdc-2'),
			] },
			// Crypto.com interest income
			{ source: 'crypto_com', batchId: BATCH_CRY, accountId: ACCT_CRY, rows: [
				demoImport('demo-itx-cry-usdc-i1', '2024-02-01T00:00:00.000Z', 'Earn Interest', 'USDC', 24.12, 24.12, 'crypto_earn_interest_paid', 'demo-rh-cry-usdc-i1'),
				demoImport('demo-itx-cry-usdc-i2', '2024-05-01T00:00:00.000Z', 'Earn Interest', 'USDC', 37.84, 37.84, 'crypto_earn_interest_paid', 'demo-rh-cry-usdc-i2'),
				demoImport('demo-itx-cry-usdc-i3', '2024-08-01T00:00:00.000Z', 'Earn Interest', 'USDC', 62.82, 62.82, 'crypto_earn_interest_paid', 'demo-rh-cry-usdc-i3'),
			] },
			// AVAX staking income, on the Avalanche DeFi wallet (stored with no wallet, it showed as an
			// exchange row called "Wallet (unassigned)" on the Addresses page).
			{ source: 'avalanche_cchain', batchId: 'demo-batch-avax-staking-000000000000000', accountId: null, walletId: W_AVAX, rows: [
				demoImport('demo-itx-avax-stk-1', '2024-05-01T00:00:00.000Z', 'Staking Reward', 'AVAX', 0.12, 2.16, 'Staking Income', 'demo-rh-avax-stk-1'),
				demoImport('demo-itx-avax-stk-2', '2024-08-01T00:00:00.000Z', 'Staking Reward', 'AVAX', 0.10, 1.80, 'Staking Income', 'demo-rh-avax-stk-2'),
			] },
			// The Bitcoin cold storage wallet's two receives, under the wallet as a Bitcoin sync stores
			// them (with none, the wallet read "Not in your history" on the Addresses page).
			{ source: 'bitcoin', batchId: 'demo-batch-btc-receives-00000000000000', accountId: null, walletId: W_BTC, rows: demoBitcoinRows() },
			// Crypto.com 2025 continuation
			{ source: 'crypto_com', batchId: BATCH_CRY_2025, accountId: ACCT_CRY, rows: [
				demoImport('demo-itx-cry-2025-1', '2025-02-01T00:00:00.000Z', 'Earn Interest', 'USDC', 41.56, 41.56, 'crypto_earn_interest_paid', 'demo-rh-cry-2025-1'),
				demoImport('demo-itx-cry-2025-2', '2025-05-01T00:00:00.000Z', 'Earn Interest', 'USDC', 38.92, 38.92, 'crypto_earn_interest_paid', 'demo-rh-cry-2025-2'),
			] },
			// Aave V3 Ethereum liquidation — March 14 2025
			// ETH dropped sharply; health factor fell to 0.97; 0.005 WETH collateral seized to repay $13.30 USDC
			// The note describes the event only (Almstins is not tax software): what was seized and what it was
			// worth at the time ($14.00 at $2,800/ETH). It draws no tax conclusion.
			{ source: 'aave', batchId: 'demo-batch-aave-liq-0000000000000000001', accountId: null, rows: [{
				...demoImport(
					'demo-itx-aave-liq-eth-1',
					'2025-03-14T08:23:41.000Z',
					'Aave V3 Liquidation — 0.005 WETH collateral seized to repay $13.30 USDC debt (5% liquidation penalty)',
					'WETH',
					0.005,
					14.00,
					'liquidation',
					'demo-rh-aave-liq-eth-1',
					'out',
				),
				category: 'liquidation',
				notes: 'Aave liquidated part of your WETH collateral after your health factor dropped below 1.0. Seized: 0.005 WETH, about $14.00 at the time ($2,800 per ETH).',
			}] },
		]),
	]);

	// The Bitcoin rows' sender, now that they are stored. Never throws.
	await fillCounterparties(demoBitcoinCounterpartyStatements(DEMO_TENANT_ID, W_BTC));

	// ── Phase 4: Analytics (fire and forget) ──────────────────────────────────
	// A salted hash of the browser string, and the referring page without its query or
	// fragment (they can carry tokens, IDs or scanned addresses): the same rule as the
	// request log and Google Analytics (privacy policy v1.2, section 3.2).
	const uaRaw    = request.headers.get('user-agent');
	const refRaw   = request.headers.get('referer');
	const ua       = uaRaw ? hashWithSalt(uaRaw) : null;
	const referrer = refRaw ? refRaw.split(/[?#]/)[0] : null;
	db.execute({ sql: `INSERT INTO demo_sessions (user_agent, referrer) VALUES (?, ?)`, args: [ua, referrer] })
		.catch((e) => console.error('[demo-seed] analytics insert failed:', String(e)));

	console.log('[demo-seed] seeding complete');

	// ── Debug mode ────────────────────────────────────────────────────────────
	const url = new URL(request.url);
	if (url.searchParams.get('debug') === '1') {
		const walletRows = await db.execute({
			sql: `SELECT id, address, label, wallet_type FROM wallets WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 20`,
			args: [DEMO_TENANT_ID],
		}).catch(() => ({ rows: [] }));
		const snapshotRows = await db.execute({
			sql: `SELECT wallet_id, chain, totals_usd FROM wallet_snapshots WHERE tenant_id = ? LIMIT 20`,
			args: [DEMO_TENANT_ID],
		}).catch(() => ({ rows: [] }));
		return new Response(JSON.stringify({
			wallets: walletRows.rows,
			snapshots: snapshotRows.rows,
			walletCount: walletRows.rows.length,
			snapshotCount: snapshotRows.rows.length,
		}, null, 2), { status: 200, headers: { 'Content-Type': 'application/json' } });
	}

	// ── Seed PetroTins sample data for demo tenant ──────────────────────────
	// Only while PetroTins is public: while it is owner-only the demo never shows it, so the
	// demo start leaves the PetroTins tables alone (rows seeded earlier stay as they are).
	if (PETRO_TINS_PUBLIC) {
		const SAMPLE = '__sample__';
		const thisMonth = (d: number) => {
			const now = new Date();
			return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
		};
		await db.batch([
			{ sql: `CREATE TABLE IF NOT EXISTS petro_tins (id TEXT NOT NULL PRIMARY KEY, tenant_id TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'debt', name TEXT NOT NULL, balance REAL, credit_limit REAL, apr REAL, min_payment REAL, goal_revenue REAL, notes TEXT, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')), updated_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')))`, args: [] },
			{ sql: `DELETE FROM petro_tins WHERE tenant_id = ?`, args: [DEMO_TENANT_ID] },
		]).catch(() => {});
		// The saved months of the cards just removed. The table is made by the tins API on first use.
		await db.execute({ sql: `DELETE FROM petro_tin_balances WHERE tenant_id = ?`, args: [DEMO_TENANT_ID] }).catch(() => {});
		const budgetId = randomUUID();
		const bizId = randomUUID();
		const cards = [
			{ name: 'Chase Freedom',           balance: 247.83, limit: 3000, apr: 0.2499, min: 25 },
			{ name: 'Capital One Quicksilver', balance: 183.41, limit: 2500, apr: 0.2999, min: 25 },
			{ name: 'Citi Double Cash',        balance: 298.17, limit: 5000, apr: 0.2199, min: 25 },
			{ name: 'Discover it',             balance: 156.55, limit: 2000, apr: 0.2724, min: 25 },
			{ name: 'Amex Blue Cash',          balance: 289.22, limit: 6000, apr: 0.1999, min: 25 },
		];
		const tinStmts = [
			...cards.map((c, i) => ({
				sql: `INSERT INTO petro_tins (id, tenant_id, type, name, balance, credit_limit, apr, min_payment, notes, sort_order) VALUES (?, ?, 'debt', ?, ?, ?, ?, ?, ?, ?)`,
				args: [randomUUID(), DEMO_TENANT_ID, c.name, c.balance, c.limit, c.apr, c.min, SAMPLE, i],
			})),
			{ sql: `INSERT INTO petro_tins (id, tenant_id, type, name, notes, sort_order) VALUES (?, ?, 'budget', 'Home Budget', ?, 10)`, args: [budgetId, DEMO_TENANT_ID, SAMPLE] },
			{ sql: `INSERT INTO petro_tins (id, tenant_id, type, name, goal_revenue, notes, sort_order) VALUES (?, ?, 'business', 'Side Business', 1500, ?, 20)`, args: [bizId, DEMO_TENANT_ID, SAMPLE] },
		];
		await db.batch(tinStmts).catch(() => {});
		// Entries
		await db.batch([
			{ sql: `CREATE TABLE IF NOT EXISTS petro_tin_entries (id TEXT NOT NULL PRIMARY KEY, tin_id TEXT NOT NULL, tenant_id TEXT NOT NULL, entry_date TEXT NOT NULL, kind TEXT NOT NULL, amount REAL NOT NULL, description TEXT, splits_json TEXT, created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')))`, args: [] },
			{ sql: `DELETE FROM petro_tin_entries WHERE tenant_id = ?`, args: [DEMO_TENANT_ID] },
		]).catch(() => {});
		const entryStmts = [
			{ sql: `INSERT INTO petro_tin_entries (id, tin_id, tenant_id, entry_date, kind, amount, description) VALUES (?, ?, ?, ?, 'income', 5000, 'Paycheck')`,         args: [randomUUID(), budgetId, DEMO_TENANT_ID, thisMonth(1)] },
			{ sql: `INSERT INTO petro_tin_entries (id, tin_id, tenant_id, entry_date, kind, amount, description) VALUES (?, ?, ?, ?, 'income', 1500, 'Business income')`,   args: [randomUUID(), budgetId, DEMO_TENANT_ID, thisMonth(3)] },
			{ sql: `INSERT INTO petro_tin_entries (id, tin_id, tenant_id, entry_date, kind, amount, description) VALUES (?, ?, ?, ?, 'expense', 1000, 'Rent')`,             args: [randomUUID(), budgetId, DEMO_TENANT_ID, thisMonth(2)] },
			{ sql: `INSERT INTO petro_tin_entries (id, tin_id, tenant_id, entry_date, kind, amount, description) VALUES (?, ?, ?, ?, 'expense', 1500, 'Crypto placeholder')`, args: [randomUUID(), budgetId, DEMO_TENANT_ID, thisMonth(5)] },
			{ sql: `INSERT INTO petro_tin_entries (id, tin_id, tenant_id, entry_date, kind, amount, description) VALUES (?, ?, ?, ?, 'income', 1500, 'Monthly revenue')`,   args: [randomUUID(), bizId, DEMO_TENANT_ID, thisMonth(3)] },
			{ sql: `INSERT INTO petro_tin_entries (id, tin_id, tenant_id, entry_date, kind, amount, description) VALUES (?, ?, ?, ?, 'expense', 120, 'Software subscriptions')`, args: [randomUUID(), bizId, DEMO_TENANT_ID, thisMonth(4)] },
			{ sql: `INSERT INTO petro_tin_entries (id, tin_id, tenant_id, entry_date, kind, amount, description) VALUES (?, ?, ?, ?, 'expense', 45, 'Domain & hosting')`,   args: [randomUUID(), bizId, DEMO_TENANT_ID, thisMonth(4)] },
		];
		await db.batch(entryStmts).catch(() => {});
	}

	// ── Phase 5: Community Trust Demo (fire and forget — tables may not exist yet) ─
	// Seeds wallet checker demo data. Activated once migrations/20260613_community_flags.sql runs.
	// Trust badge demo: ADDR_ETH (Ethereum Main) — claimed business, mixed reviews
	// Fraud demo:       ADDR_SCAM_DEMO           — confirmed flag, all-bad reviews
	void (async () => {
		try {
			await db.batch([
				// Create tables if they don't exist yet (idempotent — migration will confirm later)
				{ sql: `CREATE TABLE IF NOT EXISTS wallet_claims (id TEXT PRIMARY KEY DEFAULT (lower(replace(gen_random_uuid()::text,'-',''))), tenant_id TEXT NOT NULL, address TEXT NOT NULL, claimed_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')), UNIQUE(address))`, args: [] },
				{ sql: `CREATE TABLE IF NOT EXISTS address_reviews (id TEXT PRIMARY KEY DEFAULT (lower(replace(gen_random_uuid()::text,'-',''))), tenant_id TEXT NOT NULL, address TEXT NOT NULL, verdict TEXT NOT NULL CHECK (verdict IN ('completed','not_received','suspected_fraud')), reviewed_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')), UNIQUE(tenant_id, address))`, args: [] },
				{ sql: `CREATE TABLE IF NOT EXISTS community_wallet_flags (id TEXT PRIMARY KEY DEFAULT (lower(replace(gen_random_uuid()::text,'-',''))), tenant_id TEXT, address TEXT NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0, goplus_flagged INTEGER, goplus_flags TEXT, reported_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')), validated_at TEXT, UNIQUE(address))`, args: [] },
			]);

			await db.batch([
				// ── Trust badge: Ethereum Main wallet claimed by demo tenant ──────────────
				{ sql: `INSERT INTO wallet_claims (tenant_id, address, claimed_at) VALUES (?, ?, ?)
ON CONFLICT DO NOTHING`,
				  args: [DEMO_TENANT_ID, ADDR_ETH, '2026-01-15T10:00:00.000Z'] },
				// 4 completed reviews + 1 not_received from other demo reviewers
				{ sql: `INSERT INTO address_reviews (tenant_id, address, verdict, reviewed_at) VALUES (?, ?, 'completed', ?)
ON CONFLICT (tenant_id, address) DO UPDATE SET verdict = excluded.verdict, reviewed_at = excluded.reviewed_at`,     args: ['demo-reviewer-001', ADDR_ETH, '2026-02-03T14:22:00.000Z'] },
				{ sql: `INSERT INTO address_reviews (tenant_id, address, verdict, reviewed_at) VALUES (?, ?, 'completed', ?)
ON CONFLICT (tenant_id, address) DO UPDATE SET verdict = excluded.verdict, reviewed_at = excluded.reviewed_at`,     args: ['demo-reviewer-002', ADDR_ETH, '2026-03-11T09:15:00.000Z'] },
				{ sql: `INSERT INTO address_reviews (tenant_id, address, verdict, reviewed_at) VALUES (?, ?, 'completed', ?)
ON CONFLICT (tenant_id, address) DO UPDATE SET verdict = excluded.verdict, reviewed_at = excluded.reviewed_at`,     args: ['demo-reviewer-003', ADDR_ETH, '2026-04-07T16:44:00.000Z'] },
				{ sql: `INSERT INTO address_reviews (tenant_id, address, verdict, reviewed_at) VALUES (?, ?, 'completed', ?)
ON CONFLICT (tenant_id, address) DO UPDATE SET verdict = excluded.verdict, reviewed_at = excluded.reviewed_at`,     args: ['demo-reviewer-004', ADDR_ETH, '2026-05-20T11:30:00.000Z'] },
				{ sql: `INSERT INTO address_reviews (tenant_id, address, verdict, reviewed_at) VALUES (?, ?, 'not_received', ?)
ON CONFLICT (tenant_id, address) DO UPDATE SET verdict = excluded.verdict, reviewed_at = excluded.reviewed_at`,  args: ['demo-reviewer-005', ADDR_ETH, '2026-06-01T08:05:00.000Z'] },

				// ── Fraud flag: scam address — confirmed, all suspected_fraud reviews ─────
				{ sql: `INSERT INTO community_wallet_flags (tenant_id, address, confirmed, goplus_flagged, goplus_flags, reported_at, validated_at) VALUES (?, ?, 1, 1, ?, ?, ?)
ON CONFLICT DO NOTHING`,
				  args: ['demo-reviewer-006', ADDR_SCAM_DEMO, JSON.stringify(['blacklist_doubt','phishing_activities']), '2026-04-02T13:00:00.000Z', '2026-04-02T13:00:41.000Z'] },
				{ sql: `INSERT INTO address_reviews (tenant_id, address, verdict, reviewed_at) VALUES (?, ?, 'suspected_fraud', ?)
ON CONFLICT (tenant_id, address) DO UPDATE SET verdict = excluded.verdict, reviewed_at = excluded.reviewed_at`, args: ['demo-reviewer-006', ADDR_SCAM_DEMO, '2026-04-02T13:05:00.000Z'] },
				{ sql: `INSERT INTO address_reviews (tenant_id, address, verdict, reviewed_at) VALUES (?, ?, 'suspected_fraud', ?)
ON CONFLICT (tenant_id, address) DO UPDATE SET verdict = excluded.verdict, reviewed_at = excluded.reviewed_at`, args: ['demo-reviewer-007', ADDR_SCAM_DEMO, '2026-04-03T09:22:00.000Z'] },
				{ sql: `INSERT INTO address_reviews (tenant_id, address, verdict, reviewed_at) VALUES (?, ?, 'suspected_fraud', ?)
ON CONFLICT (tenant_id, address) DO UPDATE SET verdict = excluded.verdict, reviewed_at = excluded.reviewed_at`, args: ['demo-reviewer-008', ADDR_SCAM_DEMO, '2026-04-05T17:11:00.000Z'] },
			]);
		} catch {
			// Tables don't exist yet — silently skip. Will seed correctly after migration runs.
		}
	})();

	// ── Seed Verify (vendor) sample destinations for demo tenant ────────────
	// Mirrors the wallet-watcher demo: a populated /dashboard/verify in demo mode.
	// A claimed BTC address (it passed the satoshi test), a Stripe payment link, plus one unproven ETH
	// address to show the "prove it" step. Self-contained (own DELETE), fire-and-forget.
	const VD_PROVEN_AT = '2026-05-01 12:00:00';
	const VD_TESTED_AT = '2026-09-14 09:30:00';
	const VD_STRIPE = 'https://buy.stripe.com/demo_vendor_checkout';
	const VD_ETH = '0x9a000000000000000000000000000000000000a9';
	await db.batch([
		{ sql: `CREATE TABLE IF NOT EXISTS verify_destinations (
			id TEXT NOT NULL PRIMARY KEY, tenant_id TEXT NOT NULL, kind TEXT NOT NULL, rail TEXT NOT NULL,
			value TEXT NOT NULL, label TEXT, proof_method TEXT NOT NULL DEFAULT 'none',
			proof_status TEXT NOT NULL DEFAULT 'unproven', proof_domain TEXT,
			registered_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')),
			proven_at TEXT,
			created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')),
			updated_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')))`, args: [] },
		{ sql: `ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS last_tested_at TEXT`, args: [] },
		{ sql: `DELETE FROM verify_destinations WHERE tenant_id = ?`, args: [DEMO_TENANT_ID] },
	]).catch(() => {});
	await db.batch([
		{ sql: `INSERT INTO verify_destinations (id, tenant_id, kind, rail, value, label, proof_method, proof_status, proven_at, last_tested_at)
			VALUES (?, ?, 'address', 'bitcoin', ?, 'Storefront BTC', 'micro_deposit', 'proven', ?, ?)`,
			args: [randomUUID(), DEMO_TENANT_ID, ADDR_BTC, VD_PROVEN_AT, VD_TESTED_AT] },
		// QR/payment-link destinations aren't domain-proven in the live product (proof is
		// address-only); its value is confirmed by scanning it in "Verify a sign". Seed it
		// unproven so the demo matches reality — no "Verified" badge it couldn't really earn.
		{ sql: `INSERT INTO verify_destinations (id, tenant_id, kind, rail, value, label, proof_method, proof_status)
			VALUES (?, ?, 'qr', 'url', ?, 'Stripe checkout (card)', 'none', 'unproven')`,
			args: [randomUUID(), DEMO_TENANT_ID, VD_STRIPE] },
		{ sql: `INSERT INTO verify_destinations (id, tenant_id, kind, rail, value, label, proof_method, proof_status)
			VALUES (?, ?, 'address', 'ethereum', ?, 'Online ETH wallet', 'none', 'unproven')`,
			args: [randomUUID(), DEMO_TENANT_ID, VD_ETH] },
	]).catch(() => {});

	const lang = (request.headers.get('referer') ?? '').includes('/es') ? 'es' : 'en';
	const langCookie = `almstins-demo-lang=${lang}; Path=/; SameSite=Lax; Max-Age=3600`;

	// Respect ?next= (e.g. the Verify demo link): same-origin paths only. A PetroTins `next`
	// only while PetroTins is public; while it is owner-only a demo visitor never lands there.
	const next = safeNextPath(url.searchParams.get('next'));
	const destination = next && (PETRO_TINS_PUBLIC || !isPetroTinsPath(next)) ? next : '/dashboard/vault';

	const headers = new Headers();
	headers.append('Location', destination);
	headers.append('Set-Cookie', demoCookieSet());
	headers.append('Set-Cookie', langCookie);
	return new Response(null, { status: 302, headers });
};
