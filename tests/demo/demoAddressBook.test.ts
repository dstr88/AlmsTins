import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
	DEMO_ADDRESSES,
	DEMO_BITCOIN_RECEIVES,
	DEMO_BITCOIN_SENDER,
	DEMO_LABELS,
	DEMO_QUARANTINE,
	DEMO_TRANSFERS,
	DEMO_WALLET_ADDRESSES,
	demoAddressBookStatements,
	demoApprovalsReport,
	demoBitcoinCounterpartyStatements,
	demoBitcoinRows,
	demoRiskState,
} from '../../src/lib/demoAddressBook';
import { mapImportRow, mapOnchainRow } from '../../src/lib/historyRows';
import { loadAddressDirectory } from '../../src/lib/addressLabels/server/addressDirectory';
import { transferFromHistoryRow } from '../../src/lib/poisoningFlags';
import { buildQuarantine } from '../../src/lib/quarantine';
import { mostDangerousFirst } from '../../src/lib/quarantineEntry';
import { isLookalike, type PoisonTransfer } from '../../src/lib/addressPoisoning';
import { buildAddressBook, EMPTY_DIRECTORY } from '../../src/lib/addressLabels/directory';
import { risksOf, toCancelOf, viewOf } from '../../src/lib/walletRisks/rules';
import { refOfImportRow } from '../../src/lib/tax/walletOfRow';

/** The demo's address book (plan approved by Donnie, Dec 17, 2026). */

vi.mock('../../src/lib/db', () => ({ db: { execute: async () => ({ rows: [] }), batch: async () => [] } }));

const read = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');
const NOW = new Date('2026-12-17T15:20:00Z');
const VISITOR = `0x${'4f2a9c'.repeat(6)}0b3e`;

/** The transfers as the history reads them back from the rows the demo start writes. */
function demoTransfers(): PoisonTransfer[] {
	const stmts = demoAddressBookStatements('demo', { eth: 'w-eth', pol: 'w-pol' }).filter((s) => s.sql.includes('INSERT INTO transactions'));
	return stmts
		.map((s) => {
			const [id, , walletId, chain, hash, timestamp, from, to, value, txType, usd] = s.args;
			return mapOnchainRow({
				id, wallet_id: walletId, chain, hash, timestamp, from_address: from, to_address: to, value,
				token_symbol: 'USDC', token_decimals: 6, tx_type: txType, status: 'success', usd_value: usd,
				wallet_address: walletId === 'w-eth' ? DEMO_WALLET_ADDRESSES.eth : DEMO_WALLET_ADDRESSES.pol,
			});
		})
		.map(transferFromHistoryRow)
		.filter((t): t is PoisonTransfer => t !== null);
}

describe('the demo address book data', () => {
	it('uses only made-up addresses with an obvious repeated pattern', () => {
		for (const address of Object.values(DEMO_ADDRESSES)) expect(address).toMatch(/^0x[0-9a-f]{4}([0-9a-f])\1{31}[0-9a-f]{4}$/);
	});

	it('names roles, never a person', () => {
		expect(DEMO_LABELS.map((l) => l.label)).toEqual(['Landlord', 'Freelance client', 'Sister', 'Coinbase deposit', 'Old deposit address (closed)']);
	});

	it('writes only to the demo account', () => {
		const stmts = demoAddressBookStatements('demo-tenant', { eth: 'w-eth', pol: 'w-pol' });
		expect(stmts.length).toBeGreaterThan(DEMO_TRANSFERS.length);
		for (const s of stmts) expect(s.args).toContain('demo-tenant');
	});

	it('reads back as transfers with the right side and amount', () => {
		const transfers = demoTransfers();
		expect(transfers).toHaveLength(DEMO_TRANSFERS.length);
		const rent = transfers.filter((t) => t.counterparty === DEMO_ADDRESSES.landlord);
		expect(rent).toHaveLength(5);
		expect(rent.every((t) => t.direction === 'out' && t.amount === 450)).toBe(true);
		expect(transfers.filter((t) => t.counterparty === DEMO_ADDRESSES.client).every((t) => t.direction === 'in')).toBe(true);
	});
});

describe('the demo Danger zone', () => {
	const book = DEMO_LABELS.map((l) => ({ address: l.address, label: l.label, source: 'user' }));
	const own = Object.values(DEMO_WALLET_ADDRESSES);
	const marks = [{ address: DEMO_QUARANTINE.address, createdAt: DEMO_QUARANTINE.createdAt, reason: DEMO_QUARANTINE.reason, note: DEMO_QUARANTINE.note, saved: null }];

	it("has a look-alike of the landlord's address, first", () => {
		expect(isLookalike(DEMO_ADDRESSES.lookalike, DEMO_ADDRESSES.landlord)).toBe(true);
		const list = mostDangerousFirst(buildQuarantine(demoTransfers(), book, own, marks as never));
		expect(list[0]).toMatchObject({ address: DEMO_ADDRESSES.lookalike, signal: 'both', imitates: { label: 'Landlord' } });
		expect(list.find((e) => e.address === DEMO_QUARANTINE.address)?.byUser).toBe(true);
		expect(list).toHaveLength(2);
	});

	it('puts the look-alike, the quarantined address and the "Do not send" mark there, and the people above it', () => {
		const quarantine = buildQuarantine(demoTransfers(), book, own, marks as never);
		const labels = DEMO_LABELS.map((l) => ({
			id: l.key, address: l.address, label: l.label, source: 'user', category: l.category, chain: l.chain,
			notes: l.notes, phone_number: null, created_at: l.createdAt, do_not_send: !!l.doNotSend,
		}));
		const s = buildAddressBook({ labels, quarantine, data: EMPTY_DIRECTORY });
		expect(s.danger.map((e) => e.address)).toEqual([DEMO_ADDRESSES.lookalike, DEMO_QUARANTINE.address, DEMO_ADDRESSES.doNotSend]);
		expect(s.wallets.map((e) => e.name)).toEqual(expect.arrayContaining(['Landlord', 'Freelance client', 'Sister']));
		expect(s.exchanges.flatMap((g) => g.addresses.map((e) => e.address))).toEqual([DEMO_ADDRESSES.coinbaseDeposit]);
	});
});

describe('the demo wallet warnings', () => {
	it('show one amber approval on Polygon DeFi and no red anywhere', () => {
		const pol = demoRiskState(DEMO_WALLET_ADDRESSES.pol, NOW)!;
		const [amber, ...rest] = risksOf(DEMO_WALLET_ADDRESSES.pol, pol);
		expect(rest).toEqual([]);
		expect(amber).toMatchObject({ key: 'revoke_first', level: 'amber', code: 'revoke_first', chains: ['polygon'], count: 1 });
		// The warning names the same approval the Approvals section lists.
		const report = demoApprovalsReport('w', DEMO_WALLET_ADDRESSES.pol, NOW)!;
		expect(amber.code === 'revoke_first' && amber.items).toEqual([{ ...toCancelOf(report.approvals[0]), chain: 'polygon' }]);
		for (const address of [DEMO_WALLET_ADDRESSES.eth, DEMO_WALLET_ADDRESSES.avax, DEMO_WALLET_ADDRESSES.btc]) {
			const state = demoRiskState(address, NOW)!;
			expect(risksOf(address, state)).toEqual([]);
			const view = viewOf({ id: 'w', address, label: null }, state, 50);
			expect(view.checkedAt).toBe('2026-12-17T12:00:00.000Z');
			expect(view.unfinished).toEqual([]);
			expect(view.browser).toBeNull();
		}
	});

	it('are never made up for a wallet a visitor added', () => {
		expect(demoRiskState(VISITOR, NOW)).toBeNull();
		expect(demoApprovalsReport('w', VISITOR, NOW)).toBeNull();
	});

	it("match the Approvals section's report", () => {
		const pol = demoApprovalsReport('w-pol', DEMO_WALLET_ADDRESSES.pol, NOW)!;
		expect(pol.counts).toEqual({ total: 1, revokeFirst: 1, stillARisk: 0, unknown: 0 });
		expect(pol.approvals[0]).toMatchObject({ chain: 'polygon', group: 'revoke_first', unlimited: true, spender: { address: DEMO_ADDRESSES.oldApp } });
		expect(pol.chains.every((c) => c.status === 'read')).toBe(true);
		expect(demoApprovalsReport('w-eth', DEMO_WALLET_ADDRESSES.eth, NOW)!.approvals).toEqual([]);
	});

	it('are read in place of the stored checks only for the demo account, and the approvals route uses them', () => {
		expect(read('src/lib/walletRisks/server/views.ts')).toMatch(/demo \? demoRiskState\(w\.address\) : states\.get\(w\.id\)/);
		expect(read('src/pages/api/wallets/[id]/approvals.ts')).toMatch(/tenantId === DEMO_TENANT_ID\) \{\s+const sample = demoApprovalsReport\(walletId, address\);/);
	});
});

describe('the demo Bitcoin wallet', () => {
	/** The rows as the history reads them back from import_transactions, stored as the demo start stores them. */
	const historyRows = () => {
		const sender = new Map(demoBitcoinCounterpartyStatements('demo', 'w-btc').map((s) => [s.args[3], s.args[0]]));
		return demoBitcoinRows().map((r) =>
			mapImportRow({
				id: r.id, source: 'bitcoin', account_id: null, wallet_id: 'w-btc', timestamp_utc: r.timestampUtc,
				description: r.description, currency: r.currency, amount: r.amount, native_currency: r.nativeCurrency,
				native_usd: r.nativeUsd, kind: r.kind, tx_hash: r.txHash, direction: r.direction, asset_symbol: r.assetSymbol,
				counterparty_address: sender.get(r.rowHash) ?? null,
			}),
		);
	};
	const page = {
		wallets: [{ id: 'w-btc', address: DEMO_WALLET_ADDRESSES.btc, label: 'Bitcoin Cold Storage' }],
		labels: [],
		quarantine: [],
		lang: 'en' as const,
	};

	it('is paid from a made-up address, and only receives, adding up to its balance', () => {
		expect(DEMO_BITCOIN_SENDER).toMatch(/^bc1q[0-9a-f]{4}([0-9a-f])\1{29}[0-9a-f]{4}$/);
		const rows = demoBitcoinRows();
		expect(rows.every((r) => r.direction === 'in' && r.kind === 'receive')).toBe(true);
		const updates = demoBitcoinCounterpartyStatements('demo-tenant', 'w-btc');
		expect(updates.map((u) => u.args)).toEqual(rows.map((r) => [DEMO_BITCOIN_SENDER, 'demo-tenant', 'w-btc', r.rowHash]));
		expect(updates.every((u) => /WHERE tenant_id = \? AND source = 'bitcoin' AND wallet_id = \? AND row_hash = \? AND counterparty_address IS NULL/.test(u.sql))).toBe(true);
		expect(rows.reduce((n, r) => n + (r.amount ?? 0), 0)).toBeCloseTo(0.001, 10);
		// Nothing was ever spent from it, which its sample key check says (no exposed-key warning).
		const state = demoRiskState(DEMO_WALLET_ADDRESSES.btc, NOW)!;
		expect(state.key).toMatchObject({ spent: false, balanceSats: 100_000 });
		expect(rows[0].timestampUtc.slice(0, 10)).toBe(state.firstUsedAt!.slice(0, 10));
	});

	it("keys its rows on the wallet, not on an exchange account", () => {
		for (const row of historyRows()) expect(row.ref).toEqual({ kind: 'wallet', walletId: 'w-btc', chain: 'bitcoin' });
		expect(refOfImportRow({ source: 'bitcoin', wallet_id: 'w-btc', account_id: null }).kind).toBe('wallet');
	});

	it('is counted on the Addresses page, with the address that paid it', async () => {
		const data = await loadAddressDirectory('demo', page, { history: Promise.resolve(historyRows()) });
		expect(data.wallets).toEqual([expect.objectContaining({ id: 'w-btc', count: DEMO_BITCOIN_RECEIVES.length, lastAt: '2021-06-15T14:22:00.000Z' })]);
		expect(data.accounts).toEqual([]);
		const s = buildAddressBook({ labels: [], quarantine: [], data });
		expect(s.wallets[0]).toMatchObject({ name: 'Bitcoin Cold Storage', count: 2 });
		expect(s.unnamed).toEqual([expect.objectContaining({ address: DEMO_BITCOIN_SENDER, received: 2, in: ['Bitcoin Cold Storage'] })]);
		expect(s.exchanges).toEqual([]);
	});
});

describe('the demo start', () => {
	const start = read('src/pages/api/demo/start.ts');

	it('clears and writes the address book, and ties the staking rewards to the Avalanche wallet', () => {
		expect(start).toContain('DEMO_ADDRESS_BOOK_TABLES.map');
		expect(start).toContain('demoAddressBookStatements(DEMO_TENANT_ID, { eth: W_ETH, pol: W_POL })');
		expect(start).toMatch(/source: 'avalanche_cchain', batchId: 'demo-batch-avax-staking-0+', accountId: null, walletId: W_AVAX/);
		// 'avalanche' is no import source Almstins knows as a network: the rows showed on live as an
		// exchange called "Avalanche (unassigned)" (Dec 17, 2026). The real Snowtrace import's name is.
		expect(refOfImportRow({ source: 'avalanche_cchain', wallet_id: 'w-avax' })).toEqual({ kind: 'wallet', walletId: 'w-avax', chain: 'avalanche' });
		expect(refOfImportRow({ source: 'avalanche', wallet_id: 'w-avax' }).kind).toBe('account');
		expect(read('src/pages/api/import/snowtrace-sync.ts')).toContain("source: 'avalanche_cchain'");
		expect(start).not.toMatch(/source: 'wallet'/);
		expect(start).toMatch(/source: 'bitcoin', batchId: 'demo-batch-btc-receives-0+', accountId: null, walletId: W_BTC, rows: demoBitcoinRows\(\)/);
		// The sender is saved after Phase 3 stored the rows, not before.
		const phase3 = start.indexOf("importBatches('import-transactions'");
		const fill = start.indexOf('await fillCounterparties(demoBitcoinCounterpartyStatements(DEMO_TENANT_ID, W_BTC))');
		expect(phase3).toBeGreaterThan(0);
		expect(fill).toBeGreaterThan(start.indexOf('\t]);', phase3));
	});

	it('shows a Demo tag beside the brand on a phone, where the banner is hidden', () => {
		expect(read('src/layouts/Layout.astro')).toContain('{isDemo && <span class="brand__demo">{tNav.chrome.demoTag}</span>}');
		expect(read('src/layouts/Layout.css')).toMatch(/@media \(max-width: 720px\) \{\s+\.brand__demo \{ display: inline-block; \}/);
		expect(read('src/components/DemoBanner.css')).toMatch(/@media \(max-width: 720px\)[\s\S]*\.demo-banner \{ display: none; \}/);
	});
});

describe('a change a demo visitor tries to save', () => {
	it('is refused with words the Addresses page shows, not a bare failure', async () => {
		const { DEMO_READ_ONLY_MESSAGE } = await import('../../src/middleware/demoMutations');
		expect(DEMO_READ_ONLY_MESSAGE).toMatch(/shared by every visitor.*Sign up free/);
		expect(read('src/middleware/app.ts')).toContain('message: DEMO_READ_ONLY_MESSAGE');
		expect(read('src/components/dashboard/addressBook/useAddressBook.ts')).toContain("typeof data?.message === 'string' ? data.message : null");
	});
});
