/**
 * The off switch for the wallet warning email, one per user: auth_users.wallet_risk_alert, on
 * unless the user turns it off on the Alerts page. The column is added lazily, looking first
 * because ALTER TABLE locks auth_users (as src/lib/accountActivity.ts does), and mirrored in
 * migrations-pg/0092_wallet_risk_checks.sql.
 */

import { db } from '@/lib/db';

export const WALLET_RISK_ALERT_DDL = 'ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS wallet_risk_alert INTEGER NOT NULL DEFAULT 1';

let ensured: Promise<void> | null = null;
export function ensureWalletRiskAlertColumn(): Promise<void> {
	if (!ensured) {
		ensured = (async () => {
			const present = await db.execute({
				sql: `SELECT 1 FROM information_schema.columns
				       WHERE table_schema = current_schema() AND table_name = 'auth_users' AND column_name = 'wallet_risk_alert'`,
				args: [],
			});
			if (present.rows.length) return;
			await db.batch([{ sql: "SET LOCAL lock_timeout = '2s'", args: [] }, { sql: WALLET_RISK_ALERT_DDL, args: [] }], 'write');
		})().catch((err) => {
			ensured = null;
			throw err;
		});
	}
	return ensured;
}

export async function readWalletRiskAlert(userId: string): Promise<boolean> {
	await ensureWalletRiskAlertColumn();
	const res = await db.execute({ sql: 'SELECT wallet_risk_alert FROM auth_users WHERE id = ?', args: [userId] });
	return Number((res.rows[0] as Record<string, unknown> | undefined)?.wallet_risk_alert ?? 1) !== 0;
}

export async function setWalletRiskAlert(userId: string, on: boolean): Promise<void> {
	await ensureWalletRiskAlertColumn();
	await db.execute({ sql: 'UPDATE auth_users SET wallet_risk_alert = ? WHERE id = ?', args: [on ? 1 : 0, userId] });
}
