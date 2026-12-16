-- Verify: the newest satoshi test an address passed ("Last tested"). proven_at stays the first
-- pass ("Claimed since"), so testing a wallet again never makes its claim look younger or older.
-- Null on an address nobody tested: one only a website's list stands behind (shown as Listed).
--
-- Also created lazily at runtime (ensureVerifyTables in src/lib/verifyRegistry.ts, LAST_TESTED_DDL
-- and LAST_TESTED_DATA); this file is the durable mirror, and tests/verify/walletLabels.test.ts
-- keeps the two identical. Safe to run more than once.
ALTER TABLE verify_destinations ADD COLUMN IF NOT EXISTS last_tested_at TEXT;
-- Addresses that passed the bound test before the column existed get the day they passed. A claim
-- made under the old rule has no passed bound test and gets no date.
UPDATE verify_destinations SET last_tested_at = COALESCE(c.proven_at, verify_destinations.proven_at)
  FROM verify_deposit_challenges c
  WHERE c.destination_id = verify_destinations.id AND c.tenant_id = verify_destinations.tenant_id
    AND c.rule = 'bound_v1' AND c.status = 'proven'
    AND verify_destinations.kind = 'address' AND verify_destinations.proof_status = 'proven'
    AND verify_destinations.proof_method = 'micro_deposit' AND verify_destinations.legacy_unbound = false
    AND verify_destinations.last_tested_at IS NULL;
-- Addresses an encrypted list claimed and has since dropped: nothing stands behind them, so they
-- lapse, as an address dropped from a plain file always has.
UPDATE verify_destinations SET proof_status = 'lapsed'
  WHERE kind = 'address' AND proof_method = 'roster_encrypted' AND proof_status = 'proven'
    AND proof_domain IS NULL;
