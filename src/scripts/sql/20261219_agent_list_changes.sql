-- agent_list_changes (the record of changes to an agent's approved list; src/lib/agentVault/listStore.ts).
-- The table is created at runtime and mirrored in migrations-pg/0098_agent_list_changes.sql; these are the
-- row-level policy and the web role's grants, applied by hand after the first deploy that creates it, the
-- same way 20261218_setting_changes.sql was.

DROP POLICY IF EXISTS tenant_isolation ON agent_list_changes;
ALTER TABLE agent_list_changes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON agent_list_changes
  USING (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true));

-- A line can be added and, with the whole account, deleted. It can never be changed.
REVOKE UPDATE ON agent_list_changes FROM almstins_web;
GRANT SELECT, INSERT, DELETE ON agent_list_changes TO almstins_web;
