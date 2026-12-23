/**
 * The demo's address book (plan approved by Donnie, Dec 17, 2026: "Build as recommended").
 *
 * Without it the demo's Addresses page was nearly empty: the demo had wallets and exchange records
 * but no transactions to or from anyone else, so there was nobody to name, nothing unnamed and no
 * Danger zone. This file holds the sample data the demo start writes (src/pages/api/demo/start.ts)
 * and the sample wallet checks the demo reads instead of the chain.
 *
 * Every address here is made up with an obvious repeated pattern, so no real person's address is
 * ever shown; the names are roles, never a person's name (as the demo's "Me" and "Spouse").
 * The amounts are small USDC transfers at $1, so they add no gain or loss anywhere. The Bitcoin
 * wallet's two receives (DEMO_BITCOIN_RECEIVES) are bought coins arriving, never sold.
 *
 * Pure: no database access. The demo start runs the statements; the warnings and approvals
 * readers ask for the sample state of a demo wallet.
 */

import { APPROVAL_CHAINS, type ApprovalChain } from './chains';
import { approvalCheckerUrl, revokeCashUrl } from './approvals/links';
import type { ApprovalsReport, StandingApproval } from './approvals/types';
import type { ImportTxRow } from './importRows';
import type { ApprovalFact, ApprovalToCancel, DelegationFact, PerChain, RiskState } from './walletRisks/rules';

type Stmt = { sql: string; args: (string | number | null)[] };

/** The demo's own wallets. */
export const DEMO_WALLET_ADDRESSES = {
	btc: 'bc1qbtcdemo0wallet000000000000000000000000',
	eth: '0xe1000000000000000000000000000000000000e1',
	pol: '0xde000000000000000000000000000000000000de',
	avax: '0xab000000000000000000000000000000000000ab',
} as const;

const pattern = (head: string, fill: string, tail: string) => `0x${head}${fill.repeat(32)}${tail}`;

/** The people and places in the demo's history. */
export const DEMO_ADDRESSES = {
	landlord: pattern('1a7d', '1', 'c4f2'),
	/** Same first and last four characters as the landlord's: the Danger zone's look-alike. */
	lookalike: pattern('1a7d', '9', 'c4f2'),
	client: pattern('c11e', '2', '7e01'),
	sister: pattern('515e', '3', '9a21'),
	shop: pattern('5b0b', '4', 'd3e8'),
	sender: pattern('f00d', '5', '6b2c'),
	coinbaseDeposit: pattern('cb00', '6', 'de90'),
	quarantined: pattern('bad0', '7', 'a1f0'),
	doNotSend: pattern('c105', '8', 'ed00'),
	/** The app the Polygon wallet once approved, unused for over a year. */
	oldApp: pattern('a99e', 'c', '01d1'),
} as const;

/** The made-up Bitcoin address that paid into the cold storage wallet, in the same repeated pattern. */
export const DEMO_BITCOIN_SENDER = `bc1qc01d${'e'.repeat(30)}5a7f`;

/** Tables the demo start clears for the demo account before writing this, beyond its own list. */
export const DEMO_ADDRESS_BOOK_TABLES = ['transaction_annotations', 'address_labels', 'address_quarantine'] as const;

/** USDC on Polygon (its real token contract): the token the sample approval is for. */
const POLYGON_USDC = '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359';

interface SampleTransfer {
	wallet: 'eth' | 'pol';
	at: string;
	direction: 'in' | 'out';
	counterparty: string;
	usdc: number;
	note?: string;
	category?: string;
}

const A = DEMO_ADDRESSES;
export const DEMO_TRANSFERS: readonly SampleTransfer[] = [
	{ wallet: 'eth', at: '2026-08-01T09:00:00Z', direction: 'out', counterparty: A.landlord, usdc: 450, note: 'Rent, August' },
	{ wallet: 'eth', at: '2026-09-01T09:00:00Z', direction: 'out', counterparty: A.landlord, usdc: 450, note: 'Rent, September' },
	{ wallet: 'eth', at: '2026-10-01T09:00:00Z', direction: 'out', counterparty: A.landlord, usdc: 450, note: 'Rent, October' },
	{ wallet: 'eth', at: '2026-11-01T09:00:00Z', direction: 'out', counterparty: A.landlord, usdc: 450, note: 'Rent, November' },
	{ wallet: 'eth', at: '2026-12-01T09:00:00Z', direction: 'out', counterparty: A.landlord, usdc: 450, note: 'Rent, December' },
	// Zero-value transfers from the look-alike, hours after a rent payment: how address poisoning works.
	{ wallet: 'eth', at: '2026-11-01T14:12:00Z', direction: 'in', counterparty: A.lookalike, usdc: 0 },
	{ wallet: 'eth', at: '2026-12-01T13:47:00Z', direction: 'in', counterparty: A.lookalike, usdc: 0 },
	{ wallet: 'eth', at: '2026-09-20T18:30:00Z', direction: 'out', counterparty: A.sister, usdc: 75, note: 'Birthday gift' },
	{ wallet: 'eth', at: '2026-10-15T16:05:00Z', direction: 'out', counterparty: A.coinbaseDeposit, usdc: 200, note: 'To my Coinbase account' },
	{ wallet: 'eth', at: '2026-11-22T12:40:00Z', direction: 'out', counterparty: A.shop, usdc: 38 },
	{ wallet: 'pol', at: '2026-09-05T15:00:00Z', direction: 'in', counterparty: A.client, usdc: 600, category: 'income', note: 'Invoice 14' },
	{ wallet: 'pol', at: '2026-11-05T15:00:00Z', direction: 'in', counterparty: A.client, usdc: 600, category: 'income', note: 'Invoice 15' },
	{ wallet: 'pol', at: '2026-10-28T20:15:00Z', direction: 'in', counterparty: A.sender, usdc: 25 },
	{ wallet: 'pol', at: '2025-06-10T11:00:00Z', direction: 'out', counterparty: A.doNotSend, usdc: 40 },
];

interface SampleLabel {
	key: string;
	address: string;
	label: string;
	category: string;
	chain: string;
	notes: string | null;
	createdAt: string;
	doNotSend?: boolean;
}

export const DEMO_LABELS: readonly SampleLabel[] = [
	{ key: 'landlord', address: A.landlord, label: 'Landlord', category: 'counterparty', chain: 'ethereum', notes: 'Rent is due on the 1st.', createdAt: '2026-07-28T10:00:00Z' },
	{ key: 'client', address: A.client, label: 'Freelance client', category: 'counterparty', chain: 'polygon', notes: null, createdAt: '2026-09-05T16:00:00Z' },
	{ key: 'sister', address: A.sister, label: 'Sister', category: 'counterparty', chain: 'ethereum', notes: null, createdAt: '2026-09-20T18:00:00Z' },
	{ key: 'coinbase', address: A.coinbaseDeposit, label: 'Coinbase deposit', category: 'exchange', chain: 'ethereum', notes: null, createdAt: '2026-10-15T16:00:00Z' },
	{ key: 'closed', address: A.doNotSend, label: 'Old deposit address (closed)', category: 'counterparty', chain: 'polygon', notes: 'The account was closed. Coins sent here are lost.', createdAt: '2025-06-10T11:30:00Z', doNotSend: true },
];

/**
 * The Bitcoin cold storage wallet's history: two receives that add up to its 0.001 BTC balance.
 * Receives only: the wallet's sample key check (demoRiskState) says nothing was ever spent from
 * it, and a send would put its public key on the chain. The first is on the wallet's first-use
 * date there, valued at $59,000 a coin; the second on the day of the demo's BTC buy, at the
 * demo's own price for that day ($28,500). Nothing is sold, so they add no gain or loss.
 */
export const DEMO_BITCOIN_RECEIVES: readonly { at: string; btc: number; usd: number }[] = [
	{ at: '2021-03-14T16:40:00Z', btc: 0.0004, usd: 23.6 },
	{ at: '2021-06-15T14:22:00Z', btc: 0.0006, usd: 17.1 },
];

/**
 * The Bitcoin wallet's rows, as a Bitcoin sync stores them (src/lib/sync/syncBtcAddress.ts): kind
 * receive, in BTC, valued in USD. The demo start stores them with source 'bitcoin' and the
 * wallet's id, so the history keys them on the wallet (refOfImportRow); without them the wallet
 * read "Not in your history". The sender is saved by demoBitcoinCounterpartyStatements.
 */
export function demoBitcoinRows(): ImportTxRow[] {
	return DEMO_BITCOIN_RECEIVES.map((r, i) => {
		const n = String(i + 1).padStart(2, '0');
		return {
			id: `demo-itx-btc-rcv-${n}`,
			timestampUtc: r.at,
			description: `receive from ${DEMO_BITCOIN_SENDER.slice(0, 12)}…`,
			currency: 'BTC',
			amount: r.btc,
			nativeCurrency: 'USD',
			nativeUsd: r.usd,
			kind: 'receive',
			txHash: `${'b'.repeat(56)}${n.padStart(8, '0')}`,
			direction: 'in',
			assetSymbol: 'BTC',
			rowHash: `demo-rh-btc-rcv-${n}`,
			createdAt: r.at,
		};
	});
}

/**
 * Saves the sender on the Bitcoin rows, so the address book can say who paid the wallet. The shared
 * writer (src/lib/importRows.ts) saves a counterparty only for rows filed under an exchange
 * account, as a Bitcoin sync's are; the demo files them under the wallet alone, so an account
 * of its own does not show up on Year Summary and Annual Records. Run after the rows are stored.
 */
export function demoBitcoinCounterpartyStatements(tenantId: string, walletId: string): { sql: string; args: string[] }[] {
	return demoBitcoinRows().map((r) => ({
		sql: `UPDATE import_transactions SET counterparty_address = ?
		      WHERE tenant_id = ? AND source = 'bitcoin' AND wallet_id = ? AND row_hash = ? AND counterparty_address IS NULL`,
		args: [DEMO_BITCOIN_SENDER, tenantId, walletId, r.rowHash],
	}));
}

/** The address quarantined as if by the visitor. */
export const DEMO_QUARANTINE = {
	address: A.quarantined,
	createdAt: '2026-10-03T08:20:00Z',
	reason: 'scam',
	note: 'Offered free tokens if I connected my wallet.',
} as const;

const hashOf = (n: number) => `0x${'d'.repeat(56)}${n.toString(16).padStart(8, '0')}`;

/**
 * Everything the demo start writes for the address book: the transfers on the Ethereum and Polygon
 * wallets (as a synced wallet's history is stored), their notes, the saved names and the
 * quarantine. The caller clears DEMO_ADDRESS_BOOK_TABLES (and transactions) first.
 */
export function demoAddressBookStatements(tenantId: string, walletIds: { eth: string; pol: string }): Stmt[] {
	const out: Stmt[] = [];
	DEMO_TRANSFERS.forEach((t, i) => {
		const id = `demo-tx-ab-${String(i + 1).padStart(2, '0')}`;
		const wallet = DEMO_WALLET_ADDRESSES[t.wallet];
		const [from, to] = t.direction === 'out' ? [wallet, t.counterparty] : [t.counterparty, wallet];
		out.push({
			sql: `INSERT INTO transactions (id, tenant_id, wallet_id, chain, hash, timestamp, from_address, to_address, value,
			        token_symbol, token_decimals, tx_type, status, usd_value, is_duplicate)
			      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'USDC', 6, ?, 'success', ?, 0)`,
			args: [
				id, tenantId, walletIds[t.wallet], t.wallet === 'eth' ? 'ethereum' : 'polygon', hashOf(i + 1), t.at,
				from, to, String(Math.round(t.usdc * 1_000_000)), t.direction === 'out' ? 'token_out' : 'token_in', t.usdc,
			],
		});
		if (t.note || t.category) {
			out.push({
				sql: `INSERT INTO transaction_annotations (id, tenant_id, transaction_id, note, category) VALUES (?, ?, ?, ?, ?)`,
				args: [`demo-ann-ab-${String(i + 1).padStart(2, '0')}`, tenantId, id, t.note ?? null, t.category ?? null],
			});
		}
	});
	for (const l of DEMO_LABELS) {
		out.push({
			sql: `INSERT INTO address_labels (id, tenant_id, address, label, source, category, chain, notes, created_at, do_not_send)
			      VALUES (?, ?, ?, ?, 'user', ?, ?, ?, ?, ?)`,
			args: [`demo-label-${l.key}`, tenantId, l.address, l.label, l.category, l.chain, l.notes, l.createdAt, l.doNotSend ? 1 : 0],
		});
	}
	out.push({
		sql: `INSERT INTO address_quarantine (tenant_id, address, created_at, reason, note) VALUES (?, ?, ?, ?, ?)`,
		args: [tenantId, DEMO_QUARANTINE.address, DEMO_QUARANTINE.createdAt, DEMO_QUARANTINE.reason, DEMO_QUARANTINE.note],
	});
	return out;
}

/** When the demo's sample checks ran: a few hours ago, on the hour, so the page reads as current. */
export function demoCheckedAt(now: Date = new Date()): string {
	const d = new Date(now.getTime() - 3 * 60 * 60 * 1000);
	d.setUTCMinutes(0, 0, 0);
	return d.toISOString();
}

/** The one approval to cancel on Polygon DeFi, as the warning keeps it; the same as in demoApprovalsReport. */
const DEMO_POLYGON_APPROVAL: ApprovalToCancel = {
	id: `polygon:token:${POLYGON_USDC}:${DEMO_ADDRESSES.oldApp}`,
	kind: 'token',
	token: 'USDC',
	tokenId: null,
	contract: DEMO_ADDRESSES.oldApp,
	name: null,
	all: true,
	amount: null,
	inactiveMonths: 16,
	givenAt: '2025-07-30T19:21:00Z',
};

const isDemoPolygon = (address: string) => address.toLowerCase() === DEMO_WALLET_ADDRESSES.pol;
const DEMO_EVM_WALLETS: ReadonlySet<string> = new Set([DEMO_WALLET_ADDRESSES.eth, DEMO_WALLET_ADDRESSES.pol, DEMO_WALLET_ADDRESSES.avax]);

/**
 * The stored check results a demo wallet reads, in place of a check of the chain (the demo's
 * addresses are made up, and the scheduled check skips the demo). Polygon DeFi has one approval
 * to cancel first (amber); the others were checked and have no warning, which the page still
 * says is not an all-clear. Null for any other wallet: one a visitor added to the demo is real,
 * and gets no made-up result.
 */
export function demoRiskState(address: string, now: Date = new Date()): RiskState | null {
	const at = demoCheckedAt(now);
	if (address.toLowerCase() === DEMO_WALLET_ADDRESSES.btc) {
		return {
			delegations: {}, delegationsAt: null, approvals: {}, approvalsAt: null,
			key: { at, spent: false, balanceSats: 100_000 },
			firstUsedAt: '2021-03-14T00:00:00Z',
			browser: null,
			told: [],
		};
	}
	if (!DEMO_EVM_WALLETS.has(address.toLowerCase())) return null;
	const delegations: PerChain<DelegationFact> = {};
	const approvals: PerChain<ApprovalFact> = {};
	for (const chain of APPROVAL_CHAINS) {
		delegations[chain] = { at, contract: null, name: null, flagged: false, checked: true };
		const sample = isDemoPolygon(address) && chain === 'polygon';
		approvals[chain] = { at, complete: true, flagged: [], revokeFirst: sample ? 1 : 0, toCancel: sample ? [DEMO_POLYGON_APPROVAL] : [] };
	}
	return { delegations, delegationsAt: at, approvals, approvalsAt: at, key: null, firstUsedAt: null, browser: null, told: [] };
}

/** The Approvals section's report for one of the demo's own wallets, matching demoRiskState; null for any other. */
export function demoApprovalsReport(walletId: string, address: string, now: Date = new Date()): ApprovalsReport | null {
	if (!DEMO_EVM_WALLETS.has(address.toLowerCase())) return null;
	const at = demoCheckedAt(now);
	const approvals: StandingApproval[] = isDemoPolygon(address)
		? [{
			id: `polygon:token:${POLYGON_USDC}:${DEMO_ADDRESSES.oldApp}`,
			chain: 'polygon',
			chainId: 137,
			kind: 'token',
			token: { address: POLYGON_USDC, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
			tokenId: null,
			spender: { address: DEMO_ADDRESSES.oldApp, name: null, nameSource: null, lastActiveAt: '2025-08-02T00:00:00Z', lastActiveRead: true, checker: { hits: [], complete: true, goplus: true } },
			amountRaw: null,
			amountText: null,
			unlimited: true,
			expiresAt: null,
			givenAt: '2025-07-30T19:21:00Z',
			givenTx: null,
			group: 'revoke_first',
			reasons: [{ code: 'unlimited' }, { code: 'inactive', months: 16 }],
			links: { revoke: revokeCashUrl('polygon', address), checker: approvalCheckerUrl('polygon') },
		}]
		: [];
	const chains = APPROVAL_CHAINS.map((chain: ApprovalChain) => ({
		chain, status: 'read' as const, revoke: revokeCashUrl(chain, address), checker: approvalCheckerUrl(chain), delegation: 'read' as const,
	}));
	return {
		ok: true,
		walletId,
		checkedAt: at,
		complete: true,
		chains,
		approvals,
		delegations: [],
		counts: { total: approvals.length, revokeFirst: approvals.length, stillARisk: 0, unknown: 0 },
	};
}
