-- Almstins Verify on Tron: the satoshi test's receiver.
--
-- Tron's node refuses a TRX transfer to the sender's own address ("Cannot transfer TRX to
-- yourself."), so on Tron the test goes from the registered address to a second address the
-- owner names before the amount is drawn. The receiver is fixed with the amount, on the test
-- and in the issuance log, so a reissued amount keeps the receiver it was drawn with. Null on
-- every other chain. Almstins never suggests the receiver; the owner types an address of their
-- own.
--
-- Also created lazily at runtime (verifyRegistry.ensureVerifyTables); this migration is the
-- durable mirror.
ALTER TABLE verify_deposit_challenges ADD COLUMN IF NOT EXISTS receiver TEXT;
ALTER TABLE verify_deposit_amount_log ADD COLUMN IF NOT EXISTS receiver TEXT;
