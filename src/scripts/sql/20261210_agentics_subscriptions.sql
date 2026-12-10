-- agentics_subscriptions (Agentics paid sizes). The table itself is created at runtime by
-- ensureAgenticsSubscriptions (src/lib/agentVault/subscriptionStore.ts); these are the row-level
-- policy and the foreign key, applied by hand after the first deploy that creates it, the same
-- way 20261107_receivables_subscriptions.sql was.

DROP POLICY IF EXISTS tenant_isolation ON agentics_subscriptions;
ALTER TABLE agentics_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON agentics_subscriptions
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

ALTER TABLE agentics_subscriptions ADD CONSTRAINT fk_agentics_subscriptions_1 FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
