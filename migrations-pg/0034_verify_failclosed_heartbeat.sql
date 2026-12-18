-- Verify watchman: fail-closed TTL for merchant destinations + a cron dead-man's-switch.
-- Both are also created lazily at runtime (verifyRegistry.ensureVerifyTables / cronHeartbeat);
-- this migration is the durable mirror.

-- last_confirmed_at: the last time the watchman POSITIVELY re-confirmed a destination (its
-- domain proof still vouches it, or its published page still shows it). The public lookup treats
-- a domain-anchored destination as 'verified' only while this stays within the 24h max-stale
-- window; a stale one degrades to 'claimed'. Advanced ONLY on a positive confirm, so a blind
-- monitor (source unreachable, value now JS-rendered, cron stalled) fails safe instead of
-- vouching a destination it can no longer see.
ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS last_confirmed_at TEXT;

-- cron_heartbeat: each job the clock runs records a success here; every tick checks them and emails
-- the owner when one is overdue (src/lib/cron/overdue.ts). last_alerted_at holds the next email about
-- the same job back for a day. updated_at is the last success, or when the job was first watched.
CREATE TABLE IF NOT EXISTS cron_heartbeat (
  name            TEXT PRIMARY KEY,
  last_success_at TEXT,
  last_alerted_at TEXT,
  updated_at      TEXT NOT NULL
);
