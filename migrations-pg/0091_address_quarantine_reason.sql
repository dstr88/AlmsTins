-- address_quarantine: why the user quarantined an address, and the address book entry it had
-- (Dec 17, 2026). reason is one of lookalike / unexpected / scam / other, note is the user's own
-- words; both are optional. saved_entries is JSON: the name, notes, category, network, phone number
-- and "Do not send" mark of each entry that left the address book, so a release can bring them back.
--
-- Also added lazily at runtime (src/lib/quarantineMarks.ts, which creates the table too: no earlier
-- file here did); this file is the durable mirror, and tests/lib/quarantineReason.test.ts keeps the
-- two identical. Safe to run more than once.
CREATE TABLE IF NOT EXISTS address_quarantine (
  tenant_id  TEXT NOT NULL,
  address    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, address)
);
ALTER TABLE address_quarantine ADD COLUMN IF NOT EXISTS reason TEXT, ADD COLUMN IF NOT EXISTS note TEXT, ADD COLUMN IF NOT EXISTS saved_entries TEXT;
