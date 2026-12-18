-- petro_deleted: a copy of everything deleted in PetroTins, until its owner deletes it forever
-- (Dec 2026). Also created lazily at runtime (src/lib/petro-tins/deletedDdl.ts); this file is
-- the durable mirror, and tests/petroTins/deleted.test.ts keeps them identical. Safe to run again. The
-- row-level policy is src/scripts/sql/20261218_petro_deleted.sql.
CREATE TABLE IF NOT EXISTS petro_deleted (
    id         TEXT PRIMARY KEY,
    tenant_id  TEXT NOT NULL,
    kind       TEXT NOT NULL,
    name       TEXT NOT NULL,
    detail     TEXT NOT NULL,
    item_table TEXT NOT NULL,
    item_id    TEXT NOT NULL,
    parents    TEXT NOT NULL,
    kept       TEXT NOT NULL,
    deleted_at TEXT NOT NULL
  );
CREATE INDEX IF NOT EXISTS petro_deleted_account ON petro_deleted (tenant_id, deleted_at);
