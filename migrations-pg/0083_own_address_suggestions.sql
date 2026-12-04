-- own_address_suggestions: the account's record of "Find my other addresses" (plan of Dec 4, 2026):
-- one row per Bitcoin or Litecoin address the walk suggested as the account's own, with the rule
-- (spent_together or looks_like_change), the confidence (sure or probable), the evidence (the
-- transaction, its time, the address it was found through), and what the user did: suggested,
-- added, dismissed, or limit_refused (an add refused at the plan's tin limit; the Vault shows a
-- notice until notice_closed_at is set, the address is added, or it is dismissed).
--
-- Also created lazily at runtime (ensureOwnAddressSuggestionsTable in src/lib/ownAddresses/store.ts);
-- this file is the durable mirror, and tests/ownAddresses/store.test.ts keeps the two identical.
-- Tenant-scoped: the row-level policy is in src/scripts/sql/20261204_own_address_suggestions.sql.
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS own_address_suggestions (
    id               TEXT PRIMARY KEY,
    tenant_id        TEXT NOT NULL,
    chain            TEXT NOT NULL,
    address          TEXT NOT NULL,
    found_from       TEXT NOT NULL,
    rule             TEXT NOT NULL,
    confidence       TEXT NOT NULL,
    evidence_json    TEXT NOT NULL,
    hop              INTEGER NOT NULL,
    balance_sats     BIGINT,
    funded_count     INTEGER,
    status           TEXT NOT NULL,
    notice_closed_at TEXT,
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL,
    UNIQUE (tenant_id, chain, address)
  );
CREATE INDEX IF NOT EXISTS own_address_suggestions_status ON own_address_suggestions (tenant_id, status);
