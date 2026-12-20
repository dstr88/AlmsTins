/**
 * How a ledger event reaches a screen. The ledger (./events.ts) stores everything about an event,
 * including the address the check came from and the whole of what was answered. A screen needs
 * less, and needs it in one shape whether the page was rendered on the server or a "load more"
 * came from the browser: this is that shape, and the one function that makes it.
 *
 * Pure and isomorphic (no database, no clock, no network), so the page and its components can both
 * import it. It imports only types from the modules that talk to the database.
 *
 * What it leaves out on purpose: the caller's address (metadata for the rate limiter, not part of
 * what the owner reads), the public check's own status, and the free text inside `detail`. Of the
 * rest it keeps only values it recognizes, so a row can never carry text a screen would have to
 * trust: the reason a check was answered as it was is a code the report knows (or `other`), and a
 * transfer's chain-supplied text (its asset's symbol) is the one string left, and a screen renders
 * it as text.
 *
 * For a transfer the row also says what the agent's registry said about the other side when the
 * row was written (`counterparty`, ./counterparty.ts), whether it is the unmatched line (an outflow
 * to an address not on the list with no check before it), and whether the other side is a contract
 * where the chain's listing could tell.
 *
 * The agent's page also shows the changes to its approved list between those rows (./listStore.ts):
 * `parseLedgerLines` keeps both kinds, and only values this file knows, as for the rest. The reason and
 * the label are the account's own words and are rendered as text.
 */
import type { VaultListChain } from './addresses';
import type { TransferDoubt } from '../transferDoubt';
import { counterpartyOf, doubtOf, isLinkReason, isUnmatched, type CounterpartyStatus, type LinkReason } from './counterparty';
import { pendingPriceOf } from './pricePending';
import { CONFIRMATIONS, LIST_CHANGES, LIST_SOURCES } from './listRules';
import type { ListChangeView } from './listStore';
import { HIT_CODES, LIMIT_CODES, notRunOf } from './trustPolicy';
import type { RegistryVerdict, VaultAnswer } from './events';
import { basisOf, hasLimitMarker, screeningOfDetail, type ScreeningRecord } from './report';
import type { EventView } from './vault';

export type { LinkReason };
export type KeyState = 'active' | 'pending' | 'revoked' | 'unknown';

export interface LedgerTransfer {
  /** The transaction hash, as the chain reported it. */
  hash: string;
  /** `in` reached the agent's wallet (bought); `out` left it (sold). */
  direction: 'in' | 'out';
  /** The exact amount, in whole units of the asset, as a decimal string. */
  amount: string;
  /** The asset's symbol as the explorer reported it. Untrusted text. */
  asset: string;
  /** USD at the time of the transfer, or null when it could not be priced. Never 0 for "unknown". */
  usd: number | null;
  /** True while the day's price has not come in yet (./dailyPrices.ts): the value follows, it is not missing. */
  pricePending: boolean;
}

export interface LedgerRow {
  id: string;
  /** When it happened, UTC ISO-8601 with milliseconds. */
  at: string;
  kind: 'checked' | 'transaction';
  /** Normalized: lowercase for an EVM address. For a transfer, the registered destination. */
  address: string;
  chain: VaultListChain | null;
  /** For a check, what it answered. For a transfer, the answer of the check that came before it. */
  answer: VaultAnswer | null;
  registry: RegistryVerdict | null;
  /** For a check: why it was answered as it was (a reason the report knows, or `other`). Null for a transfer. */
  basis: string | null;
  /** For a transfer: why no check stands behind it, or null when one does. */
  linkReason: LinkReason | null;
  /** For a transfer: what the registry said about the other side when the row was written. Null for a check, or for a word the screen does not know. */
  counterparty: CounterpartyStatus | null;
  /** For a transfer: it left the wallet for an address not on the list, with no check before it. Always false for a check. */
  unmatched: boolean;
  /** For a transfer: nothing shows the wallet made it (../transferDoubt.ts), so it is not counted as a payment. Null when there is no doubt, and for a check. */
  doubt: TransferDoubt | null;
  /** For a transfer: whether the other side is a contract, where the chain's listing could tell; null when it could not, and for a check. */
  contract: boolean | null;
  /** For a check: whether it is the one that found the agent's daily limit of recorded checks used up. Checks after it that day were answered and not recorded, except flagged ones. */
  limitReached: boolean;
  /** For a check: whether the key that asked is still in use. A rotated key stays marked. Null for a transfer. */
  keyState: KeyState | null;
  tx: LedgerTransfer | null;
  /**
   * For a check: the sanctions and security screening behind it, and whether it was reused from the
   * warm-address cache (then `checkedAt` is when the reused screening was made, and `at` when it was
   * served). Null for a transfer, and for a check written before checks were screened.
   */
  screening: ScreeningRecord | null;
}

// A Record over each union, so a word added to the ledger without a line here fails the build.
const ANSWERS: Record<VaultAnswer, true> = { proven: true, 'consistent-with-history': true, flagged: true, unknown: true };
const REGISTRIES: Record<RegistryVerdict, true> = { trusted: true, flagged: true, pending: true, none: true };
const CHAINS: Record<VaultListChain, true> = { ethereum: true, polygon: true, avalanche: true, base: true, tron: true };
const KEY_STATES: Record<KeyState, true> = { active: true, pending: true, revoked: true, unknown: true };

const has = (set: object, v: unknown): boolean => typeof v === 'string' && Object.prototype.hasOwnProperty.call(set, v);
const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);

function transferOf(raw: unknown, detail: Record<string, unknown> | null): LedgerTransfer | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  const hash = text(t.hash);
  const amount = text(t.amount);
  const asset = text(t.asset);
  if (hash === null || amount === null || asset === null) return null;
  const usd = typeof t.usd === 'number' && Number.isFinite(t.usd) ? t.usd : null;
  return { hash, direction: t.direction === 'out' ? 'out' : 'in', amount, asset, usd, pricePending: usd === null && pendingPriceOf(detail) !== null };
}

/** One event as a screen reads it, or null when what came back is not an event (no id, no time, an unknown kind). */
export function toLedgerRow(event: Partial<EventView> | null | undefined): LedgerRow | null {
  if (!event || typeof event !== 'object') return null;
  const id = text(event.id);
  const at = text(event.at);
  const address = text(event.address);
  if (!id || !at || address === null) return null;
  if (event.kind !== 'checked' && event.kind !== 'transaction') return null;
  const detail = event.detail && typeof event.detail === 'object' && !Array.isArray(event.detail) ? (event.detail as Record<string, unknown>) : null;
  const isCheck = event.kind === 'checked';
  const tx = isCheck ? null : transferOf(event.tx, detail);
  const reason = detail?.reason;
  const registry = has(REGISTRIES, event.registry) ? (event.registry as RegistryVerdict) : null;
  const linkReason = !isCheck && isLinkReason(reason) ? reason : null;
  const counterparty = isCheck ? null : counterpartyOf(registry);
  const doubt = tx === null ? null : doubtOf(detail);
  return {
    id,
    at,
    kind: event.kind,
    address,
    chain: has(CHAINS, event.chain) ? (event.chain as VaultListChain) : null,
    answer: has(ANSWERS, event.answer) ? (event.answer as VaultAnswer) : null,
    registry,
    basis: isCheck ? basisOf(detail) : null,
    linkReason,
    counterparty,
    unmatched: tx !== null && isUnmatched({ direction: tx.direction, counterparty, linked: linkReason === null, doubt }),
    doubt,
    contract: !isCheck && typeof detail?.contract === 'boolean' ? detail.contract : null,
    limitReached: isCheck && hasLimitMarker(detail),
    keyState: isCheck && event.keyId ? (has(KEY_STATES, event.keyStatus) ? (event.keyStatus as KeyState) : 'unknown') : null,
    tx,
    screening: isCheck ? screeningOfDetail(detail) : null,
  };
}

/** A list of events from an answer, as rows, dropping anything that is not an event. */
export function parseLedgerRows(list: unknown): LedgerRow[] {
  if (!Array.isArray(list)) return [];
  const rows: LedgerRow[] = [];
  for (const item of list) {
    const row = toLedgerRow(item as Partial<EventView>);
    if (row) rows.push(row);
  }
  return rows;
}

// ── Changes to the approved list ─────────────────────────────────────────────

/** A change to the agent's approved list, as the ledger page shows it. */
export type ListChangeRow = ListChangeView;

/** One line of the ledger page: a check, a transfer, or a change to the list. */
export type LedgerLine = LedgerRow | ListChangeRow;

export const isListChange = (line: LedgerLine): line is ListChangeRow => line.kind === 'list';

const among = <T extends string>(allowed: readonly T[], v: unknown): T | null => (allowed.includes(v as T) ? (v as T) : null);

function checksOf(raw: unknown): ListChangeRow['checks'] {
  const c = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const result = among(['pass', 'fail', 'limited'] as const, c?.result);
  if (!c || !result) return null;
  const codes = <T extends string>(list: unknown, known: ReadonlySet<string>): T[] => (Array.isArray(list) ? list.filter((x): x is T => typeof x === 'string' && known.has(x)) : []);
  return { result, hits: codes(c.hits, HIT_CODES), limits: codes(c.limits, LIMIT_CODES), ...notRunOf(c.notRun) };
}

/** A list change as a screen reads it, or null when what came back is not one. */
export function toListChangeRow(raw: unknown): ListChangeRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  const id = text(e.id);
  const at = text(e.at);
  const change = among(LIST_CHANGES, e.change);
  const source = among(LIST_SOURCES, e.source);
  if (e.kind !== 'list' || !id || !at || !change || !source) return null;
  const oldAddress = text(e.oldAddress);
  const newAddress = text(e.newAddress);
  if (oldAddress === null && newAddress === null) return null;
  return {
    id,
    at,
    kind: 'list',
    change,
    source,
    chain: has(CHAINS, e.chain) ? (e.chain as VaultListChain) : null,
    oldAddress,
    newAddress,
    label: text(e.label),
    by: text(e.by),
    confirmedBy: among(CONFIRMATIONS, e.confirmedBy),
    reason: text(e.reason),
    checks: checksOf(e.checks),
    recorded: e.recorded === true,
  };
}

/** The agent's ledger as an answer gave it: checks, transfers and list changes, dropping anything that is none of them. */
export function parseLedgerLines(list: unknown): LedgerLine[] {
  if (!Array.isArray(list)) return [];
  return list.map((item) => toListChangeRow(item) ?? toLedgerRow(item as Partial<EventView>)).filter((line): line is LedgerLine => line !== null);
}
