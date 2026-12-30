-- petro_tin_balances: each card's and loan's balance and interest, month by month (Dec 2026), with the
-- two columns on petro_tins that go with it. Also created lazily at runtime
-- (src/lib/petro-tins/balancesDdl.ts); this file is the durable mirror, and
-- tests/petroTins/balances.test.ts keeps them identical. Safe to run again. The row-level policy is
-- src/scripts/sql/20261230_petro_tin_balances.sql.
CREATE TABLE IF NOT EXISTS petro_tin_balances (
    id                TEXT PRIMARY KEY,
    tenant_id         TEXT NOT NULL,
    tin_id            TEXT NOT NULL,
    period            TEXT NOT NULL,
    balance           DOUBLE PRECISION,
    interest_charged  DOUBLE PRECISION,
    interest_estimate DOUBLE PRECISION,
    updated_at        TEXT NOT NULL
  );
CREATE INDEX IF NOT EXISTS petro_tin_balances_tin ON petro_tin_balances (tenant_id, tin_id, period);
ALTER TABLE petro_tins ADD COLUMN IF NOT EXISTS debt_kind TEXT;
ALTER TABLE petro_tins ADD COLUMN IF NOT EXISTS pays_in_full INTEGER NOT NULL DEFAULT 0;
