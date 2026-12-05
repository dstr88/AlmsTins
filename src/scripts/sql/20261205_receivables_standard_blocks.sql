-- Receivables Standard in blocks (owner decision, Dec 5, 2026): $95 a month a block, each block
-- twelve open contracts (ten paid for, two free), any number of blocks. The blocks column is added
-- at runtime by src/lib/receivables/server/entitlements.ts (ADD_SUBSCRIPTION_BLOCKS); this file is
-- the hand setup used until Standard billing opens. Safe to run more than once.

ALTER TABLE receivables_subscriptions ADD COLUMN IF NOT EXISTS blocks INTEGER;

-- Put an account on Standard with a number of blocks (replace both values):
--
--   INSERT INTO receivables_subscriptions (tenant_id, plan, status, blocks, created_at, updated_at)
--   VALUES ('<tenant id>', 'standard', 'active', 3,
--           to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'),
--           to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
--   ON CONFLICT (tenant_id) DO UPDATE
--     SET plan = 'standard', status = 'active', blocks = EXCLUDED.blocks,
--         free_locked_at = NULL, free_locked_reason_json = NULL, updated_at = EXCLUDED.updated_at;
--
-- NULL blocks reads as one block, so a Standard row set up before Dec 5 holds twelve.
