-- The look-alike address emails (Dec 2026): since when each account is watched, its two switches, and
-- one row per look-alike found, so each is told once. Also created lazily at runtime
-- (src/lib/lookalikeAlerts/ddl.ts); this file is the durable mirror, and
-- tests/lookalikeAlerts/store.test.ts keeps them identical. Safe to run again. The row-level policies
-- are src/scripts/sql/20261218_lookalike_alerts.sql.
CREATE TABLE IF NOT EXISTS lookalike_alert_accounts (
    tenant_id  TEXT NOT NULL,
    scope      TEXT NOT NULL,
    email_on   INTEGER NOT NULL DEFAULT 1,
    since      TEXT NOT NULL,
    scanned_at TEXT NOT NULL,
    PRIMARY KEY (tenant_id, scope)
  );
CREATE TABLE IF NOT EXISTS lookalike_alerts (
    tenant_id TEXT NOT NULL,
    scope     TEXT NOT NULL,
    address   TEXT NOT NULL,
    about     TEXT NOT NULL,
    state     TEXT NOT NULL,
    found_at  TEXT NOT NULL,
    tried_at  TEXT,
    sent_at   TEXT,
    PRIMARY KEY (tenant_id, scope, address)
  );
CREATE INDEX IF NOT EXISTS lookalike_alerts_due ON lookalike_alerts (state, found_at);
