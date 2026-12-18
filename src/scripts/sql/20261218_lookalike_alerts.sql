-- lookalike_alert_accounts and lookalike_alerts (the look-alike address emails;
-- src/lib/lookalikeAlerts/ddl.ts). The tables are created at runtime and mirrored in
-- migrations-pg/0095_lookalike_alerts.sql; these are the row-level policies and the web role's grants,
-- applied by hand after the first deploy that creates them, the same way
-- 20261217_wallet_risk_checks.sql was.

DROP POLICY IF EXISTS tenant_isolation ON lookalike_alert_accounts;
ALTER TABLE lookalike_alert_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON lookalike_alert_accounts
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON lookalike_alert_accounts TO almstins_web;

DROP POLICY IF EXISTS tenant_isolation ON lookalike_alerts;
ALTER TABLE lookalike_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON lookalike_alerts
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON lookalike_alerts TO almstins_web;
