import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The liquidation notice, after Dec 3, 2026. That day two liquidations on the owner's account
 * produced no email: the notice required an alert email (the account had only its sign-in
 * email), it was sent only from the Monday sync, and the row it needed was never written.
 *
 * Pins: the address rule is the one the rest of the app uses (alert email, else sign-in email),
 * for the notice and for the health-factor warning; the notice names each event; only new
 * events of the last 7 days are emailed, and older ones are written silently; an event already
 * in the records is neither written nor announced. No database and no network.
 */

const state = vi.hoisted(() => ({
	calls: [] as Array<{ sql: string; args: unknown[] }>,
	recipients: [] as Array<Record<string, unknown>>,
	recordedHashes: [] as string[],
}));

vi.mock('@/lib/db', () => {
	const execute = async (stmt: { sql: string; args?: unknown[] }) => {
		state.calls.push({ sql: stmt.sql, args: stmt.args ?? [] });
		if (/INSERT INTO import_transactions/.test(stmt.sql)) return { rows: [], rowsAffected: 1 };
		if (/SELECT row_hash FROM import_transactions/.test(stmt.sql)) {
			return { rows: state.recordedHashes.map((row_hash) => ({ row_hash })), rowsAffected: 0 };
		}
		if (/FROM tenant_memberships/.test(stmt.sql)) return { rows: state.recipients, rowsAffected: 0 };
		return { rows: [], rowsAffected: 0 };
	};
	return {
		db: {
			execute,
			batch: async (stmts: Array<{ sql: string; args?: unknown[] }>) => Promise.all(stmts.map(execute)),
		},
	};
});
const mail = vi.hoisted(() => ({ sendMail: vi.fn(async (_m: { to: string; subject: string; text: string }) => undefined) }));
vi.mock('@/lib/email', () => mail);
vi.mock('@/lib/i18n/userLang', () => ({ ensureUserLangColumn: async () => {} }));

import { liquidationRowHash, syncLiquidationsToImportTransactions, NOTIFY_WITHIN_DAYS } from '../../src/lib/aave/syncAaveLiquidations';
import { getLiquidationAlert } from '../../src/i18n/emails/liquidationAlert';
import { ALERT_RECIPIENT_SQL } from '../../src/lib/verifyAlertRecipient';

const ROOT = path.resolve(__dirname, '../..');
const WALLET = '0x00000000000000000000000000000000000000e1';
const NOW = Date.parse('2026-12-04T06:23:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

const liquidation = (txHash: string, timestamp: string, chainId = 137) => ({
	chainId,
	item: {
		__typename: 'UserLiquidationCallTransaction',
		txHash,
		timestamp,
		blockExplorerUrl: `https://explorer.test/tx/${txHash.slice(-4)}`,
		collateral: {
			amount: { amount: { raw: '9630000', value: '0.0963', decimals: 8 }, usd: '8100.00', usdPerToken: '84112.15' },
			reserve: { underlyingToken: { symbol: 'WBTC', address: '0x00000000000000000000000000000000000000c0' } },
		},
		debtRepaid: {
			amount: { amount: { raw: '6500000000', value: '6500', decimals: 6 }, usd: '6500.00' },
			reserve: { underlyingToken: { symbol: 'USDC' } },
		},
	},
});

const TX_NEW = '0x00000000000000000000000000000000000000000000000000000000000000a1';
const TX_OLD = '0x00000000000000000000000000000000000000000000000000000000000000a2';

function answerWith(items: Array<ReturnType<typeof liquidation>>) {
	vi.stubGlobal(
		'fetch',
		vi.fn(async (_url: string, init?: { body?: string }) => {
			const asked = JSON.parse(String(init?.body ?? '{}'))?.variables?.request?.chainId;
			const mine = items.filter((i) => i.chainId === asked).map((i) => i.item);
			return new Response(JSON.stringify({ data: { userTransactionHistory: { items: mine, pageInfo: { next: null } } } }), { status: 200 });
		}),
	);
}

const inserted = () => state.calls.filter((c) => /INSERT INTO import_transactions/.test(c.sql));
const recipientQuery = () => state.calls.find((c) => /FROM tenant_memberships/.test(c.sql));
const sync = () => syncLiquidationsToImportTransactions('tenant-a', WALLET, { now: () => NOW });

beforeEach(() => {
	state.calls = [];
	state.recordedHashes = [];
	state.recipients = [{ alert_email: 'owner@example.test', lang: 'en' }];
	mail.sendMail.mockClear();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('who the notice reaches', () => {
	it('selects the alert email, else the sign-in email, and never requires alert_email alone', async () => {
		answerWith([liquidation(TX_NEW, new Date(NOW - DAY).toISOString())]);
		await sync();
		const q = recipientQuery()!;
		expect(q.sql).toContain(ALERT_RECIPIENT_SQL);
		expect(q.sql).toMatch(/liquidation_alert = 1/);
		expect(q.sql).not.toMatch(/alert_email IS NOT NULL/);
		expect(q.args).toEqual(['tenant-a']);
		expect(mail.sendMail).toHaveBeenCalledTimes(1);
		expect(mail.sendMail.mock.calls[0][0].to).toBe('owner@example.test');
	});

	it('the health-factor warning applies the same rule (source pin)', () => {
		const src = readFileSync(path.join(ROOT, 'src/pages/api/cron/health-alerts.ts'), 'utf8');
		expect(src).toContain('${ALERT_RECIPIENT_SQL} AS alert_email');
		expect(src).not.toMatch(/alert_email IS NOT NULL/);
	});

	it('the rule itself', () => {
		expect(ALERT_RECIPIENT_SQL).toBe('COALESCE(au.alert_email, au.email)');
	});
});

describe('what is written and what is announced', () => {
	it('writes a new event and names it in the notice: chain, amount, value, debt, penalty, transaction', async () => {
		answerWith([liquidation(TX_NEW, new Date(NOW - DAY).toISOString())]);
		expect(await sync()).toBe(1);
		expect(inserted()).toHaveLength(1);
		const [m] = mail.sendMail.mock.calls[0];
		expect(m.subject).toBe('Aave liquidation recorded');
		expect(m.text).toContain('Polygon: 0.0963 WBTC seized, worth about $8,100.00 at the time.');
		expect(m.text).toContain('It repaid $6,500.00 of your USDC debt. Liquidation penalty: $1,600.00.');
		expect(m.text).toContain(`Transaction: https://explorer.test/tx/${TX_NEW.slice(-4)}`);
		expect(m.text).toContain(`Wallet: ${WALLET}`);
		expect(m.text).not.toMatch(/—/);
	});

	it(`writes an event older than ${NOTIFY_WITHIN_DAYS} days silently`, async () => {
		answerWith([liquidation(TX_OLD, new Date(NOW - (NOTIFY_WITHIN_DAYS + 1) * DAY).toISOString())]);
		expect(await sync()).toBe(1);
		expect(inserted()).toHaveLength(1);
		expect(mail.sendMail).not.toHaveBeenCalled();
	});

	it('announces only the recent one when the first check finds the whole history', async () => {
		answerWith([
			liquidation(TX_NEW, new Date(NOW - 2 * DAY).toISOString()),
			liquidation(TX_OLD, new Date(NOW - 400 * DAY).toISOString()),
		]);
		expect(await sync()).toBe(2);
		expect(mail.sendMail).toHaveBeenCalledTimes(1);
		const [m] = mail.sendMail.mock.calls[0];
		expect(m.text).toContain(TX_NEW.slice(-4));
		expect(m.text).not.toContain(TX_OLD.slice(-4));
	});

	it('neither writes nor announces an event the records already hold', async () => {
		state.recordedHashes = [liquidationRowHash({ txHash: TX_NEW, chain: 'polygon' })];
		answerWith([liquidation(TX_NEW, new Date(NOW - DAY).toISOString())]);
		expect(await sync()).toBe(0);
		expect(inserted()).toHaveLength(0);
		expect(mail.sendMail).not.toHaveBeenCalled();
	});

	it('sends nothing when no member has the switch on', async () => {
		state.recipients = [];
		answerWith([liquidation(TX_NEW, new Date(NOW - DAY).toISOString())]);
		expect(await sync()).toBe(1);
		expect(mail.sendMail).not.toHaveBeenCalled();
	});
});

describe('the notice in each language', () => {
	const events = [
		{ timestamp: '2026-12-03T05:12:00.000Z', chain: 'avalanche', collateralAmount: 0.1, collateralSymbol: 'BTC.b', collateralUsd: 8400, debtSymbol: 'USDC', debtUsd: 6800, penaltyUsd: 1600, blockExplorerUrl: 'https://explorer.test/tx/1' },
		{ timestamp: '2026-12-03T05:14:00.000Z', chain: 'polygon', collateralAmount: 0.0963, collateralSymbol: 'WBTC', collateralUsd: 8100, debtSymbol: 'USDC', debtUsd: 6500, penaltyUsd: 1600 },
	];
	it.each(['en', 'es', 'fr'] as const)('%s: two events, dated, with their figures, no em dash', (lang) => {
		const { subject, text } = getLiquidationAlert(lang).render({ address: WALLET, events, appBase: 'https://app.test' });
		expect(subject).toMatch(/2/);
		expect(text).toContain('2026-12-03, Avalanche');
		expect(text).toContain('2026-12-03, Polygon');
		expect(text).toContain('0.1 BTC.b');
		expect(text).toContain('0.0963 WBTC');
		expect(text).toContain('$8,400.00');
		expect(text).toContain('$1,600.00');
		expect(text).toContain('https://explorer.test/tx/1');
		expect(text).toContain('https://app.test/dashboard/research');
		expect(`${subject}\n${text}`).not.toMatch(/—/);
	});
});
