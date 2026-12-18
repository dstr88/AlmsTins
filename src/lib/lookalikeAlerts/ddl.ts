/**
 * What the look-alike emails remember (Dec 2026). Created lazily at runtime and mirrored in
 * migrations-pg/0095_lookalike_alerts.sql; tests/lookalikeAlerts/store.test.ts keeps them identical.
 * Row-level policies: src/scripts/sql/20261218_lookalike_alerts.sql, applied by hand.
 *
 * `scope` is 'book' (the account's own wallets and its address book) or 'agents' (its agents' wallets
 * and their lists); each has its own switch.
 *
 * lookalike_alert_accounts: one row per account and scope. `since` is when Almstins started watching
 *   it: what arrived before is old history and is never emailed. `scanned_at` is the last look.
 * lookalike_alerts: one row per look-alike found after that, so each is told once. `state` is 'due'
 *   until a mail server takes the email, then 'sent', or 'off' when the switch was off at the time.
 *   `about` is what the email says, so a second try says the same. It never holds the look-alike's
 *   address; `address` is the key that stops a second email, and is never put in one.
 */
export const LOOKALIKE_ALERTS_DDL: readonly string[] = [
	`CREATE TABLE IF NOT EXISTS lookalike_alert_accounts (
    tenant_id  TEXT NOT NULL,
    scope      TEXT NOT NULL,
    email_on   INTEGER NOT NULL DEFAULT 1,
    since      TEXT NOT NULL,
    scanned_at TEXT NOT NULL,
    PRIMARY KEY (tenant_id, scope)
  )`,
	`CREATE TABLE IF NOT EXISTS lookalike_alerts (
    tenant_id TEXT NOT NULL,
    scope     TEXT NOT NULL,
    address   TEXT NOT NULL,
    about     TEXT NOT NULL,
    state     TEXT NOT NULL,
    found_at  TEXT NOT NULL,
    tried_at  TEXT,
    sent_at   TEXT,
    PRIMARY KEY (tenant_id, scope, address)
  )`,
	`CREATE INDEX IF NOT EXISTS lookalike_alerts_due ON lookalike_alerts (state, found_at)`,
];
