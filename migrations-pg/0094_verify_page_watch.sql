-- Page watching in Verify (Dec 2026): how often a destination's page is read and the problem being
-- followed, and the account's three email switches. Also added lazily at runtime
-- (src/lib/pageWatching/ddl.ts); this file is the durable mirror, and tests/pageWatching/store.test.ts
-- keeps them identical. Safe to run again. The row-level policy is
-- src/scripts/sql/20261218_verify_page_watch.sql.
ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_every_minutes INTEGER;
ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_next_at TEXT;
ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_problem TEXT;
ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_problem_since TEXT;
ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_told TEXT;
ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_found TEXT;
CREATE TABLE IF NOT EXISTS verify_watch_settings (
    tenant_id         TEXT PRIMARY KEY,
    email_changed     INTEGER NOT NULL DEFAULT 1,
    email_missing     INTEGER NOT NULL DEFAULT 1,
    email_unreachable INTEGER NOT NULL DEFAULT 1,
    updated_at        TEXT NOT NULL
  );
