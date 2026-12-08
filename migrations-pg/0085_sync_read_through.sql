-- wallet_sync_state.read_through_at: the date a wallet's history has been read through on a chain.
-- Mirrors READ_THROUGH_DDL in src/lib/sync/server/readThroughColumn.ts (tests/sync/readProgress.test.ts keeps them identical).
ALTER TABLE wallet_sync_state ADD COLUMN IF NOT EXISTS read_through_at TEXT;
