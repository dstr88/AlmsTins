-- petro_deleted (PetroTins' Deleted list; src/lib/petro-tins/deletedDdl.ts). The table is
-- created at runtime and mirrored in migrations-pg/0096_petro_deleted.sql; these are the row-level
-- policy and the web role's grant, applied by hand after the first deploy that creates it, the same
-- way 20261218_setting_changes.sql was.

DROP POLICY IF EXISTS tenant_isolation ON petro_deleted;
ALTER TABLE petro_deleted ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON petro_deleted
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

-- A copy is written once, read, and removed. Nothing changes one.
REVOKE UPDATE ON petro_deleted FROM almstins_web;
GRANT SELECT, INSERT, DELETE ON petro_deleted TO almstins_web;
