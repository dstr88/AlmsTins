-- own_address_suggestions (the account's record of "Find my other addresses";
-- src/lib/ownAddresses/store.ts). The table itself is created at runtime by
-- ensureOwnAddressSuggestionsTable and mirrored in migrations-pg/0083_own_address_suggestions.sql;
-- these are the row-level policy and the web role's grant, applied by hand after the first deploy
-- that creates it, the same way 20261203_account_messages.sql was. Signed-in pages read and write
-- it through almstins_web. The default privileges webRoleGrants.mjs sets already cover a table the
-- owner creates later; the GRANT below makes that explicit and is harmless when it already holds.

DROP POLICY IF EXISTS tenant_isolation ON own_address_suggestions;
ALTER TABLE own_address_suggestions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON own_address_suggestions
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON own_address_suggestions TO almstins_web;
