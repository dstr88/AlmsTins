-- Verify: when a plan ends (src/lib/verifyPlanEnd.ts). A destination over the smaller plan's limits
-- is paused once the 14-day notice has run (paused_at), and the merchant can pick which stay
-- (keep_at). On the plan row, ended_at is the day the notice started, pause_on the day it ends and
-- notice_sent the notice emails already sent, notice_plan the plan the notice was given for (a
-- later move to a smaller plan starts a new 14-day notice). Pausing never deletes a destination or its proof.
--
-- Also created lazily at runtime (ensureVerifyTables in src/lib/verifyRegistry.ts, PLAN_END_DDL); this
-- file is the durable mirror, and tests/verify/planEnd.test.ts keeps the two identical. Safe to run
-- more than once.
ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS paused_at TEXT;
ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS keep_at TEXT;
ALTER TABLE verify_subscriptions ADD COLUMN IF NOT EXISTS ended_at TEXT;
ALTER TABLE verify_subscriptions ADD COLUMN IF NOT EXISTS pause_on TEXT;
ALTER TABLE verify_subscriptions ADD COLUMN IF NOT EXISTS notice_sent TEXT;
ALTER TABLE verify_subscriptions ADD COLUMN IF NOT EXISTS notice_plan TEXT;
