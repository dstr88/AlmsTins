import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [] }) } }));
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stateFromRow, WALLET_RISK_CHECKS_DDL } from '@/lib/walletRisks/server/store';
import { WALLET_RISK_ALERT_DDL } from '@/lib/walletRisks/server/alertSwitch';
import { oldestConfirmed } from '@/lib/sync/syncBtcAddress';
import { EMPTY_RISK_STATE } from '@/lib/walletRisks/rules';
import { TENANT_TABLES } from '@/lib/accountDeleteTables';

/** wallet_risk_checks is created at runtime and mirrored in migrations-pg/0092; per account, deleted with it and with the wallet. */

const read = (p: string) => readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
const squash = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();

describe('wallet_risk_checks', () => {
	it('migrations-pg/0092 holds exactly the statements the code runs, in order', () => {
		const file = squash(read('migrations-pg/0092_wallet_risk_checks.sql')).split(';').map((x) => x.trim()).filter(Boolean);
		expect(file).toEqual([...WALLET_RISK_CHECKS_DDL, WALLET_RISK_ALERT_DDL].map(squash));
	});

	it('goes with the account and with the wallet, and has a row-level policy', () => {
		expect(TENANT_TABLES).toContain('wallet_risk_checks');
		expect(read('src/scripts/genRlsPolicies.mjs')).toContain("'wallet_risk_checks'");
		expect(read('src/scripts/sql/20261217_wallet_risk_checks.sql')).toMatch(/ENABLE ROW LEVEL SECURITY/);
		expect(read('src/pages/api/wallets/[id].ts')).toContain('deleteRiskCheck(tenantId');
	});

	it('a missing or damaged row reads as nothing known', () => {
		expect(stateFromRow(undefined)).toEqual(EMPTY_RISK_STATE);
		expect(stateFromRow({ delegations_json: '{bad', told_json: '{"a":1}', browser_answer: 'maybe' })).toEqual(EMPTY_RISK_STATE);
	});

	it('the first use is the oldest confirmed transaction read', () => {
		expect(oldestConfirmed([{ status: { confirmed: true, block_time: 1500000000 } }, { status: { confirmed: true, block_time: 1400000000 } }, { status: { confirmed: false } }])).toBe('2014-05-13T16:53:20.000Z');
		expect(oldestConfirmed([{ status: { confirmed: false, block_time: 1 } }])).toBeNull();
	});
});
