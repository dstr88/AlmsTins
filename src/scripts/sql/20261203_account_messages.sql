-- account_messages (the account's copy of each email Almstins sent it; src/lib/accountMessages.ts).
-- The table itself is created at runtime by ensureAccountMessagesTable and mirrored in
-- migrations-pg/0082_account_messages.sql; these are the row-level policy and the web role's
-- grant, applied by hand after the first deploy that creates it, the same way
-- 20260618_rls_policies.sql and 20261107_receivables_subscriptions.sql were. Signed-in pages read
-- it through almstins_web (the Vault's liquidation line); the crons write it as the owner.
-- The default privileges webRoleGrants.mjs sets already cover a table the owner creates later;
-- the GRANT below makes that explicit and is harmless when it already holds.

DROP POLICY IF EXISTS tenant_isolation ON account_messages;
ALTER TABLE account_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON account_messages
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON account_messages TO almstins_web;
