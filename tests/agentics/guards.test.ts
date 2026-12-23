import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { brightLineViolations } from '../helpers/brightLineWording';

/**
 * Standing guards on the Agent Vault's files: the schema file and the code agree, the Vault keeps
 * to the bright lines (read-only, no custody, never in the transaction path; soft delete only;
 * not tax software), and its words keep the product's verb discipline. These read source, so they
 * fail the day someone adds a statement or an import that breaks a rule, not the day it is noticed.
 */

// store.ts imports the database; nothing here runs a query.
vi.mock('@/lib/db', () => ({ db: { execute: async () => { throw new Error('no database in this test'); } } }));

const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

const walk = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};
const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join('/');

/** Every file that is part of the Vault, as the repo has it today. */
const VAULT_FILES = [
  ...walk(path.join(ROOT, 'src/lib/agentVault')),
  ...walk(path.join(ROOT, 'src/pages/api/agentics')),
  path.join(ROOT, 'src/lib/agenticsAccess.ts'),
  path.join(ROOT, 'src/lib/agenticsFlag.mjs'),
  path.join(ROOT, 'migrations-pg/0050_agent_vault.sql'),
  path.join(ROOT, 'migrations-pg/0051_agent_events.sql'),
  path.join(ROOT, 'migrations-pg/0052_agent_watch_cursors.sql'),
  path.join(ROOT, 'migrations-pg/0053_agent_reports.sql'),
  path.join(ROOT, 'migrations-pg/0054_agent_report_delivery.sql'),
  path.join(ROOT, 'migrations-pg/0055_agent_events_feed_index.sql'),
  path.join(ROOT, 'migrations-pg/0065_agent_wallet_cursors.sql'),
  path.join(ROOT, 'migrations-pg/0066_agent_established_alerts.sql'),
  path.join(ROOT, 'migrations-pg/0067_agent_warm_addresses.sql'),
  path.join(ROOT, 'migrations-pg/0068_agent_daily_prices.sql'),
  path.join(ROOT, 'migrations-pg/0069_agent_events_wallet_index.sql'),
  path.join(ROOT, 'migrations-pg/0071_agent_wallet_reads.sql'),
  path.join(ROOT, 'migrations-pg/0098_agent_list_changes.sql'),
  path.join(ROOT, 'src/pages/api/cron/sync-agent-wallets.ts'),
  path.join(ROOT, 'src/pages/api/cron/agent-reports.ts'),
  path.join(ROOT, 'src/i18n/emails/agentReport.ts'),
  ...walk(path.join(ROOT, 'src/components/agentics')),
  ...walk(path.join(ROOT, 'src/pages/dashboard/agentics')),
].map(rel).sort();

/** SQL comments out, whitespace collapsed, spaces inside parentheses and before commas dropped. */
const squash = (sql: string) =>
  sql.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').replace(/ ,/g, ',').trim();

describe('the schema file and the code create the same tables', () => {
  it('migrations-pg/0050_agent_vault.sql holds exactly the statements ensureAgentVaultTables runs, in order', async () => {
    const { AGENT_VAULT_DDL } = await import('../../src/lib/agentVault/store');
    const statements = squash(read('migrations-pg/0050_agent_vault.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_VAULT_DDL.map(squash));
  });

  it('is the next migration after 0049, and the only 0050', () => {
    const files = readdirSync(path.join(ROOT, 'migrations-pg')).sort();
    expect(files.filter((f) => f.startsWith('0050'))).toEqual(['0050_agent_vault.sql']);
    expect(files).toContain('0049_wallet_identity.sql');
  });

  it('the ledger is the next one after that, and the only 0051', () => {
    const files = readdirSync(path.join(ROOT, 'migrations-pg')).sort();
    expect(files.filter((f) => f.startsWith('0051'))).toEqual(['0051_agent_events.sql']);
  });

  it('the watcher cursors are 0052, the only 0052', () => {
    const files = readdirSync(path.join(ROOT, 'migrations-pg')).sort();
    expect(files.filter((f) => f.startsWith('0052'))).toEqual(['0052_agent_watch_cursors.sql']);
  });

  it('the operator reports are 0053, the only 0053', () => {
    const files = readdirSync(path.join(ROOT, 'migrations-pg')).sort();
    expect(files.filter((f) => f.startsWith('0053'))).toEqual(['0053_agent_reports.sql']);
  });

  it('report delivery is 0054, the only 0054; the feed\'s index is 0055, the only 0055; the only migrations numbered higher are the door\'s 0060 and 0061, the counterparty column\'s 0062, the tax allocation table\'s 0063, the receivables notices\' 0064, the Vault\'s per-wallet cursors, 0065, its Established email switch, 0066, its warm-address cache, 0067, its daily price table, 0068, the wallet windows\' index, 0069, the door\'s activity columns, 0070, and the Vault\'s daily-pass reads, 0071', () => {
    const files = readdirSync(path.join(ROOT, 'migrations-pg')).sort();
    expect(files.filter((f) => f.startsWith('0054'))).toEqual(['0054_agent_report_delivery.sql']);
    expect(files.filter((f) => f.startsWith('0055'))).toEqual(['0055_agent_events_feed_index.sql']);
    // The Vault's range is 0050 to 0059 and ends at 0055; the free-signup door's table is 0060
    // (migrations-pg/0060_agentics_signups.sql, not part of the Vault) and 0061 adds the two columns of its opening email.
    // 0062 adds counterparty_address to import_transactions and sui_transactions (address history, not the Vault).
    // 0063 is the owner's January 1, 2025 tax allocation table (tax, not the Vault).
    // 0064 is the receivables aging-notice log and opt-out tables (receivables A4, not the Vault).
    // 0065 is the Vault again: the per-wallet watcher cursor of slice 8 (every outflow), which replaces 0052's per-pair cursor.
    // 0066 adds the Established email switch to the delivery settings.
    // 0067 is the Vault's warm-address cache for the keyed check's screening.
    // 0068 is the Vault's daily price table: one USD price per coin and day, filled after a transfer is recorded.
    // 0069 is the index the Wallets page reads one wallet's transfers in one direction by.
    // 0070 adds country and last_seen_at to the door's signup table, for the admin page (not the Vault).
    // 0071 is the Vault's daily pass of the chain read: one row per wallet saying when it was last read, and in which pass.
    // 0072 is Verify's cross-account guard for platform lists: conflict columns on the mirror (not the Vault).
    // 0073 is the same guard's merchant-side mark, platform_listed_at on a destination (not the Vault).
    // 0074 adds last_login_service and last_login_country to auth_users: the owner's last-logins list (not the Vault).
    // 0075 is the milestone desk's download links: one row per link, the token kept as its hash (not the Vault).
    // 0076 adds milestone_id to cairn_share_links: a link limited to one milestone (not the Vault).
    // 0077 adds signup_service and last_active_on to auth_users: the owner's New accounts list (not the Vault).
    // 0078 is the pre-send check's per-day count: day, caller kind and answer, nothing about a call (not the Vault).
    // 0079 adds leg to Wallet Watcher's transactions and keys a row by its movement (not the Vault).
    // 0080 drops the hand-made one-row-per-hash rule on transactions; 0081 puts wallet_sync_state.last_run_at in one format (not the Vault).
    // 0082 is account_messages, the account's copy of each email Almstins sent it, the liquidation notice first (not the Vault).
    // 0083 is own_address_suggestions, the record of "Find my other addresses" on Bitcoin and Litecoin wallets (not the Vault).
    // 0084 is address_labels.do_not_send, the user's own "Do not send" mark on a saved address (not the Vault).
    // 0085 is wallet_sync_state.read_through_at, how far each wallet's history has been read (not the Vault).
    // 0086 is transaction_costs, what an exchange or a network charged for a movement, kept as its own record (not the Vault).
    // 0087 is the signature checkpoints, the hourly Bitcoin timestamp over every new signature (not the Vault).
    // 0088 is Verify's Tron receiver: the second address a Tron satoshi test goes to (not the Vault).
    // 0089 is Verify's plan end: the paused and kept marks, and the notice's dates (not the Vault).
    // 0090 is Verify's last_tested_at, the newest satoshi test a wallet passed (not the Vault).
    // 0092 is the last security check of each of the user's own wallets (not the Vault).
    // 0096 is PetroTins' Deleted list (not the Vault).
    // 0097 is Verify's one account per website (not the Vault).
    // 0098 is the Vault's record of changes to the approved lists.
    // 0099 is the receivables desk's later answers for claims recorded without the duplicate check.
    // Nothing else sits above 0055.
    expect(files.filter((f) => /^\d{4}_/.test(f) && Number(f.slice(0, 4)) > 55)).toEqual(['0060_agentics_signups.sql', '0061_agentics_signups_opening.sql', '0062_counterparty_address.sql', '0063_tax_wallet_allocation_override.sql', '0064_receivable_notices.sql', '0065_agent_wallet_cursors.sql', '0066_agent_established_alerts.sql', '0067_agent_warm_addresses.sql', '0068_agent_daily_prices.sql', '0069_agent_events_wallet_index.sql', '0070_agentics_signups_activity.sql', '0071_agent_wallet_reads.sql', '0072_verify_mirror_conflicts.sql', '0073_verify_destination_platform_listed.sql', '0074_auth_last_login_service.sql', '0075_cairn_share_links.sql', '0076_cairn_share_milestone.sql', '0077_auth_signup_service_last_active.sql', '0078_verify_check_counts.sql', '0079_transaction_legs.sql', '0080_drop_transactions_hash_chain_key.sql', '0081_sync_run_at_format.sql', '0082_account_messages.sql', '0083_own_address_suggestions.sql', '0084_address_label_do_not_send.sql', '0085_sync_read_through.sql', '0086_transaction_costs.sql', '0087_signature_checkpoints.sql', '0088_verify_tron_receiver.sql', '0089_verify_plan_end.sql', '0090_verify_last_tested.sql', '0091_address_quarantine_reason.sql', '0092_wallet_risk_checks.sql', '0093_setting_changes.sql', '0094_verify_page_watch.sql', '0095_lookalike_alerts.sql', '0096_petro_deleted.sql', '0097_verify_website_guard.sql', '0098_agent_list_changes.sql', '0099_receivable_claim_rechecks.sql']);
  });

  it('every table is keyed by tenant_id, and soft-deletes with deleted_at', async () => {
    const { AGENT_VAULT_DDL } = await import('../../src/lib/agentVault/store');
    const tables = AGENT_VAULT_DDL.filter((s) => /^CREATE TABLE/.test(s));
    expect(tables).toHaveLength(3);
    for (const sql of tables) {
      expect(sql).toMatch(/\btenant_id\s+TEXT NOT NULL\b/);
      expect(sql).toMatch(/\bdeleted_at\s+TEXT\b/);
    }
  });

  it('has the columns the design names', async () => {
    const { AGENT_VAULT_DDL } = await import('../../src/lib/agentVault/store');
    const cols = (table: string) =>
      [...(AGENT_VAULT_DDL.find((s) => s.includes(`EXISTS ${table} (`)) ?? '').matchAll(/^\s{4}(\w+)\s/gm)].map((m) => m[1]);
    expect(cols('agent_tins')).toEqual(['id', 'tenant_id', 'label', 'agent_key_id', 'created_at', 'deleted_at']);
    expect(cols('agent_wallets')).toEqual(['id', 'tenant_id', 'tin_id', 'chain', 'address', 'created_at', 'deleted_at']);
    expect(cols('agent_destinations')).toEqual([
      'id', 'tenant_id', 'tin_id', 'chain', 'address', 'label', 'trust_status', 'trust_checked_at', 'trust_detail_json', 'created_at', 'deleted_at',
    ]);
  });

  it('limits trust_status to the three statuses in the table itself', async () => {
    const { AGENT_VAULT_DDL } = await import('../../src/lib/agentVault/store');
    const { TRUST_STATUSES } = await import('../../src/lib/agentVault/trustPolicy');
    const sql = AGENT_VAULT_DDL.find((s) => s.includes('agent_destinations (')) ?? '';
    const listed = [...(sql.match(/CHECK \(trust_status IN \(([^)]*)\)\)/)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
    expect(listed.sort()).toEqual([...TRUST_STATUSES].sort());
    expect(sql).toMatch(/trust_status\s+TEXT NOT NULL DEFAULT 'pending'/);
  });
});

describe('the ledger schema file and the code create the same table', () => {
  it('migrations-pg/0051_agent_events.sql holds exactly the statements ensureAgentEventsTable runs, in order', async () => {
    const { AGENT_EVENTS_DDL } = await import('../../src/lib/agentVault/events');
    const statements = squash(read('migrations-pg/0051_agent_events.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_EVENTS_DDL.map(squash));
  });

  it('is keyed by tenant_id, is never soft-deleted (it is append-only), and has the columns the design names', async () => {
    const { AGENT_EVENTS_DDL } = await import('../../src/lib/agentVault/events');
    const table = AGENT_EVENTS_DDL.find((s) => /^CREATE TABLE/.test(s)) ?? '';
    expect(table).toMatch(/\btenant_id\s+TEXT NOT NULL\b/);
    expect(table).not.toMatch(/\bdeleted_at\b/);
    expect(table).toMatch(/\boccurred_at\s+TEXT NOT NULL\b/);
    const cols = [...table.matchAll(/^\s{4}(\w+)\s/gm)].map((m) => m[1]).filter((c) => c !== 'CHECK');
    expect(cols).toEqual([
      'id', 'tenant_id', 'tin_id', 'kind', 'address', 'chain', 'answer', 'registry', 'status', 'key_id', 'source_ip',
      'tx_hash', 'direction', 'wallet', 'amount', 'asset', 'asset_contract', 'usd_value', 'block_number',
      'detail_json', 'occurred_at', 'created_at',
    ]);
  });

  it('refuses, in the table itself, a transaction stored without its facts', async () => {
    const { AGENT_EVENTS_DDL } = await import('../../src/lib/agentVault/events');
    const table = AGENT_EVENTS_DDL.find((s) => /^CREATE TABLE/.test(s)) ?? '';
    const rule = table.match(/^\s{4}CHECK \(kind <> 'transaction' OR \(([^)]*)\)\)/m)?.[1] ?? '';
    for (const col of ['chain', 'tx_hash', 'direction', 'wallet', 'amount', 'asset']) {
      expect(rule, col).toMatch(new RegExp(`\\b${col} IS NOT NULL\\b`));
    }
    expect(table).toMatch(/CHECK \(direction IN \('in', 'out'\)\)/);
  });

  it('limits kind, answer and registry to the words the code uses, in the table itself', async () => {
    const { AGENT_EVENTS_DDL, EVENT_KINDS, VAULT_ANSWERS, REGISTRY_VERDICTS } = await import('../../src/lib/agentVault/events');
    const table = AGENT_EVENTS_DDL.find((s) => /^CREATE TABLE/.test(s)) ?? '';
    const listed = (col: string) =>
      [...(table.match(new RegExp(`CHECK \\(${col} IN \\(([^)]*)\\)\\)`))?.[1] ?? '').matchAll(/'([\w-]+)'/g)].map((m) => m[1]);
    expect(listed('kind').sort()).toEqual([...EVENT_KINDS].sort());
    expect(listed('answer').sort()).toEqual([...VAULT_ANSWERS].sort());
    expect(listed('registry').sort()).toEqual([...REGISTRY_VERDICTS].sort());
  });

  it('the four verify-statuses are the four the design names', async () => {
    const { VAULT_ANSWERS } = await import('../../src/lib/agentVault/events');
    expect([...VAULT_ANSWERS]).toEqual(['proven', 'consistent-with-history', 'flagged', 'unknown']);
  });
});

describe('the wallet windows\' index file and the code create the same index', () => {
  it('migrations-pg/0069_agent_events_wallet_index.sql holds exactly the statements ensureWalletIndex runs, in order', async () => {
    const { AGENT_EVENTS_WALLET_DDL } = await import('../../src/lib/agentVault/events');
    const statements = squash(read('migrations-pg/0069_agent_events_wallet_index.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_EVENTS_WALLET_DDL.map(squash));
  });

  it('is one index on the ledger, led by tenant_id and the agent, on transfers only', async () => {
    const { AGENT_EVENTS_WALLET_DDL, AGENT_EVENTS_WALLET_INDEX } = await import('../../src/lib/agentVault/events');
    expect(AGENT_EVENTS_WALLET_DDL).toHaveLength(1);
    expect(squash(AGENT_EVENTS_WALLET_DDL[0])).toBe(
      `CREATE INDEX IF NOT EXISTS ${AGENT_EVENTS_WALLET_INDEX} ON agent_events (tenant_id, tin_id, wallet, direction, occurred_at, id) WHERE kind = 'transaction'`,
    );
  });
});

describe('the feed index file and the code create the same index', () => {
  it('migrations-pg/0055_agent_events_feed_index.sql holds exactly the statements ensureFeedIndex runs, in order', async () => {
    const { AGENT_EVENTS_FEED_DDL } = await import('../../src/lib/agentVault/events');
    const statements = squash(read('migrations-pg/0055_agent_events_feed_index.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_EVENTS_FEED_DDL.map(squash));
  });

  it('is an index and nothing else, on the ledger and nothing else, led by tenant_id, and safe to run twice', async () => {
    const { AGENT_EVENTS_FEED_DDL, AGENT_EVENTS_FEED_INDEX } = await import('../../src/lib/agentVault/events');
    expect(AGENT_EVENTS_FEED_DDL).toHaveLength(1);
    expect(squash(AGENT_EVENTS_FEED_DDL[0])).toBe(`CREATE INDEX IF NOT EXISTS ${AGENT_EVENTS_FEED_INDEX} ON agent_events (tenant_id, created_at, id)`);
  });

  it('is not in the ledger\'s own list: that list is migration 0051 word for word, and 0051 has already run', async () => {
    const { AGENT_EVENTS_DDL, AGENT_EVENTS_FEED_INDEX } = await import('../../src/lib/agentVault/events');
    expect(AGENT_EVENTS_DDL.join('\n')).not.toContain(AGENT_EVENTS_FEED_INDEX);
  });
});

describe('the watcher cursor schema file and the code create the same table', () => {
  it('migrations-pg/0052_agent_watch_cursors.sql holds exactly the statements ensureAgentWatchTables runs, in order', async () => {
    const { AGENT_WATCH_DDL } = await import('../../src/lib/agentVault/watchState');
    const statements = squash(read('migrations-pg/0052_agent_watch_cursors.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_WATCH_DDL.map(squash));
  });

  it('is keyed by tenant_id and is bookkeeping only: one row per wallet and destination pair', async () => {
    const { AGENT_WATCH_DDL } = await import('../../src/lib/agentVault/watchState');
    const table = AGENT_WATCH_DDL.find((s) => /^CREATE TABLE/.test(s)) ?? '';
    expect(table).toMatch(/\btenant_id\s+TEXT NOT NULL\b/);
    expect(table).toMatch(/PRIMARY KEY \(tenant_id, wallet_id, destination_id\)/);
    const cols = [...table.matchAll(/^\s{4}(\w+)\s/gm)].map((m) => m[1]).filter((c) => c !== 'PRIMARY');
    expect(cols).toEqual(['tenant_id', 'tin_id', 'wallet_id', 'destination_id', 'through_at', 'updated_at']);
  });

  it('is removed with the account, before the tins', async () => {
    const { TENANT_TABLES } = await import('../../src/lib/accountDeleteTables');
    const at = (t: string) => (TENANT_TABLES as readonly string[]).indexOf(t);
    expect(at('agent_watch_cursors')).toBeGreaterThanOrEqual(0);
    expect(at('agent_watch_cursors')).toBeLessThan(at('agent_tins'));
  });

  it('is read-only since slice 8: nothing in src writes the pair table any more', () => {
    const writers = VAULT_FILES.filter((f) => f.startsWith('src/')).filter((f) => /(INSERT INTO|UPDATE|DELETE FROM)\s+agent_watch_cursors\b/.test(read(f)));
    expect(writers).toEqual([]);
  });
});

describe('the per-wallet cursor schema file and the code create the same table (slice 8)', () => {
  it('migrations-pg/0065_agent_wallet_cursors.sql holds exactly the statements ensureAgentWatchTables runs for it, in order', async () => {
    const { AGENT_WALLET_CURSORS_DDL } = await import('../../src/lib/agentVault/watchState');
    const statements = squash(read('migrations-pg/0065_agent_wallet_cursors.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_WALLET_CURSORS_DDL.map(squash));
  });

  it('is keyed by tenant_id and is bookkeeping only: one row per wallet', async () => {
    const { AGENT_WALLET_CURSORS_DDL } = await import('../../src/lib/agentVault/watchState');
    const table = AGENT_WALLET_CURSORS_DDL.find((s) => /^CREATE TABLE/.test(s)) ?? '';
    expect(table).toMatch(/\btenant_id\s+TEXT NOT NULL\b/);
    expect(table).toMatch(/PRIMARY KEY \(tenant_id, wallet_id\)/);
    const cols = [...table.matchAll(/^\s{4}(\w+)\s/gm)].map((m) => m[1]).filter((c) => c !== 'PRIMARY');
    expect(cols).toEqual(['tenant_id', 'tin_id', 'wallet_id', 'through_at', 'updated_at']);
  });

  it('is removed with the account, before the tins', async () => {
    const { TENANT_TABLES } = await import('../../src/lib/accountDeleteTables');
    const at = (t: string) => (TENANT_TABLES as readonly string[]).indexOf(t);
    expect(at('agent_wallet_cursors')).toBeGreaterThanOrEqual(0);
    expect(at('agent_wallet_cursors')).toBeLessThan(at('agent_tins'));
  });
});

describe('the daily-pass schema file and the code create the same table', () => {
  it('migrations-pg/0071_agent_wallet_reads.sql holds exactly the statements ensureAgentWalletReadsTable runs, in order', async () => {
    const { AGENT_WALLET_READS_DDL } = await import('../../src/lib/agentVault/syncPass');
    const statements = squash(read('migrations-pg/0071_agent_wallet_reads.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_WALLET_READS_DDL.map(squash));
  });

  it('is removed with the account, before the tins', async () => {
    const { TENANT_TABLES } = await import('../../src/lib/accountDeleteTables');
    const at = (t: string) => (TENANT_TABLES as readonly string[]).indexOf(t);
    expect(at('agent_wallet_reads')).toBeGreaterThanOrEqual(0);
    expect(at('agent_wallet_reads')).toBeLessThan(at('agent_tins'));
  });
});

describe('the reports schema file and the code create the same table', () => {
  it('migrations-pg/0053_agent_reports.sql holds exactly the statements ensureAgentReportsTable runs, in order', async () => {
    const { AGENT_REPORTS_DDL } = await import('../../src/lib/agentVault/reportStore');
    const statements = squash(read('migrations-pg/0053_agent_reports.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_REPORTS_DDL.map(squash));
  });

  it('is keyed by tenant_id, is never soft-deleted (it is append-only), and has the columns the design names', async () => {
    const { AGENT_REPORTS_DDL } = await import('../../src/lib/agentVault/reportStore');
    const table = AGENT_REPORTS_DDL.find((s) => /^CREATE TABLE/.test(s)) ?? '';
    expect(table).toMatch(/\btenant_id\s+TEXT NOT NULL\b/);
    expect(table).not.toMatch(/\bdeleted_at\b/);
    const cols = [...table.matchAll(/^\s{4}(\w+)\s/gm)].map((m) => m[1]).filter((c) => c !== 'CHECK');
    expect(cols).toEqual([
      'id', 'tenant_id', 'tin_id', 'period_start', 'period_end', 'version', 'generated_at', 'content_hash', 'summary_json',
      'merkle_root', 'leaf_count', 'signing_key_id', 'signature_hex', 'manifest_json', 'created_at',
    ]);
  });

  it('makes a version number unique per account, tin and period, in the table itself', async () => {
    const { AGENT_REPORTS_DDL } = await import('../../src/lib/agentVault/reportStore');
    expect(AGENT_REPORTS_DDL.some((s) => /^CREATE UNIQUE INDEX IF NOT EXISTS \w+ ON agent_reports \(tenant_id, tin_id, period_start, version\)$/.test(squash(s)))).toBe(true);
    // The insert's conflict target is that same key, so a taken version is skipped, never overwritten.
    expect(read('src/lib/agentVault/reportStore.ts')).toMatch(/ON CONFLICT \(tenant_id, tin_id, period_start, version\) DO NOTHING/);
  });
});

describe('the Established email switch: the schema file and the code add the same column', () => {
  it('migrations-pg/0066_agent_established_alerts.sql holds exactly the statement ensureAgentDeliveryTables runs for it', async () => {
    const { AGENT_ESTABLISHED_ALERTS_DDL } = await import('../../src/lib/agentVault/deliveryStore');
    const statements = squash(read('migrations-pg/0066_agent_established_alerts.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_ESTABLISHED_ALERTS_DDL.map(squash));
    expect(statements).toEqual(['ALTER TABLE agent_report_settings ADD COLUMN IF NOT EXISTS established_alerts INTEGER NOT NULL DEFAULT 0']);
  });

  it('the alert reads the switch only for an established answer: the others have none', () => {
    const src = read('src/lib/agentVault/alerts.ts');
    expect(src).toContain("if (info.kind === 'established' && !(await readSettings(info.tenantId)).establishedAlerts) return 'not_turned_on';");
    expect(src.match(/readSettings\(/g)).toHaveLength(1);
  });
});

describe('the daily price table: the schema file and the code create the same table', () => {
  it('migrations-pg/0068_agent_daily_prices.sql holds exactly the statements ensureDailyPricesTable runs, in order', async () => {
    const { AGENT_DAILY_PRICES_DDL } = await import('../../src/lib/agentVault/dailyPrices');
    const statements = squash(read('migrations-pg/0068_agent_daily_prices.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_DAILY_PRICES_DDL.map(squash));
  });

  it('is public market data, one row per coin and day: no account, no wallet, no amount', async () => {
    const { AGENT_DAILY_PRICES_DDL } = await import('../../src/lib/agentVault/dailyPrices');
    const [table] = AGENT_DAILY_PRICES_DDL;
    expect(table).toMatch(/PRIMARY KEY \(coin_id, day\)/);
    expect(table).not.toMatch(/tenant|wallet|address|amount|tin_id|agent_id/i);
  });

  it('is written once per row and never changed: an insert that keeps a row already there, and no update', () => {
    const src = read('src/lib/agentVault/dailyPrices.ts');
    expect(src).toContain('ON CONFLICT (coin_id, day) DO NOTHING');
    expect(src).not.toMatch(/UPDATE\s+agent_daily_prices/i);
    expect(src).not.toMatch(/UPDATE\s+agent_events/i);
  });
});

describe('the warm-address cache: the schema file and the code create the same table', () => {
  it('migrations-pg/0067_agent_warm_addresses.sql holds exactly the statements ensureWarmCacheTable runs, in order', async () => {
    const { AGENT_WARM_ADDRESSES_DDL } = await import('../../src/lib/agentVault/warmCache');
    const statements = squash(read('migrations-pg/0067_agent_warm_addresses.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_WARM_ADDRESSES_DDL.map(squash));
  });

  it('is keyed by account and address, and leaves by a mark (evicted_at), never a delete', async () => {
    const { AGENT_WARM_ADDRESSES_DDL } = await import('../../src/lib/agentVault/warmCache');
    const [table] = AGENT_WARM_ADDRESSES_DDL;
    expect(table).toMatch(/tenant_id\s+TEXT NOT NULL/);
    expect(table).toMatch(/PRIMARY KEY \(tenant_id, address\)/);
    expect(table).toMatch(/evicted_at\s+TEXT,/);
    // It holds when a screening was made and last used, and nothing about what was screened or paid.
    expect(table).not.toMatch(/amount|label|usd|name|hits|detail/i);
  });

  it('is removed with the account', () => {
    expect(read('src/lib/accountDeleteTables.ts')).toContain("'agent_warm_addresses', 'agent_alert_claims',");
  });
});

describe('the delivery schema file and the code create the same tables', () => {
  it('migrations-pg/0054_agent_report_delivery.sql holds exactly the statements ensureAgentDeliveryTables runs, in order', async () => {
    const { AGENT_DELIVERY_DDL } = await import('../../src/lib/agentVault/deliveryStore');
    const statements = squash(read('migrations-pg/0054_agent_report_delivery.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_DELIVERY_DDL.map(squash));
  });

  it('both tables are keyed by tenant_id, and settings are per account (one row each)', async () => {
    const { AGENT_DELIVERY_DDL } = await import('../../src/lib/agentVault/deliveryStore');
    const tables = AGENT_DELIVERY_DDL.filter((s) => /^CREATE TABLE/.test(s));
    expect(tables).toHaveLength(2);
    for (const sql of tables) expect(sql).toMatch(/\btenant_id\s+TEXT NOT NULL\b/);
    const settings = tables.find((s) => s.includes('agent_report_settings')) ?? '';
    expect(settings).toMatch(/tenant_id\s+TEXT NOT NULL PRIMARY KEY/);
    expect(settings).toMatch(/cadence\s+TEXT NOT NULL DEFAULT 'off'/);
    expect(settings).toMatch(/alerts\s+INTEGER NOT NULL DEFAULT 0/);
    const claims = tables.find((s) => s.includes('agent_alert_claims')) ?? '';
    expect(claims).toMatch(/PRIMARY KEY \(tenant_id, tin_id, address\)/);
  });

  it('limits the cadence to the words the code uses, in the table itself, and everything starts off', async () => {
    const { AGENT_DELIVERY_DDL, CADENCES } = await import('../../src/lib/agentVault/deliveryStore');
    const settings = AGENT_DELIVERY_DDL.find((s) => s.includes('agent_report_settings (')) ?? '';
    const listed = [...(settings.match(/CHECK \(cadence IN \(([^)]*)\)\)/)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
    expect(listed.sort()).toEqual([...CADENCES].sort());
    expect(CADENCES[0]).toBe('off');
  });

  it('are removed with the account, before the tin', async () => {
    const { TENANT_TABLES } = await import('../../src/lib/accountDeleteTables');
    const at = (t: string) => (TENANT_TABLES as readonly string[]).indexOf(t);
    for (const table of ['agent_report_settings', 'agent_alert_claims']) {
      expect(at(table), table).toBeGreaterThanOrEqual(0);
      expect(at(table), table).toBeLessThan(at('agent_tins'));
    }
  });

  it('one place touches the mailer, and only the two delivery files use that place: the digest (off until turned on) and the alert (always for an answer that is not proven or established, and for established only when turned on)', () => {
    // The shared mailer is reached through the Vault's own sender, which fails when nothing could be sent.
    const touchesSharedMailer = VAULT_FILES.filter((f) => /@\/lib\/email'|\bsendMail\(/.test(read(f))).sort();
    expect(touchesSharedMailer).toEqual(['src/lib/agentVault/mailer.ts']);
    const usesVaultSender = VAULT_FILES.filter((f) => f !== 'src/lib/agentVault/mailer.ts' && /\bsendVaultMail\b|\.\/mailer'/.test(read(f))).sort();
    expect(usesVaultSender).toEqual(['src/lib/agentVault/alerts.ts', 'src/lib/agentVault/reportJob.ts']);
  });
});

describe('the report migrations say what they mean about running twice', () => {
  it.each(['migrations-pg/0053_agent_reports.sql', 'migrations-pg/0054_agent_report_delivery.sql'])('%s says it is idempotent, in those words, and does not call itself safe', (file) => {
    const src = read(file);
    expect(src).toContain('-- Idempotent: running it again changes nothing.');
    expect(src).not.toMatch(/\bsafe\b/i);
  });
});

describe('reports are append-only', () => {
  const srcFiles = walk(path.join(ROOT, 'src')).filter((f) => /\.(ts|tsx|astro|mjs|js)$/.test(f));

  it('no file in src updates or removes a row of agent_reports', () => {
    for (const file of srcFiles) {
      const src = readFileSync(file, 'utf8');
      expect(src, rel(file)).not.toMatch(/\bUPDATE\s+agent_reports\b/i);
      expect(src, rel(file)).not.toMatch(/\bDELETE\s+FROM\s+agent_reports\b/i);
      expect(src, rel(file)).not.toMatch(/\bTRUNCATE\b[^;]*\bagent_reports\b/i);
    }
  });

  it('the only statement that writes it is one INSERT, in reportStore.ts', () => {
    const writers = srcFiles.filter((f) => /\bINSERT\s+INTO\s+agent_reports\b/i.test(readFileSync(f, 'utf8'))).map(rel);
    expect(writers).toEqual(['src/lib/agentVault/reportStore.ts']);
    expect(read('src/lib/agentVault/reportStore.ts').match(/\bINSERT\s+INTO\s+agent_reports\b/gi)).toHaveLength(1);
  });

  it('is removed with the account, before the tin', async () => {
    const { TENANT_TABLES } = await import('../../src/lib/accountDeleteTables');
    const at = (t: string) => (TENANT_TABLES as readonly string[]).indexOf(t);
    expect(at('agent_reports')).toBeGreaterThanOrEqual(0);
    expect(at('agent_reports')).toBeLessThan(at('agent_tins'));
  });
});

describe('the ledger is append-only', () => {
  const srcFiles = walk(path.join(ROOT, 'src')).filter((f) => /\.(ts|tsx|astro|mjs|js)$/.test(f));

  it('no file in src updates or removes a row of agent_events', () => {
    expect(srcFiles.length).toBeGreaterThan(100);
    for (const file of srcFiles) {
      const src = readFileSync(file, 'utf8');
      expect(src, rel(file)).not.toMatch(/\bUPDATE\s+agent_events\b/i);
      expect(src, rel(file)).not.toMatch(/\bDELETE\s+FROM\s+agent_events\b/i);
      expect(src, rel(file)).not.toMatch(/\bTRUNCATE\b[^;]*\bagent_events\b/i);
    }
  });

  it('the only statement that writes it is one INSERT, in events.ts', () => {
    const writers = srcFiles.filter((f) => /\bINSERT\s+INTO\s+agent_events\b/i.test(readFileSync(f, 'utf8'))).map(rel);
    expect(writers).toEqual(['src/lib/agentVault/events.ts']);
    expect(read('src/lib/agentVault/events.ts').match(/\bINSERT\s+INTO\s+agent_events\b/gi)).toHaveLength(1);
  });

  it('is removed with the account, children before the tin', async () => {
    const { TENANT_TABLES } = await import('../../src/lib/accountDeleteTables');
    const at = (t: string) => (TENANT_TABLES as readonly string[]).indexOf(t);
    expect(at('agent_events')).toBeGreaterThanOrEqual(0);
    expect(at('agent_events')).toBeLessThan(at('agent_tins'));
  });
});

describe('the record of changes to the approved lists', () => {
  const TABLE = 'agent_list_changes';

  it('migrations-pg/0098_agent_list_changes.sql holds exactly the statements ensureListChanges runs, in order', async () => {
    const { AGENT_LIST_CHANGES_DDL } = await import('../../src/lib/agentVault/listStore');
    const statements = squash(read('migrations-pg/0098_agent_list_changes.sql').replace(/--[^\n]*/g, ''))
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(AGENT_LIST_CHANGES_DDL.map(squash));
  });

  it('is keyed by tenant_id, has no way to be soft-deleted or edited, and limits its words in the table itself', async () => {
    const { AGENT_LIST_CHANGES_DDL } = await import('../../src/lib/agentVault/listStore');
    const { CONFIRMATIONS, LIST_CHANGES, LIST_SOURCES } = await import('../../src/lib/agentVault/listRules');
    const table = AGENT_LIST_CHANGES_DDL.find((s) => /^CREATE TABLE/.test(s)) ?? '';
    expect(table).toMatch(/\btenant_id\s+TEXT NOT NULL\b/);
    expect(table).not.toMatch(/\b(deleted_at|updated_at)\b/);
    const listed = (col: string) =>
      [...(table.match(new RegExp(`CHECK \\(${col} IN \\(([^)]*)\\)\\)`))?.[1] ?? '').matchAll(/'([\w-]+)'/g)].map((m) => m[1]);
    expect(listed('change').sort()).toEqual([...LIST_CHANGES].sort());
    expect(listed('source').sort()).toEqual([...LIST_SOURCES].sort());
    expect(listed('confirmed_by').sort()).toEqual([...CONFIRMATIONS].sort());
  });

  it('only gains lines: nothing in src or scripts edits, removes or empties it, and one file writes it', () => {
    const files = [...walk(path.join(ROOT, 'src')), ...walk(path.join(ROOT, 'scripts'))].map(rel).filter((f) => /\.(ts|tsx|astro|mjs|js|sql)$/.test(f));
    const naming = files.filter((f) => read(f).includes(TABLE));
    expect(naming).toContain('src/lib/agentVault/listStore.ts');
    for (const file of naming) {
      expect(read(file), file).not.toMatch(new RegExp(`\\b(UPDATE|DELETE\\s+FROM|TRUNCATE(\\s+TABLE)?|DROP\\s+TABLE(\\s+IF\\s+EXISTS)?)\\s+(public\\.)?${TABLE}\\b`, 'i'));
    }
    expect(files.filter((f) => new RegExp(`INSERT INTO ${TABLE}\\b`).test(read(f)))).toEqual(['src/lib/agentVault/listStore.ts']);
    // Besides the store, only the account's own deletion and the row-level policies name it.
    expect(naming.sort()).toEqual([
      'src/lib/accountDeleteTables.ts',
      'src/lib/agentVault/listStore.ts',
      'src/scripts/genRlsPolicies.mjs',
      'src/scripts/sql/20261219_agent_list_changes.sql',
    ]);
  });

  it('every write to the list goes through the store, which writes the line with it', () => {
    const writers = [...walk(path.join(ROOT, 'src'))].map(rel).filter((f) => /\.(ts|tsx|astro|mjs)$/.test(f))
      .filter((f) => /(INSERT INTO|UPDATE|DELETE FROM)\s+agent_destinations\b/.test(read(f)));
    expect(writers).toEqual(['src/lib/agentVault/store.ts']);
  });

  it('the web role may read and add to it, and the policy keeps each account to its own rows', () => {
    const sql = squash(read('src/scripts/sql/20261219_agent_list_changes.sql'));
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/REVOKE UPDATE/);
    expect(sql).not.toMatch(/GRANT[^;]*UPDATE/);
  });

  it('is removed with the account, before the addresses and the agents', async () => {
    const { TENANT_TABLES } = await import('../../src/lib/accountDeleteTables');
    const at = (t: string) => (TENANT_TABLES as readonly string[]).indexOf(t);
    expect(at(TABLE)).toBeGreaterThanOrEqual(0);
    expect(at(TABLE)).toBeLessThan(at('agent_destinations'));
    expect(at(TABLE)).toBeLessThan(at('agent_tins'));
  });

  it('runs its real-Postgres test in CI, in a step that cannot pass by skipping', () => {
    const step = /run: npx vitest run tests\/pgAgentListChanges\.test\.ts\n\s+env:\n([\s\S]*?)\n\n/.exec(read('.github/workflows/ci.yml'));
    expect(step, 'the CI step is gone').not.toBeNull();
    expect(step![1]).toMatch(/DATABASE_URL: postgres:\/\/postgres:postgres@localhost:5432\/postgres/);
    expect(step![1]).toMatch(/RUN_PG_AGENT_LIST_CHANGES: '1'/);
  });

  it('is not in the signed file, the CSV, the reports, the feed or the emails yet: none of them reads it', () => {
    const readers = VAULT_FILES.filter((f) => /from '[^']*listStore'|listRecorded|listUnrecorded/.test(read(f)));
    expect(readers).toEqual([
      'src/lib/agentVault/checkLog.ts',
      'src/lib/agentVault/ledgerView.ts',
      'src/lib/agentVault/listStore.ts',
      'src/lib/agentVault/store.ts',
      'src/lib/agentVault/vault.ts',
    ]);
    // The check log takes only the word for "no sign-in" from it; the ledger view, only types.
    expect(read('src/lib/agentVault/checkLog.ts')).toMatch(/import \{ NOBODY \} from '\.\/listStore'/);
    expect(read('src/lib/agentVault/ledgerView.ts')).toMatch(/import type \{[^}]*\} from '\.\/listStore'/);
  });
});

describe('the Vault keeps to the bright lines', () => {
  it('finds the Vault files', () => {
    expect(VAULT_FILES).toEqual([
      'migrations-pg/0050_agent_vault.sql',
      'migrations-pg/0051_agent_events.sql',
      'migrations-pg/0052_agent_watch_cursors.sql',
      'migrations-pg/0053_agent_reports.sql',
      'migrations-pg/0054_agent_report_delivery.sql',
      'migrations-pg/0055_agent_events_feed_index.sql',
      'migrations-pg/0065_agent_wallet_cursors.sql',
      'migrations-pg/0066_agent_established_alerts.sql',
      'migrations-pg/0067_agent_warm_addresses.sql',
      'migrations-pg/0068_agent_daily_prices.sql',
      'migrations-pg/0069_agent_events_wallet_index.sql',
      'migrations-pg/0071_agent_wallet_reads.sql',
      'migrations-pg/0098_agent_list_changes.sql',
      'src/components/agentics/AccountPanel.tsx',
      'src/components/agentics/AgentKeyCard.tsx',
      'src/components/agentics/AgentPage.tsx',
      'src/components/agentics/AgenticsShell.astro',
      'src/components/agentics/AgentsHome.tsx',
      'src/components/agentics/ChangeAddress.tsx',
      'src/components/agentics/DeliverySettings.tsx',
      'src/components/agentics/ExportCard.tsx',
      'src/components/agentics/FeedPage.tsx',
      'src/components/agentics/LedgerPanel.tsx',
      'src/components/agentics/ListChangeItem.tsx',
      'src/components/agentics/MoneySources.tsx',
      'src/components/agentics/PlanBilling.tsx',
      'src/components/agentics/PlanMeter.tsx',
      'src/components/agentics/RegistryPanel.tsx',
      'src/components/agentics/RemoveAgent.tsx',
      'src/components/agentics/ReportView.tsx',
      'src/components/agentics/ReportsPage.tsx',
      'src/components/agentics/WalletQr.tsx',
      'src/components/agentics/WalletWindows.tsx',
      'src/components/agentics/WalletsPanel.tsx',
      'src/components/agentics/account.ts',
      'src/components/agentics/agentics.css',
      'src/components/agentics/client.ts',
      'src/components/agentics/copy.ts',
      'src/components/agentics/errors.ts',
      'src/components/agentics/exportDownload.ts',
      'src/components/agentics/feedPlayer.ts',
      'src/components/agentics/feedPoller.ts',
      'src/components/agentics/feedReader.ts',
      'src/components/agentics/feedRows.ts',
      'src/components/agentics/paste.ts',
      'src/components/agentics/paths.ts',
      'src/components/agentics/refresh.ts',
      'src/components/agentics/ui.tsx',
      'src/components/agentics/withTimeout.ts',
      'src/i18n/emails/agentReport.ts',
      'src/lib/agentVault/addresses.ts',
      'src/lib/agentVault/alerts.ts',
      'src/lib/agentVault/api.ts',
      'src/lib/agentVault/baseRpc.ts',
      'src/lib/agentVault/billing.ts',
      'src/lib/agentVault/checkBudget.ts',
      'src/lib/agentVault/checkLog.ts',
      'src/lib/agentVault/checkScreening.ts',
      'src/lib/agentVault/counterparty.ts',
      'src/lib/agentVault/cronAuth.ts',
      'src/lib/agentVault/dailyPrices.ts',
      'src/lib/agentVault/delivery.ts',
      'src/lib/agentVault/deliveryStore.ts',
      'src/lib/agentVault/digest.ts',
      'src/lib/agentVault/entitlements.ts',
      'src/lib/agentVault/errors.ts',
      'src/lib/agentVault/events.ts',
      'src/lib/agentVault/explorer.ts',
      'src/lib/agentVault/feed.ts',
      'src/lib/agentVault/ledgerExport.ts',
      'src/lib/agentVault/ledgerView.ts',
      'src/lib/agentVault/link.ts',
      'src/lib/agentVault/listRules.ts',
      'src/lib/agentVault/listStore.ts',
      'src/lib/agentVault/liveRead.ts',
      'src/lib/agentVault/lookalike.ts',
      'src/lib/agentVault/mailer.ts',
      'src/lib/agentVault/money.ts',
      'src/lib/agentVault/moneySources.ts',
      'src/lib/agentVault/plans.ts',
      'src/lib/agentVault/pricePending.ts',
      'src/lib/agentVault/pricing.ts',
      'src/lib/agentVault/report.ts',
      'src/lib/agentVault/reportFormat.ts',
      'src/lib/agentVault/reportJob.ts',
      'src/lib/agentVault/reportPages.ts',
      'src/lib/agentVault/reportPdf.ts',
      'src/lib/agentVault/reportProof.ts',
      'src/lib/agentVault/reportStore.ts',
      'src/lib/agentVault/reportText.ts',
      'src/lib/agentVault/reports.ts',
      'src/lib/agentVault/store.ts',
      'src/lib/agentVault/subscriptionStore.ts',
      'src/lib/agentVault/syncPass.ts',
      'src/lib/agentVault/transfers.ts',
      'src/lib/agentVault/trustChecks.ts',
      'src/lib/agentVault/trustPolicy.ts',
      'src/lib/agentVault/vault.ts',
      'src/lib/agentVault/vaultPages.ts',
      'src/lib/agentVault/walletCsv.ts',
      'src/lib/agentVault/warmCache.ts',
      'src/lib/agentVault/warmRule.ts',
      'src/lib/agentVault/watchState.ts',
      'src/lib/agentVault/watcher.ts',
      'src/lib/agenticsAccess.ts',
      'src/lib/agenticsFlag.mjs',
      'src/pages/api/agentics/destinations.ts',
      'src/pages/api/agentics/destinations/trust.ts',
      'src/pages/api/agentics/events.ts',
      'src/pages/api/agentics/export.ts',
      'src/pages/api/agentics/feed.ts',
      'src/pages/api/agentics/feed/read.ts',
      'src/pages/api/agentics/plan.ts',
      'src/pages/api/agentics/refresh.ts',
      'src/pages/api/agentics/report-settings.ts',
      'src/pages/api/agentics/reports.ts',
      'src/pages/api/agentics/reports/bundle.ts',
      'src/pages/api/agentics/reports/pdf.ts',
      'src/pages/api/agentics/tins.ts',
      'src/pages/api/agentics/totals.ts',
      'src/pages/api/agentics/wallet-transfers.ts',
      'src/pages/api/agentics/wallets.ts',
      'src/pages/api/cron/agent-reports.ts',
      'src/pages/api/cron/sync-agent-wallets.ts',
      // The free-signup door's welcome letter. It is not Vault code, but it shares the directory,
      // so the Vault's wording and bright-line guards read it too (stricter, never looser).
      'src/pages/dashboard/agentics/agents.astro',
      'src/pages/dashboard/agentics/feed.astro',
      'src/pages/dashboard/agentics/history.astro',
      'src/pages/dashboard/agentics/index.astro',
      'src/pages/dashboard/agentics/reports.astro',
      'src/pages/dashboard/agentics/reports/[id].astro',
      'src/pages/dashboard/agentics/tins/[id].astro',
      'src/pages/dashboard/agentics/wallets.astro',
    ]);
  });

  it('soft delete only: nothing in the Vault deletes, drops or truncates a row', () => {
    for (const file of VAULT_FILES) {
      const src = read(file);
      expect(src, file).not.toMatch(/\bDELETE\s+FROM\b/i);
      expect(src, file).not.toMatch(/\bDROP\s+(TABLE|INDEX|COLUMN)\b/i);
      expect(src, file).not.toMatch(/\bTRUNCATE\b/i);
    }
  });

  it('read-only, no custody, never in the transaction path: no signing library, no key, no way to send', () => {
    for (const file of VAULT_FILES.filter((f) => f.endsWith('.ts'))) {
      const src = read(file);
      const imports = [...src.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
      for (const spec of imports) {
        expect(spec, `${file} imports ${spec}`).not.toMatch(/^(ethers|viem|web3|@noble\/(secp256k1|curves)|bip39|bip32|hdkey|@solana\/web3\.js|bitcoinjs-lib|@zerodev)/);
      }
      expect(src, file).not.toMatch(/\b(sendRawTransaction|sendTransaction|signTransaction|signMessage|signTypedData|privateKey|mnemonic)\b/i);
    }
  });

  it('not tax software: nothing about cost basis, gains or profit', () => {
    for (const file of VAULT_FILES) {
      expect(read(file), file).not.toMatch(/cost[ -]basis|capital gain|realized|unrealized|\bP\/L\b|\bprofit|\b8949\b/i);
    }
  });

  it('no attribution: nothing in the Vault names a person or looks an address up as someone', () => {
    for (const file of VAULT_FILES.filter((f) => f.endsWith('.ts'))) {
      expect(read(file), file).not.toMatch(/\b(kyc|de-?anonymi[sz]|cluster(ing)?|reverse[- ]lookup|who owns)\b/i);
    }
  });

  it('the report, delivery and job code assumes nothing about who the owner is: the gate is the only place that knows', () => {
    const slice4 = VAULT_FILES.filter(
      (f) =>
        /^src\/lib\/agentVault\/(report\w*|reports|delivery\w*|digest|alerts|money|errors)\.ts$/.test(f) ||
        /^src\/pages\/api\/agentics\/(reports|report-settings)/.test(f) ||
        f === 'src/pages/api/cron/agent-reports.ts' ||
        f === 'src/i18n/emails/agentReport.ts',
    );
    expect(slice4.length).toBeGreaterThan(15);
    for (const file of slice4) {
      expect(read(file), file).not.toMatch(/@\/lib\/owner|OWNER_TENANT_ID|\bisOwner\b|titaniumhut|donnie@|ADMIN_(EMAIL|TENANT)/);
    }
  });

  it('runs the real-Postgres race tests in CI, in a step that cannot pass by skipping', () => {
    const ci = read('.github/workflows/ci.yml');
    const step = /- name: Agent Vault limits under concurrency \(Postgres\)\n\s+run: npx vitest run tests\/pgAgenticsLimits\.test\.ts\n\s+env:\n([\s\S]*?)\n\n/.exec(ci);
    expect(step, 'the CI step is gone').not.toBeNull();
    // With the opt-in set the test file runs (it never skips), against the job's own throwaway database.
    expect(step![1]).toMatch(/DATABASE_URL: postgres:\/\/postgres:postgres@localhost:5432\/postgres/);
    expect(step![1]).toMatch(/RUN_PG_AGENTICS_LIMITS: '1'/);
    // It sits in the same job as the unit tests and the build, so the required check covers it.
    expect(ci).toMatch(/name: Unit tests \+ build[\s\S]*Agent Vault limits under concurrency[\s\S]*run: npm run build/);
    // And the unit step skips the file (it needs the database).
    expect(read('vitest.ci.config.ts')).toMatch(/tests\/pg\*\.test\.ts/);
  });

  it('add through the guarded inserts only: no request path uses the plain ones, which never check that the agent is live', () => {
    // insertWallet / insertDestination (store.ts) are for tests and scripts; a request adds through
    // insertWalletWithinCap / insertDestinationWithinCap, with a cap of null for a plan with no limit.
    const users = VAULT_FILES.filter((f) => f !== 'src/lib/agentVault/store.ts' && /\binsert(Wallet|Destination)\b(?!WithinCap)/.test(read(f)));
    expect(users).toEqual([]);
    expect(read('src/lib/agentVault/vault.ts')).toMatch(/insertWalletWithinCap\(tenantId, \{ tinId, chain, address, at: nowUtc\(\) \}, limits\.wallets\)/);
    expect(read('src/lib/agentVault/vault.ts')).toMatch(/insertDestinationWithinCap\(tenantId, row, limits\.addresses\)/);
  });

  it('only the plan and the gate know who the owner is: no other Vault file names the owner', () => {
    const knows = VAULT_FILES.filter((f) => /@\/lib\/owner|\.\/owner'|OWNER_TENANT_ID|\bisOwner\b|titaniumhut|donnie@/.test(read(f))).sort();
    expect(knows).toEqual(['src/lib/agentVault/entitlements.ts', 'src/lib/agenticsAccess.ts']);
  });

  it('never accepts a tenant id from a client', () => {
    for (const file of VAULT_FILES.filter((f) => f.startsWith('src/pages/api/agentics/'))) {
      const src = read(file);
      expect(src, file).not.toMatch(/body\.tenant|\.tenantId\b.*body|searchParams\.get\(\s*['"]tenant/i);
    }
  });
});

describe('the Vault keeps to the product wording', () => {
  it.each(VAULT_FILES)('%s: Almstins verifies, warns and flags, and never says it stops anything (American English)', (file) => {
    expect(brightLineViolations(read(file))).toEqual([]);
  });

  it('Pass and Trusted are never described as safe', () => {
    for (const file of VAULT_FILES) {
      // Comment markers out, then whole sentences: "never a statement that the address is safe" is
      // fine, "the address is safe" is not.
      const prose = read(file).split('\n').map((l) => l.replace(/^\s*(\*|\/\/|--)\s?/, '')).join(' ');
      for (const sentence of prose.split(/(?<=[.!?])\s+/)) {
        if (/\b(is|are|means|marks?|certif(y|ies)|declares?|guarantees?)\b[^.]*\bsafe\b/i.test(sentence)) {
          expect(sentence, `${file}: ${sentence.trim()}`).toMatch(/\b(never|not|no|isn't)\b/i);
        }
      }
    }
  });
});
