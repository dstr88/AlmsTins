-- setting_changes: who changed a setting that can quiet an alert, and when (Dec 2026). The app only adds
-- lines. Also created lazily at runtime (src/lib/settingChanges/ddl.ts); this file is the durable
-- mirror, and tests/settingChanges/store.test.ts keeps them identical. Safe to run again. The
-- row-level policy is src/scripts/sql/20261218_setting_changes.sql.
CREATE TABLE IF NOT EXISTS setting_changes (
    id             TEXT PRIMARY KEY,
    tenant_id      TEXT NOT NULL,
    area           TEXT NOT NULL,
    batch_id       TEXT NOT NULL,
    at             TEXT NOT NULL,
    actor_user_id  TEXT,
    actor_email    TEXT,
    change         TEXT NOT NULL,
    item_id        TEXT,
    subject        TEXT,
    old_value      TEXT,
    new_value      TEXT,
    emailed_at     TEXT,
    email_tried_at TEXT
  );
CREATE INDEX IF NOT EXISTS setting_changes_account ON setting_changes (tenant_id, area, at);
