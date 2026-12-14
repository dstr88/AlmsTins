/**
 * Where the Agentics pages and their downloads live. One place, so a link can never drift from the
 * route it names (tests/agentics/agenticsUi.test.ts and vaultUi.test.ts check each one against the
 * files under src/pages).
 */
import { VAULT_CHAINS } from '@/lib/agentVault/addresses';
import { explorerTxUrl } from '@/lib/explorerLinks';
import { PLAN_PAGES } from '@/lib/billing/planPages';

/** The Agentics home inside the app: the agents (and, for an account without the Vault, the welcome letter). */
export const HOME_PATH = '/dashboard/agentics';

export const REPORTS_PATH = '/dashboard/agentics/reports';

/** Every agent's own wallets, ten to a page, each with what it received and what it sent. */
export const WALLETS_PATH = '/dashboard/agentics/wallets';

/** One page of the wallets page; the first page has no query. */
export const walletsHref = (page: number): string => (page > 1 ? `${WALLETS_PATH}?page=${page}` : WALLETS_PATH);

/** The live feed: the ledger of every agent, as it is written. */
export const FEED_PATH = '/dashboard/agentics/feed';

/** The History page: a year of the account's agents, starting with where their money came from. */
export const HISTORY_PATH = '/dashboard/agentics/history';

/** A History list's address for a year and an agent (or every agent), on the page at `base`. */
export function historyHref(base: string, year: number, agentId: string | null): string {
  const q = new URLSearchParams({ year: String(year) });
  if (agentId) q.set('agent', agentId);
  return `${base}?${q.toString()}`;
}

/** The Agentics Billing & Plan page, where a paid plan is bought: the link an at-limit notice gives. */
export const BILLING_PATH = PLAN_PAGES.agentics;

/** The account page: who is signed in, and deleting the account. For every account with a real session, with or without the Vault. */
export const ACCOUNT_PATH = '/agentics/account';

/** Where the browser goes once the account is gone. */
export const AFTER_DELETE_PATH = '/agentics';

/** The page of one agent. */
export const agentHref = (id: string): string => `${HOME_PATH}/tins/${encodeURIComponent(id)}`;

/** The page of one report. */
export const reportHref = (id: string): string => `${REPORTS_PATH}/${encodeURIComponent(id)}`;

/** The signed PDF of one report. */
export const pdfHref = (id: string): string => `/api/agentics/reports/pdf?id=${encodeURIComponent(id)}`;

/** The proof bundle of one report (what /verify-record reads). */
export const bundleHref = (id: string): string => `/api/agentics/reports/bundle?id=${encodeURIComponent(id)}`;

/** The public page that checks a proof bundle in the browser. */
export const VERIFY_RECORD_PATH = '/verify-record';

/** Where an agent key is minted (a domain proof; nobody approves anybody). */
export const KEYS_PATH = '/verify/agent-keys';

/** The public docs for the pre-send check an agent calls. */
export const DOCS_PATH = '/agentics/docs';

/** The chains the Vault reads; only these get an explorer link here. */
const VAULT_EXPLORER_CHAINS: ReadonlySet<string> = new Set<string>(VAULT_CHAINS);

/**
 * The explorer page of a transaction, or null when there is no safe one to link: a chain the Vault
 * does not read, or a hash that is not 0x and 64 hex digits. The hash came from the chain's own
 * listing, so it is checked before it goes into an address (src/lib/explorerLinks.ts does the check).
 */
export function explorerTxHref(chain: string | null | undefined, hash: string): string | null {
  return typeof chain === 'string' && VAULT_EXPLORER_CHAINS.has(chain) ? explorerTxUrl(chain, hash) : null;
}

/** One page of a wallet window (JSON), or its whole download (CSV). Every part is encoded, so a value can never change the path or the query. */
export function walletWindowUrl(p: { tinId: string; walletId: string; direction: 'in' | 'out'; before?: string | null; csv?: boolean }): string {
  const base = `/api/agentics/wallet-transfers?tinId=${encodeURIComponent(p.tinId)}&walletId=${encodeURIComponent(p.walletId)}&direction=${p.direction}`;
  if (p.csv) return `${base}&format=csv`;
  return p.before ? `${base}&before=${encodeURIComponent(p.before)}` : base;
}
