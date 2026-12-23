-- setting_changes (the record of changed settings; src/lib/settingChanges/ddl.ts). The table is created
-- at runtime and mirrored in migrations-pg/0093_setting_changes.sql; these are the row-level policy and
-- the web role's grants, applied by hand after the first deploy that creates it, the same way
-- 20261217_wallet_risk_checks.sql was.

DROP POLICY IF EXISTS tenant_isolation ON setting_changes;
ALTER TABLE setting_changes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON setting_changes
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

-- A line can be added and, with the whole account, deleted. Only the two columns that say whether its
-- email went out can change.
REVOKE UPDATE ON setting_changes FROM almstins_web;
GRANT SELECT, INSERT, DELETE ON setting_changes TO almstins_web;
GRANT UPDATE (emailed_at, email_tried_at) ON setting_changes TO almstins_web;
