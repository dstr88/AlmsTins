-- transaction_costs: what an exchange or a network charged for a movement, kept as its own record
-- (plan of Dec 8, 2026). One row per cost: the coin or currency it was paid in, the amount, the
-- date, the movement it was charged for (parent_type 'import' or 'onchain' and parent_id; both
-- empty for a cost that stands on its own, such as a margin rollover), its dollar value and where
-- that figure came from (empty when there is no price), and how it was charged: on_top of the
-- movement's amount, or included in its price. The movement row itself is never changed. A cost is
-- found again by its fingerprint, so importing the same file twice stores it once.
--
-- Also created lazily at runtime (ensureTransactionCostsTable in src/lib/costs/server/store.ts);
-- this file is the durable mirror, and tests/costs/store.test.ts keeps the two identical.
-- Tenant-scoped: the row-level policy is in src/scripts/sql/20261208_transaction_costs.sql.
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS transaction_costs (
    id              TEXT PRIMARY KEY,
    tenant_id       TEXT NOT NULL,
    source          TEXT NOT NULL,
    account_id      TEXT,
    import_batch_id TEXT,
    parent_type     TEXT,
    parent_id       TEXT,
    asset_symbol    TEXT NOT NULL,
    amount          DOUBLE PRECISION NOT NULL,
    timestamp_utc   TEXT NOT NULL,
    usd_value       DOUBLE PRECISION,
    usd_source      TEXT,
    charged         TEXT NOT NULL,
    reference       TEXT,
    kind            TEXT,
    fingerprint     TEXT NOT NULL,
    created_at      TEXT NOT NULL,
    UNIQUE (tenant_id, fingerprint)
  );
CREATE INDEX IF NOT EXISTS transaction_costs_parent ON transaction_costs (tenant_id, parent_id);
CREATE INDEX IF NOT EXISTS transaction_costs_account ON transaction_costs (tenant_id, account_id);
