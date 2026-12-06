import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * The two rate-limited alert crons record each email they send in account_messages
 * (src/lib/accountMessages.ts): the Aave health-factor warning (GET /api/cron/health-alerts, kind
 * aave_health, ref the preference id) and the price alert (GET /api/cron/price-alerts, kind
 * price_alert, ref the alert id). One row per email: sent with the mail server's id, failed with a
 * short error class and no rate-limit stamp (the next run fires it again), or mail_unconfigured
 * with the stamp (as the quiet skip stamped it before Dec 3, 2026). A disabled or rate-limited
 * alert writes nothing. No database, no network: '@/lib/db' records every statement, the mailer
 * and the price feed are stubs, and every address and id is invented.
 */

const state = vi.hoisted(() => ({
	calls: [] as Array<{ sql: string; args: unknown[] }>,
	prefRows: [] as Array<Record<string, unknown>>,
	priceRows: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: string | { sql: string; args?: unknown[] }) => {
			const sql = typeof stmt === 'string' ? stmt : stmt.sql;
			const args = typeof stmt === 'string' ? [] : stmt.args ?? [];
			state.calls.push({ sql, args });
			if (/FROM alert_preferences ap/.test(sql)) return { rows: state.prefRows, rowsAffected: 0 };
			if (/FROM price_alert_preferences pap/.test(sql)) return { rows: state.priceRows, rowsAffected: 0 };
			return { rows: [], rowsAffected: 1 };
		},
	},
}));
const mail = vi.hoisted(() => ({
	sendMail: vi.fn(async (_m: { to: string }): Promise<unknown> => ({ messageId: '<m9@mail.example.test>', accepted: [_m.to], rejected: [] })),
}));
vi.mock('@/lib/email', () => mail);
vi.mock('@/lib/i18n/userLang', () => ({ ensureUserLangColumn: async () => {} }));
vi.mock('@/lib/aave/accountHealth', () => ({ computeAccountHealth: async () => ({ ok: true, chains: { polygon: { healthFactor: '1.05' } } }) }));
vi.mock('@/lib/coinpaprikaProvider', () => ({ getTickersUSD: async () => [{ symbol: 'ETH', quotes: { USD: { price: 2100 } } }] }));

import { GET as HEALTH } from '../../src/pages/api/cron/health-alerts';
import { GET as PRICE } from '../../src/pages/api/cron/price-alerts';

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const inserts = () => state.calls.filter((c) => /INSERT INTO account_messages/.test(c.sql));
const stamps = (table: string) => state.calls.filter((c) => new RegExp(`UPDATE ${table} SET last_alerted_at`).test(c.sql));
/** The INSERT's values by column, as the row will read. */
const rowOf = (c: { args: unknown[] }) => {
	const [, tenantId, userId, kind, ref, , subject, text, lang, templateVersion, sentTo, status, , , messageId, error] = c.args;
	return { tenantId, userId, kind, ref, subject, text, lang, templateVersion, sentTo, status, messageId, error };
};
const run = async (route: typeof HEALTH, path: string) => {
	const res = await route({ request: new Request(`https://app.test/api/cron/${path}`, { headers: { 'x-cron-secret': 'test-secret' } }) } as never);
	return res.json();
};

beforeEach(() => {
	state.calls = [];
	state.prefRows = [{
		pref_id: 'pref-1', user_id: 'user-1', tenant_id: 'tenant-a', wallet_id: 'w1', wallet_address: '0x' + 'a'.repeat(40), wallet_label: 'Main',
		alert_email: 'owner@example.test', threshold: 1.2, direction: 'below', last_alerted_at: null, lang: 'es',
	}];
	state.priceRows = [{
		alert_id: 'alert-1', user_id: 'user-1', tenant_id: 'tenant-a', asset_symbol: 'ETH', direction: 'above', threshold: 2000,
		last_alerted_at: null, alert_email: null, fallback_email: 'owner@example.test', lang: 'fr',
	}];
	mail.sendMail.mockClear();
	vi.stubEnv('CRON_SECRET', 'test-secret');
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, chains: { polygon: { healthFactor: 1.05 } } }), { status: 200 })));
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('the Aave health-factor warning', () => {
	it('writes one row with the warning as sent, in the member\'s language, under the wallet\'s tenant', async () => {
		const body = await run(HEALTH, 'health-alerts');
		expect(body.results[0]).toMatchObject({ walletId: 'w1', status: 'alerted' });
		expect(inserts()).toHaveLength(1);
		const row = rowOf(inserts()[0]);
		expect(row).toMatchObject({ tenantId: 'tenant-a', userId: 'user-1', kind: 'aave_health', ref: 'pref-1', lang: 'es', templateVersion: 'health-alert/1', sentTo: 'owner@example.test', status: 'sent', messageId: '<m9@mail.example.test>', error: null });
		expect(String(row.subject)).toContain('Main');
		expect(String(row.text)).toContain('1.05');
		expect(stamps('alert_preferences')).toHaveLength(1);
		// The query itself asks only for enabled alerts: a disabled one is never read, so never recorded.
		expect(oneLine(state.calls[0].sql)).toContain('WHERE ap.enabled = 1');
	});

	it('a refused send writes the row as failed with a short class, stamps nothing, and reports the error', async () => {
		mail.sendMail.mockRejectedValueOnce(Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:587'), { code: 'ECONNREFUSED' }));
		const body = await run(HEALTH, 'health-alerts');
		expect(body.results[0]).toMatchObject({ status: 'email-error' });
		expect(body.errored).toBe(1);
		expect(rowOf(inserts()[0])).toMatchObject({ status: 'failed', error: 'connection_refused', messageId: null });
		expect(JSON.stringify(inserts()[0].args)).not.toContain('10.0.0.1');
		expect(stamps('alert_preferences')).toHaveLength(0);
	});

	it('no mail server writes mail_unconfigured and still stamps the rate limit, so the row is written once per window', async () => {
		mail.sendMail.mockResolvedValueOnce({ skipped: 'mail_unconfigured' });
		const body = await run(HEALTH, 'health-alerts');
		expect(body.results[0]).toMatchObject({ status: 'mail-unconfigured' });
		expect(body.alerted).toBe(0);
		expect(rowOf(inserts()[0])).toMatchObject({ status: 'mail_unconfigured', error: null });
		expect(stamps('alert_preferences')).toHaveLength(1);
	});

	it('a rate-limited alert sends nothing and writes nothing', async () => {
		state.prefRows[0].last_alerted_at = new Date().toISOString();
		const body = await run(HEALTH, 'health-alerts');
		expect(body.results[0]).toMatchObject({ status: 'rate-limited' });
		expect(mail.sendMail).not.toHaveBeenCalled();
		expect(inserts()).toHaveLength(0);
	});
});

describe('the price alert', () => {
	it('writes one row with the alert as sent, to the sign-in email when no alert email is set', async () => {
		const body = await run(PRICE, 'price-alerts');
		expect(body.results[0]).toMatchObject({ alertId: 'alert-1', status: 'alerted' });
		expect(inserts()).toHaveLength(1);
		const row = rowOf(inserts()[0]);
		expect(row).toMatchObject({ tenantId: 'tenant-a', userId: 'user-1', kind: 'price_alert', ref: 'alert-1', lang: 'fr', templateVersion: 'price-alert/1', sentTo: 'owner@example.test', status: 'sent', messageId: '<m9@mail.example.test>' });
		expect(String(row.text)).toContain('ETH');
		expect(stamps('price_alert_preferences')).toHaveLength(1);
		expect(oneLine(state.calls[0].sql)).toContain('pap.user_id, pap.tenant_id');
		expect(oneLine(state.calls[0].sql)).toContain('WHERE pap.enabled = 1');
	});

	it('a refused send writes the row as failed, stamps nothing, and the next run fires it again', async () => {
		mail.sendMail.mockRejectedValueOnce(Object.assign(new Error('535 bad credentials'), { code: 'EAUTH', responseCode: 535 }));
		const body = await run(PRICE, 'price-alerts');
		expect(body.results[0]).toMatchObject({ status: 'email-error' });
		expect(rowOf(inserts()[0])).toMatchObject({ status: 'failed', error: 'authentication' });
		expect(stamps('price_alert_preferences')).toHaveLength(0);
	});

	it('no mail server writes mail_unconfigured and stamps the rate limit', async () => {
		mail.sendMail.mockResolvedValueOnce({ skipped: 'mail_unconfigured' });
		const body = await run(PRICE, 'price-alerts');
		expect(body.results[0]).toMatchObject({ status: 'mail-unconfigured' });
		expect(rowOf(inserts()[0])).toMatchObject({ status: 'mail_unconfigured' });
		expect(stamps('price_alert_preferences')).toHaveLength(1);
	});

	it('a price on the right side of the threshold sends nothing and writes nothing', async () => {
		state.priceRows[0].direction = 'below';
		const body = await run(PRICE, 'price-alerts');
		expect(body.results[0]).toMatchObject({ status: 'ok' });
		expect(mail.sendMail).not.toHaveBeenCalled();
		expect(inserts()).toHaveLength(0);
	});
});
