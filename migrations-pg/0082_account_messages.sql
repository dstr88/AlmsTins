-- account_messages: Almstins' own copy of each email it sends an account about the account's own
-- data (the Aave liquidation notice first), with the hand-off result: the subject and text as sent,
-- the address, the language and template version, and sent (with the mail server's message id),
-- failed (with a short error class, never the server's line) or mail_unconfigured. A failed row is
-- retried by the next daily check on the same row, up to three attempts within seven days. read_at
-- is for the Messages inbox that follows. Until Dec 3, 2026 a notice that failed to send left no
-- trace outside the server log.
--
-- Also created lazily at runtime (ensureAccountMessagesTable in src/lib/accountMessages.ts); this
-- file is the durable mirror, and tests/messages/accountMessages.test.ts keeps the two identical.
-- Tenant-scoped: the row-level policy is in src/scripts/sql/20261203_account_messages.sql. Safe to
-- run more than once.
CREATE TABLE IF NOT EXISTS account_messages (
    id               TEXT PRIMARY KEY,
    tenant_id        TEXT NOT NULL,
    user_id          TEXT NOT NULL,
    kind             TEXT NOT NULL,
    ref              TEXT,
    refs_json        TEXT,
    subject          TEXT NOT NULL,
    body_text        TEXT NOT NULL,
    lang             TEXT NOT NULL,
    template_version TEXT NOT NULL,
    sent_to          TEXT NOT NULL,
    status           TEXT NOT NULL,
    created_at       TEXT NOT NULL,
    attempted_at     TEXT NOT NULL,
    attempt          INTEGER NOT NULL DEFAULT 1,
    message_id       TEXT,
    error            TEXT,
    read_at          TEXT
  );
CREATE INDEX IF NOT EXISTS account_messages_unread ON account_messages (tenant_id, user_id, read_at);
CREATE INDEX IF NOT EXISTS account_messages_ref ON account_messages (tenant_id, kind, ref);
