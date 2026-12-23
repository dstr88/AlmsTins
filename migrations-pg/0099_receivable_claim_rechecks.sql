-- Claims recorded while the duplicate check could not run. Mirrors the lazy runtime DDL in
-- src/lib/receivables/schema.ts (CREATE_CLAIM_RECHECKS), which ensureReceivablesTables() runs on
-- first use: this file is the reference copy, not a deploy step.

-- One row per claim whose later check answered: the state alone, when it ran, and when the lender
-- was emailed about a match. No row means the check has not run for that claim. Nothing about the
-- matching record, and no address or tenant, is stored here.
CREATE TABLE IF NOT EXISTS receivable_claim_rechecks (
  claim_id         TEXT NOT NULL PRIMARY KEY,
  receivable_id    TEXT NOT NULL,
  state            TEXT NOT NULL,
  checked_at       TEXT NOT NULL,
  emailed_at       TEXT,
  template_version TEXT
);
