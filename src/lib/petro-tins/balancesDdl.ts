/**
 * petro_tin_balances: what is saved for a card or loan in one month. `period` is a month (YYYY-MM),
 * or a year (YYYY) for the year's interest typed from its statements. The id is made from the debt
 * and the period, so there is one row for each. Created on first use (server/balancesTable.ts);
 * migrations-pg/0099_petro_tin_balances.sql is the durable mirror, and
 * tests/petroTins/balances.test.ts keeps them identical.
 */
export const BALANCES_DDL = [
  `CREATE TABLE IF NOT EXISTS petro_tin_balances (
    id                TEXT PRIMARY KEY,
    tenant_id         TEXT NOT NULL,
    tin_id            TEXT NOT NULL,
    period            TEXT NOT NULL,
    balance           DOUBLE PRECISION,
    interest_charged  DOUBLE PRECISION,
    interest_estimate DOUBLE PRECISION,
    updated_at        TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS petro_tin_balances_tin ON petro_tin_balances (tenant_id, tin_id, period)`,
];

/** On petro_tins: card or loan (empty until chosen), and whether a card is paid off every month. */
export const DEBT_COLUMNS_DDL = [
  `ALTER TABLE petro_tins ADD COLUMN IF NOT EXISTS debt_kind TEXT`,
  `ALTER TABLE petro_tins ADD COLUMN IF NOT EXISTS pays_in_full INTEGER NOT NULL DEFAULT 0`,
];
