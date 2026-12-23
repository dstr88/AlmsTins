-- verify_watch_settings (the three email switches of page watching; src/lib/pageWatching/ddl.ts). The
-- table is created at runtime and mirrored in migrations-pg/0094_verify_page_watch.sql; these are the
-- row-level policy and the web role's grant, applied by hand after the first deploy that creates it,
-- the same way 20261217_wallet_risk_checks.sql was.

DROP POLICY IF EXISTS tenant_isolation ON verify_watch_settings;
ALTER TABLE verify_watch_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON verify_watch_settings
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON verify_watch_settings TO almstins_web;
