-- petro_tin_balances (PetroTins' cards and loans, month by month; src/lib/petro-tins/balancesDdl.ts).
-- The table is created at runtime and mirrored in migrations-pg/0099_petro_tin_balances.sql; these are
-- the row-level policy and the web role's grant, applied by hand after the first deploy that creates
-- it, the same way 20261218_petro_deleted.sql was. Safe to run again.

DROP POLICY IF EXISTS tenant_isolation ON petro_tin_balances;
ALTER TABLE petro_tin_balances ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON petro_tin_balances
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON petro_tin_balances TO almstins_web;
