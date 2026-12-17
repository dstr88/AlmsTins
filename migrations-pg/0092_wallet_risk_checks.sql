-- wallet_risk_checks: the last result of each security check on the user's own wallets, one row per
-- wallet, with the answer to "Was this wallet made on a website or in a browser?" and the red risks
-- an email already went out for (Dec 17, 2026). auth_users.wallet_risk_alert is the email's off
-- switch, on unless the user turns it off.
--
-- Also added lazily at runtime (src/lib/walletRisks/server/store.ts and alertSwitch.ts); this file is
-- the durable mirror, and tests/walletRisks/store.test.ts keeps them identical. Safe to run again.
-- The row-level policy is src/scripts/sql/20261217_wallet_risk_checks.sql.
CREATE TABLE IF NOT EXISTS wallet_risk_checks (
    wallet_id        TEXT PRIMARY KEY,
    tenant_id        TEXT NOT NULL,
    delegations_json TEXT,
    delegations_at   TEXT,
    approvals_json   TEXT,
    approvals_at     TEXT,
    key_spent        INTEGER,
    balance_sats     BIGINT,
    key_at           TEXT,
    first_used_at    TEXT,
    browser_answer   TEXT,
    browser_at       TEXT,
    told_json        TEXT,
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL
  );
CREATE INDEX IF NOT EXISTS wallet_risk_checks_tenant ON wallet_risk_checks (tenant_id);
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS wallet_risk_alert INTEGER NOT NULL DEFAULT 1;
