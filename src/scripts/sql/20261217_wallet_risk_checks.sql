-- wallet_risk_checks (the security warnings on the user's own wallets;
-- src/lib/walletRisks/server/store.ts). The table itself is created at runtime and mirrored in
-- migrations-pg/0092_wallet_risk_checks.sql; these are the row-level policy and the web role's grant,
-- applied by hand after the first deploy that creates it, the same way 20261204_own_address_suggestions.sql was.

DROP POLICY IF EXISTS tenant_isolation ON wallet_risk_checks;
ALTER TABLE wallet_risk_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON wallet_risk_checks
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON wallet_risk_checks TO almstins_web;
