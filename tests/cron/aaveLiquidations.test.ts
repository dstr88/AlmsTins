import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * GET /api/cron/aave-liquidations: the daily liquidation check (GitHub Actions "Aave
 * Liquidations"). Until Dec 3, 2026 a liquidation reached the records, and the account, only
 * on the Monday Aave sync. Since the same day each notice is recorded in account_messages, the
 * response counts `notified`, `notifyFailed` and `retried` (numbers only, for the public Actions
 * log), and the check retries notices that failed on an earlier day. No database and no network:
 * '@/lib/db' answers the wallet SELECT with the columns it names, and the liquidation sync and
 * the retry are spies.
 */

const state = vi.hoisted(() => ({
	wallets: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: string | { sql: string; args?: unknown[] }) => {
			const sql = typeof stmt === 'string' ? stmt : stmt.sql;
			const select = sql.match(/^\s*SELECT\s+([\s\S]+?)\s+FROM\s+wallets\b/i);
			if (!select) return { rows: [], rowsAffected: 1 };
			const columns = select[1].split(',').map((c) => c.trim());
			return { rows: state.wallets.map((w) => Object.fromEntries(columns.map((c) => [c, w[c]]))), rowsAffected: 0 };
		},
	},
}));

const liquidations = vi.hoisted(() => ({
	syncLiquidationsToImportTransactions: vi.fn(),
	syncLiquidations: vi.fn(),
	LIQUIDATION_MESSAGE_KIND: 'aave_liquidation',
}));
vi.mock('@/lib/aave/syncAaveLiquidations', () => liquidations);
const messages = vi.hoisted(() => ({ retryFailedMessages: vi.fn() }));
vi.mock('@/lib/accountMessages', () => messages);
vi.mock('@/lib/email', () => ({ sendMail: vi.fn() }));

import { GET } from '../../src/pages/api/cron/aave-liquidations';

const ROOT = path.resolve(__dirname, '../..');
const EVM = '0x00000000000000000000000000000000000000e1';
const EVM2 = '0x00000000000000000000000000000000000000e2';
const BTC = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';

const wallet = (id: string, tenant_id: string, address: string, chains: unknown) => ({
	id, tenant_id, address, label: id, chains, wallet_type: 'onchain', created_at: '2026-01-01',
});

async function run(headers: Record<string, string> = { 'x-cron-secret': 'test-secret' }) {
	const pending = GET({ request: new Request('https://app.test/api/cron/aave-liquidations', { headers }) } as never) as Promise<Response>;
	await vi.runAllTimersAsync();
	const res = await pending;
	return { status: res.status, body: await res.json() };
}

beforeEach(() => {
	state.wallets = [];
	liquidations.syncLiquidations.mockReset();
	liquidations.syncLiquidations.mockResolvedValue({ written: 0, notified: 0, notifyFailed: 0 });
	messages.retryFailedMessages.mockReset();
	messages.retryFailedMessages.mockResolvedValue({ retried: 0, sent: 0, failed: 0 });
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	vi.stubEnv('CRON_SECRET', 'test-secret');
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('the daily liquidation check', () => {
	it('refuses a call without the cron secret', async () => {
		const { status } = await run({});
		expect(status).toBe(401);
		expect(liquidations.syncLiquidations).not.toHaveBeenCalled();
		expect(messages.retryFailedMessages).not.toHaveBeenCalled();
	});

	it('checks every EVM wallet under its own tenant and skips a bitcoin-only one', async () => {
		state.wallets = [
			wallet('a', 't1', EVM, '["ethereum","polygon"]'),
			wallet('b', 't2', EVM2, ['avalanche']),
			wallet('c', 't1', BTC, '["bitcoin"]'),
		];
		liquidations.syncLiquidations
			.mockResolvedValueOnce({ written: 2, notified: 1, notifyFailed: 1 })
			.mockResolvedValueOnce({ written: 0, notified: 0, notifyFailed: 0 });
		messages.retryFailedMessages.mockResolvedValueOnce({ retried: 2, sent: 1, failed: 1 });
		const { status, body } = await run();
		expect(status).toBe(200);
		expect(liquidations.syncLiquidations.mock.calls).toEqual([['t1', EVM], ['t2', EVM2]]);
		expect(body).toMatchObject({ ok: true, total: 3, checked: 2, skipped: 1, failed: 0, written: 2, notified: 1, notifyFailed: 1, retried: 2 });
		// The retry runs once per check, for the liquidation notice kind, after the wallets.
		expect(messages.retryFailedMessages).toHaveBeenCalledTimes(1);
		expect(messages.retryFailedMessages).toHaveBeenCalledWith({ kind: 'aave_liquidation' });
		// Everything the workflow prints is a number or true/false; the rest sits under results.
		for (const [key, value] of Object.entries(body)) {
			if (key === 'results') continue;
			expect(['number', 'boolean'], key).toContain(typeof value);
		}
		expect(body.results.map((r: { walletId: string; status: string }) => [r.walletId, r.status])).toEqual([
			['a', 'checked'], ['b', 'checked'], ['c', 'skipped'],
		]);
	});

	it('a wallet whose check throws is counted failed and the rest still run', async () => {
		state.wallets = [wallet('a', 't1', EVM, null), wallet('b', 't2', EVM2, null)];
		liquidations.syncLiquidations.mockRejectedValueOnce(new Error('aave down')).mockResolvedValueOnce({ written: 1, notified: 1, notifyFailed: 0 });
		const { body } = await run();
		expect(body).toMatchObject({ checked: 1, failed: 1, written: 1, notified: 1, notifyFailed: 0, retried: 0 });
		expect(body.results[0]).toMatchObject({ walletId: 'a', status: 'failed', error: 'aave down' });
	});
});

describe('the schedules (GitHub Actions)', () => {
	const wf = (name: string) => readFileSync(path.join(ROOT, '.github/workflows', name), 'utf8');

	it('the daily liquidation workflow calls this endpoint once a day, off the :00 mark', () => {
		const text = wf('aave-liquidations.yml');
		expect(text).toMatch(/cron: '23 6 \* \* \*'/);
		expect(text).toContain('/api/cron/aave-liquidations?secret=$CRON_SECRET');
		expect(text).toContain('workflow_dispatch');
	});

	it('the health-factor warning and the price alerts run off the busy minutes GitHub drops', () => {
		expect(wf('health-alerts.yml')).toMatch(/cron: '7,22,37,52 \* \* \* \*'/);
		expect(wf('price-alerts.yml')).toMatch(/cron: '3,18,33,48 \* \* \* \*'/);
	});
});
