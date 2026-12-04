-- address_labels.do_not_send: the user's "Do not send" mark on a saved address (Dec 4, 2026).
-- 1 = marked: the address book draws the row with a red border, the details window shows a red
-- banner, and the Wallet & Site Checker warns a signed-in user who checks the address. The
-- address keeps its category, so an exchange stays an exchange for matching.
--
-- Also added lazily at runtime (ensureDoNotSendColumn in src/lib/addressLabels/doNotSend.ts);
-- this file is the durable mirror, and tests/addressLabels/doNotSend.test.ts keeps the two
-- identical. Safe to run more than once.
ALTER TABLE address_labels ADD COLUMN IF NOT EXISTS do_not_send INTEGER NOT NULL DEFAULT 0;
