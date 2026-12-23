/**
 * What page watching stores. Created lazily at runtime and mirrored in
 * migrations-pg/0094_verify_page_watch.sql; tests/pageWatching/store.test.ts keeps them identical.
 *
 * On the destination itself (verify_destinations, beside monitor_url, monitor_status and
 * monitor_checked_at): how often its page is read, when next, and the problem being followed. A row
 * with a monitor_url and no monitor_every_minutes was saved before this existed and is not read.
 *
 * verify_watch_settings: the account's three email switches; no row means all on. Who changed one,
 * or a page, is in setting_changes (src/lib/settingChanges/).
 *
 * Import-free, so verifyRegistry.ts can read it.
 */
export const PAGE_WATCH_COLUMNS: readonly string[] = [
	`ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_every_minutes INTEGER`,
	`ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_next_at TEXT`,
	`ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_problem TEXT`,
	`ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_problem_since TEXT`,
	`ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_told TEXT`,
	`ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS monitor_found TEXT`,
];

export const PAGE_WATCH_TABLES: readonly string[] = [
	`CREATE TABLE IF NOT EXISTS verify_watch_settings (
    tenant_id         TEXT PRIMARY KEY,
    email_changed     INTEGER NOT NULL DEFAULT 1,
    email_missing     INTEGER NOT NULL DEFAULT 1,
    email_unreachable INTEGER NOT NULL DEFAULT 1,
    updated_at        TEXT NOT NULL
  )`,
];
