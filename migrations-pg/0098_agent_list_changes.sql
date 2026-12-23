-- agent_list_changes: the record of changes to an agent's approved list (Agentics, Dec 2026). One line
-- for each address added, removed, changed, or flagged by our own checks. Lines are only ever added.
-- Also created lazily at runtime (src/lib/agentVault/listStore.ts); this file is the durable mirror, and
-- tests/agentics/guards.test.ts keeps them identical. Running it again changes nothing. The row-level
-- policy is src/scripts/sql/20261219_agent_list_changes.sql.
CREATE TABLE IF NOT EXISTS agent_list_changes (
    id                 TEXT NOT NULL PRIMARY KEY,
    tenant_id          TEXT NOT NULL,
    tin_id             TEXT NOT NULL,
    happened_at        TEXT NOT NULL,
    change             TEXT NOT NULL CHECK (change IN ('added', 'removed', 'changed', 'flagged')),
    source             TEXT NOT NULL CHECK (source IN ('list', 'agent_removed', 'agent_check')),
    chain              TEXT NOT NULL,
    old_destination_id TEXT,
    old_address        TEXT,
    new_destination_id TEXT,
    new_address        TEXT,
    label              TEXT,
    actor_user_id      TEXT,
    actor_email        TEXT,
    confirmed_by       TEXT CHECK (confirmed_by IN ('call', 'in_person', 'payment_or_signature', 'document', 'not_confirmed')),
    reason             TEXT,
    checks_json        TEXT
  );
CREATE INDEX IF NOT EXISTS agent_list_changes_tin ON agent_list_changes (tenant_id, tin_id, happened_at, id);
