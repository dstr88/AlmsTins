/**
 * setting_changes: who changed a setting that can quiet an alert, and when. The app only adds lines;
 * they go with the whole account and no other way. `area` says which part of Almstins the setting
 * belongs to (server/areas.ts), and `emailed_at` is when a mail server took the email about it.
 *
 * Created lazily at runtime (server/store.ts) and mirrored in migrations-pg/0093_setting_changes.sql;
 * tests/settingChanges/store.test.ts keeps them identical. Row-level policy:
 * src/scripts/sql/20261218_setting_changes.sql, applied by hand.
 */
export const SETTING_CHANGES_DDL: readonly string[] = [
	`CREATE TABLE IF NOT EXISTS setting_changes (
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
  )`,
	`CREATE INDEX IF NOT EXISTS setting_changes_account ON setting_changes (tenant_id, area, at)`,
];
