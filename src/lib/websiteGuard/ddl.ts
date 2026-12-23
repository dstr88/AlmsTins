/**
 * The website guard's tables. Created lazily by ensureVerifyTables (src/lib/verifyRegistry.ts);
 * durable in migrations-pg/0097_verify_website_guard.sql, the two kept identical by
 * tests/verify/websiteGuardRules.test.ts.
 *
 * Like the other Verify tables they have no row-level policy. Only the owner connection touches
 * them (server/store.ts), and nothing read here may tell one account who another one is.
 */
export const WEBSITE_GUARD_DDL: readonly string[] = [
  // One row per proven website. tenant_id is null once the account was deleted: the website stays
  // locked, with its control wallets kept only as fingerprints and no email address.
  `CREATE TABLE IF NOT EXISTS verify_websites (
    website TEXT NOT NULL PRIMARY KEY,
    tenant_id TEXT,
    wallet_1_rail TEXT,
    wallet_1_address TEXT,
    wallet_1_print TEXT NOT NULL,
    wallet_2_rail TEXT,
    wallet_2_address TEXT,
    wallet_2_print TEXT,
    second_email TEXT,
    second_email_lang TEXT,
    second_email_stop TEXT,
    proven_at TEXT NOT NULL,
    tried_told_at TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS verify_websites_tenant ON verify_websites (tenant_id)`,
  // What an account has named for a website it hasn't proven yet.
  `CREATE TABLE IF NOT EXISTS verify_website_setups (
    tenant_id TEXT NOT NULL,
    website TEXT NOT NULL,
    wallet_1_rail TEXT,
    wallet_1_address TEXT,
    wallet_1_print TEXT,
    wallet_2_rail TEXT,
    wallet_2_address TEXT,
    wallet_2_print TEXT,
    second_email TEXT,
    second_email_state TEXT,
    second_email_lang TEXT,
    second_email_link TEXT,
    second_email_stop TEXT,
    second_email_asked_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (tenant_id, website)
  )`,
  // A move, or a change to what controls a website. 'open' while something is missing, 'waiting'
  // during the 14 days, then 'done' or 'canceled'.
  `CREATE TABLE IF NOT EXISTS verify_website_changes (
    id TEXT NOT NULL PRIMARY KEY,
    website TEXT NOT NULL,
    kind TEXT NOT NULL,
    asked_by TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'open',
    slot INTEGER,
    new_wallet_rail TEXT,
    new_wallet_address TEXT,
    new_wallet_print TEXT,
    new_email TEXT,
    new_email_state TEXT,
    new_email_lang TEXT,
    new_email_link TEXT,
    new_email_stop TEXT,
    new_email_asked_at TEXT,
    confirm_links TEXT,
    confirm_sent_at TEXT,
    confirmed_by TEXT,
    started_at TEXT,
    ends_at TEXT,
    week_told_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS verify_website_changes_waiting ON verify_website_changes (website) WHERE state = 'waiting'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS verify_website_changes_open ON verify_website_changes (website, asked_by) WHERE state = 'open'`,
  // The satoshi test of a control wallet. change_id is '' while the account is still setting up.
  `CREATE TABLE IF NOT EXISTS verify_control_tests (
    id TEXT NOT NULL PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    website TEXT NOT NULL,
    change_id TEXT NOT NULL DEFAULT '',
    purpose TEXT NOT NULL,
    slot INTEGER NOT NULL DEFAULT 1,
    rail TEXT NOT NULL,
    address TEXT NOT NULL,
    canonical_address TEXT NOT NULL,
    wallet_print TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    expected_amount TEXT,
    unit TEXT,
    issued_at TEXT,
    expires_at TEXT,
    baseline TEXT,
    receiver TEXT,
    last_outcome TEXT,
    last_checked_at TEXT,
    passed_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS verify_control_tests_one ON verify_control_tests (tenant_id, website, change_id, purpose, slot)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS verify_control_tests_amount ON verify_control_tests (canonical_address, expected_amount) WHERE status = 'pending'`,
  // Emails waiting to be sent, and the ones sent. Written in the same transaction as what they tell.
  `CREATE TABLE IF NOT EXISTS verify_website_notices (
    id TEXT NOT NULL PRIMARY KEY,
    website TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    change_id TEXT NOT NULL DEFAULT '',
    recipient TEXT NOT NULL,
    to_email TEXT,
    to_lang TEXT,
    stop_token TEXT,
    kind TEXT NOT NULL,
    about TEXT NOT NULL DEFAULT '',
    ends_at TEXT,
    created_at TEXT NOT NULL,
    try_at TEXT NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0,
    sent_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS verify_website_notices_due ON verify_website_notices (try_at) WHERE sent_at IS NULL`,
  // When this account's code was last seen on the website, and whether the owner was told it is gone.
  `ALTER TABLE verify_domain_proofs ADD COLUMN IF NOT EXISTS last_seen_at TEXT`,
  `ALTER TABLE verify_domain_proofs ADD COLUMN IF NOT EXISTS missing_told_at TEXT`,
  `CREATE INDEX IF NOT EXISTS verify_domain_proofs_domain ON verify_domain_proofs (domain)`,
];
