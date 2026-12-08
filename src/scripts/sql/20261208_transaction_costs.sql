-- transaction_costs (what an exchange or a network charged for a movement;
-- src/lib/costs/server/store.ts). The table itself is created at runtime by
-- ensureTransactionCostsTable and mirrored in migrations-pg/0086_transaction_costs.sql; these are
-- the row-level policy and the web role's grant, applied by hand after the first deploy that
-- creates it, the same way 20261204_own_address_suggestions.sql was. Signed-in pages read and
-- write it through almstins_web. The default privileges webRoleGrants.mjs sets already cover a
-- table the owner creates later; the GRANT below makes that explicit and is harmless when it
-- already holds.

DROP POLICY IF EXISTS tenant_isolation ON transaction_costs;
ALTER TABLE transaction_costs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON transaction_costs
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON transaction_costs TO almstins_web;
