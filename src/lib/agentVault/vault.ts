/**
 * Agent Vault operations: what the /api/agentics endpoints call. Validation and rules live here;
 * SQL lives in ./store.ts and the checks in ./trustChecks.ts (rules in ./trustPolicy.ts).
 *
 * Every operation takes the tenant first and passes it to every query. Nothing here ever
 * returns, or accepts, a tenant id from a client.
 *
 * A plan's caps (./entitlements.ts) are enforced here: creating an agent, listing an own wallet and
 * registering an address each stop at the account's limit, atomically (the capped inserts in
 * ./store.ts), with `plan_limit` and the cap, its limit and the account's use. A removed row frees
 * its slot.
 *
 * Add + Trust: pasted destinations are stored as pending, then checked in one batch, and a
 * result is written only from a stored readout. A destination that fails a check becomes
 * "flagged", is kept and listed (never silently dropped), and stays flagged. A check that could
 * not run leaves it pending. Almstins verifies, warns and flags; the owner decides.
 */
import { listAgentKeys } from '@/lib/agentKeys';
import {
  dedupeEntries,
  normalizeAddress,
  looksLikeTron,
  parseChain,
  parseListChain,
  parseDestinationText,
  type RejectedLine,
  type VaultListChain,
} from './addresses';
import {
  countLiveDestinations,
  countLiveTins,
  countLiveWallets,
  findLiveDestination,
  findLiveTinByKey,
  getDestinations,
  getLiveDestination,
  getTin,
  insertDestinationWithinCap,
  insertTin,
  insertTinWithinCap,
  insertWalletWithinCap,
  isUniqueViolation,
  listDestinations,
  listTins,
  listWallets,
  nowUtc,
  recordTrust,
  replaceDestination,
  softDeleteDestination,
  softDeleteTin,
  softDeleteWallet,
  updateTin,
  type AgentWallet,
  type Destination,
  type Tin,
} from './store';
import { getEntitlements } from './entitlements';
import { fail, failLimit, idOf, type Failure, type VaultError } from './errors';
import { cursorOf, listEvents, listWalletTransfers, parseCursor, sumTransactions, type LedgerEvent, type LedgerFilter, type TinTotals, type TransferDirection } from './events';
import { cleanReason, confirmationOf, MAX_REASON_LENGTH } from './listRules';
import { listRecorded, listUnrecorded, NOBODY, type ListChangeView } from './listStore';
import type { Actor } from '@/lib/settingChanges/server/store';
import { defaultTrustDeps, forgetAnswersOf, runTrustChecks, type TrustDeps } from './trustChecks';
import { nextTrustStatus, type TrustStatus } from './trustPolicy';
import { defaultWatchDeps, runTinPass, type TinPassReport, type WatchDeps } from './watcher';

/**
 * The most destinations one request adds or checks. Each checked address makes about five
 * calls to the screening source (GoPlus), whose free budget the public wallet checker shares,
 * so a request stays small. Raise it only with a shared budget in front of that source.
 */
export const MAX_BATCH = 10;
/** The longest pasted text one request accepts. */
export const MAX_TEXT_CHARS = 50_000;
export const MAX_TIN_LABEL = 80;

export type { Failure, VaultError };

/** A tin's name: control characters out, whitespace collapsed, 1 to 80 characters. */
function cleanTinLabel(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const label = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!label) return null;
  return Array.from(label).slice(0, MAX_TIN_LABEL).join('');
}

/** A linked key id from a client: none (undefined, null, empty), a key id, or unusable. */
function keyIdOf(raw: unknown): { ok: true; id: string | null } | { ok: false } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, id: null };
  if (typeof raw !== 'string') return { ok: false };
  const id = raw.trim();
  return /^[0-9a-f]{24}$/.test(id) ? { ok: true, id } : { ok: false };
}

/**
 * May this tenant link this key to a tin (other than `exceptTinId`)? The key must be the
 * tenant's own and active, and not already another live tin's: one tin is one agent.
 */
async function checkKeyLinkable(tenantId: string, keyId: string, exceptTinId: string | null): Promise<Failure | null> {
  const key = (await listAgentKeys(tenantId)).find((k) => k.id === keyId);
  if (!key) return fail('key_not_found');
  if (key.status !== 'active') return fail('key_not_active');
  const holder = await findLiveTinByKey(tenantId, keyId);
  if (holder && holder.id !== exceptTinId) return fail('key_in_use');
  return null;
}

// ── Tins ─────────────────────────────────────────────────────────────────────

export async function createTin(
  tenantId: string,
  input: { label?: unknown; agentKeyId?: unknown },
): Promise<{ ok: true; tin: Tin } | Failure> {
  const label = cleanTinLabel(input.label);
  if (!label) return fail('invalid_label');
  const key = keyIdOf(input.agentKeyId);
  if (!key.ok) return fail('key_not_found');
  if (key.id) {
    const refused = await checkKeyLinkable(tenantId, key.id, null);
    if (refused) return refused;
  }
  const { limits } = await getEntitlements(tenantId);
  try {
    if (limits.bots === null) return { ok: true, tin: await insertTin(tenantId, { label, agentKeyId: key.id, at: nowUtc() }) };
    const made = await insertTinWithinCap(tenantId, { label, agentKeyId: key.id, at: nowUtc() }, limits.bots);
    if (made.kind === 'over_limit') return failLimit('bots', limits.bots, await countLiveTins(tenantId));
    return { ok: true, tin: made.tin };
  } catch (e) {
    if (isUniqueViolation(e)) return fail('key_in_use');
    throw e;
  }
}

/** Renames a tin and/or links, relinks or unlinks (null) its agent key. A field left undefined is left alone. */
export async function renameOrRelinkTin(
  tenantId: string,
  id: unknown,
  input: { label?: unknown; agentKeyId?: unknown },
): Promise<{ ok: true; tin: Tin } | Failure> {
  const tinId = idOf(id);
  if (!tinId) return fail('invalid_id');
  const tin = await getTin(tenantId, tinId);
  if (!tin) return fail('tin_not_found');

  let label = tin.label;
  if (input.label !== undefined) {
    const cleaned = cleanTinLabel(input.label);
    if (!cleaned) return fail('invalid_label');
    label = cleaned;
  }
  let agentKeyId = tin.agentKeyId;
  if (input.agentKeyId !== undefined) {
    const key = keyIdOf(input.agentKeyId);
    if (!key.ok) return fail('key_not_found');
    if (key.id && key.id !== tin.agentKeyId) {
      const refused = await checkKeyLinkable(tenantId, key.id, tin.id);
      if (refused) return refused;
    }
    agentKeyId = key.id;
  }

  try {
    if (!(await updateTin(tenantId, tin.id, { label, agentKeyId }))) return fail('tin_not_found');
  } catch (e) {
    if (isUniqueViolation(e)) return fail('key_in_use');
    throw e;
  }
  return { ok: true, tin: { ...tin, label, agentKeyId } };
}

/** Removes an agent with its wallets and addresses. `by` is the sign-in behind the request: each address it takes off the list gets a line naming it. */
export async function removeTin(tenantId: string, id: unknown, by: Actor = NOBODY): Promise<{ ok: true } | Failure> {
  const tinId = idOf(id);
  if (!tinId) return fail('invalid_id');
  if (!(await softDeleteTin(tenantId, tinId, nowUtc(), { by }))) return fail('tin_not_found');
  // Whatever was screened for this account in the last few minutes is forgotten: adding an address back is a new screening.
  forgetAnswersOf(tenantId);
  return { ok: true };
}

export { listTins };

export async function getTinDetail(
  tenantId: string,
  id: unknown,
): Promise<{ ok: true; tin: Tin; wallets: AgentWallet[]; destinations: Destination[] } | Failure> {
  const tinId = idOf(id);
  if (!tinId) return fail('invalid_id');
  const tin = await getTin(tenantId, tinId);
  if (!tin) return fail('tin_not_found');
  const [wallets, destinations] = await Promise.all([listWallets(tenantId, tin.id), listDestinations(tenantId, tin.id)]);
  return { ok: true, tin, wallets, destinations };
}

// ── The agent's own wallets ──────────────────────────────────────────────────

/**
 * Registers one of the agent's own wallets. Adding one that is already there is not an error (added: false).
 * A Tron wallet is refused with its own reason: an approved list takes Tron addresses, but nothing here
 * watches a Tron wallet, and one that looked watched would be worse than none.
 */
export async function addWallet(
  tenantId: string,
  input: { tinId?: unknown; chain?: unknown; address?: unknown },
): Promise<{ ok: true; added: boolean; wallet: AgentWallet } | Failure> {
  const tinId = idOf(input.tinId);
  if (!tinId) return fail('invalid_id');
  if (parseListChain(input.chain) === 'tron' || looksLikeTron(input.address)) return fail('tron_wallet_not_watched');
  const chain = parseChain(input.chain);
  if (!chain) return fail('invalid_chain');
  const address = normalizeAddress(chain, input.address);
  if (!address) return fail('invalid_address');
  if (!(await getTin(tenantId, tinId))) return fail('tin_not_found');
  const { limits } = await getEntitlements(tenantId);
  // Every account adds through the guarded insert (a plan with no limit has a cap of null): the agent
  // is checked live and the account's lock taken, so a removal racing an add leaves no live row under
  // a removed agent for the owner either.
  const r = await insertWalletWithinCap(tenantId, { tinId, chain, address, at: nowUtc() }, limits.wallets);
  // Only a plan with a limit can be over it.
  if (r.kind === 'over_limit') return failLimit('wallets', limits.wallets ?? 0, await countLiveWallets(tenantId));
  // The agent was removed between the check above and the insert: nothing was written.
  if (r.kind === 'no_tin') return fail('tin_not_found');
  return { ok: true, added: r.kind === 'inserted', wallet: r.wallet };
}

export async function removeWallet(tenantId: string, id: unknown): Promise<{ ok: true } | Failure> {
  const walletId = idOf(id);
  if (!walletId) return fail('invalid_id');
  return (await softDeleteWallet(tenantId, walletId, nowUtc())) ? { ok: true } : fail('wallet_not_found');
}

// ── Destinations: Add + Trust ────────────────────────────────────────────────

export interface SkippedLine {
  line: number;
  chain: VaultListChain;
  address: string;
  /** `over_limit`: the account's plan has no slot left for it (nothing was stored). */
  reason: 'already_registered' | 'repeated_in_paste' | 'over_limit';
  /** The destination that already holds the slot, for already_registered. */
  id?: string;
  trustStatus?: TrustStatus;
}

export interface AddDestinationsResult {
  ok: true;
  tinId: string;
  /** Whether the checks were run (the request can ask for destinations to be added without them). */
  checked: boolean;
  /** The headline: every pasted line is in exactly one of added, skipped or rejected. */
  summary: { added: number; trusted: number; flagged: number; pending: number; skipped: number; rejected: number };
  /** The destinations added, in their status after the checks. */
  destinations: Destination[];
  skipped: SkippedLine[];
  rejected: RejectedLine[];
}

/** The stored form of a readout's time: YYYY-MM-DD HH:MM:SS, like every other time in these tables. */
const storedTime = (iso: string): string => iso.slice(0, 19).replace('T', ' ');

/**
 * A destination that becomes flagged is forgotten by the warm-address cache (./warmCache.ts), so no
 * keyed check reuses a screening of it. A failure is logged by name and code; the flag is already
 * written, and every check reads the registry anyway, so a flagged destination is never cleared.
 */
async function forgetWarm(tenantId: string, address: string): Promise<void> {
  try {
    const { evictWarm } = await import('./warmCache');
    await evictWarm(tenantId, address);
  } catch (err) {
    const e = err as { name?: unknown; code?: unknown } | null;
    console.error('[agent-vault] warm address not forgotten', { name: String(e?.name ?? 'Error'), code: String(e?.code ?? '') });
  }
}

/**
 * Adds the destinations in a pasted list to a tin and, unless `trust` is false, checks them.
 *
 *   - A line that is not an address is reported in `rejected` with a reason.
 *   - An address the tin already holds live, or repeats in the paste, is reported in `skipped`.
 *   - An address the account's plan has no slot left for is reported in `skipped` as `over_limit`
 *     and stores nothing. A paste that is longer than the slots left adds what fits and reports
 *     the rest this way. When not one address fits, the whole request is refused: `plan_limit`.
 *   - Every other address is stored as pending, checked in one bounded batch, and then marked:
 *     trusted (every check we ran came back without a hit), flagged (one did), or left pending
 *     (a check could not run, so nothing is claimed).
 *
 * Nothing is dropped without a word, and nothing is trusted without a stored passing readout.
 *
 * Each address added has its line in the record of list changes (./listStore.ts), with the sign-in
 * behind the request (`by`) and, when one was given, the reason for the whole paste. The checks run
 * after the add, so one that flags an address is a line of its own.
 */
export async function addDestinations(
  tenantId: string,
  input: { tinId?: unknown; text?: unknown; chain?: unknown; trust?: unknown; reason?: unknown },
  deps: TrustDeps = defaultTrustDeps,
  by: Actor = NOBODY,
): Promise<AddDestinationsResult | Failure> {
  const tinId = idOf(input.tinId);
  if (!tinId) return fail('invalid_id');
  const defaultChain: VaultListChain | null = input.chain === undefined ? 'ethereum' : parseListChain(input.chain);
  if (!defaultChain) return fail('invalid_chain');
  if (typeof input.text !== 'string' || !input.text.trim()) return fail('nothing_to_add');
  if (input.text.length > MAX_TEXT_CHARS) return fail('text_too_long', MAX_TEXT_CHARS);
  const why = cleanReason(input.reason);
  if (!why.ok) return fail('reason_too_long', MAX_REASON_LENGTH);
  if (!(await getTin(tenantId, tinId))) return fail('tin_not_found');

  const { entries, rejected } = parseDestinationText(input.text, defaultChain);
  const { unique, repeated } = dedupeEntries(entries);
  if (!unique.length && !rejected.length) return fail('nothing_to_add');
  if (unique.length > MAX_BATCH) return fail('too_many', MAX_BATCH);

  const skipped: SkippedLine[] = repeated.map((r) => ({ ...r, reason: 'repeated_in_paste' as const }));
  let added: Destination[] = [];
  const at = nowUtc();
  const { limits } = await getEntitlements(tenantId);
  // The checks this paste will start are paid for before anything is written. An account on a plan
  // with a cap on addresses has a budget of checks a minute (./checkBudget.ts); over it, nothing is
  // stored and nothing is asked, and the caller is told to wait.
  let charged = 0;
  // The time the checks are paid for: a refund names it, so it only lands in the window it came from.
  const spentAt = Date.now();
  if (input.trust !== false && limits.addresses !== null && deps.budget) {
    if (!deps.budget.spend(tenantId, unique.length, spentAt)) return fail('rate_limited');
    charged = unique.length;
  }
  // Once the plan has no slot left, no later address of this paste can take one, so it is not tried:
  // it is reported over the limit, and an address that is already registered is still reported as that.
  let full = false;
  for (const entry of unique) {
    const row = { tinId, chain: entry.chain, address: entry.address, label: entry.label, at, note: { by, reason: why.reason } };
    let r: Awaited<ReturnType<typeof insertDestinationWithinCap>>;
    if (full) {
      const held = await findLiveDestination(tenantId, tinId, entry.chain, entry.address);
      r = held ? { kind: 'duplicate', destination: held } : { kind: 'over_limit' };
    } else {
      r = await insertDestinationWithinCap(tenantId, row, limits.addresses);
    }
    if (r.kind === 'no_tin') {
      // The agent was removed while this paste was being added: what was added before is removed with it,
      // and nothing was checked, so nothing is charged.
      if (charged > 0) deps.budget?.refund(tenantId, charged, spentAt);
      return fail('tin_not_found');
    }
    if (r.kind === 'inserted') {
      added.push(r.destination);
    } else if (r.kind === 'over_limit') {
      full = true;
      skipped.push({ line: entry.line, chain: entry.chain, address: entry.address, reason: 'over_limit' });
    } else {
      skipped.push({
        line: entry.line,
        chain: entry.chain,
        address: entry.address,
        reason: 'already_registered',
        id: r.destination.id,
        trustStatus: r.destination.trustStatus,
      });
    }
  }
  // The checks were paid for before anything was written, for every line. Only the addresses that were
  // added are checked: the lines that were already registered or did not fit are given back.
  if (charged > added.length) deps.budget?.refund(tenantId, charged - added.length, spentAt);
  // Nothing could be added because the plan is full: that is a refusal, not a paste that went through.
  // It still says what became of every line (an address already registered, a repeat, a line that is
  // not an address, and the ones the plan had no place for), exactly as an accepted paste does.
  if (limits.addresses !== null && !added.length && skipped.some((x) => x.reason === 'over_limit')) {
    skipped.sort((a, b) => a.line - b.line);
    return failLimit('addresses', limits.addresses, await countLiveDestinations(tenantId), { skipped, rejected });
  }

  const checked = input.trust !== false && added.length > 0;
  if (checked) {
    const readouts = await runTrustChecks(tenantId, added.map((d) => d.address), deps);
    const settled: Destination[] = [];
    for (const d of added) {
      const readout = readouts.get(d.address);
      if (!readout) {
        settled.push(d);
        continue;
      }
      const status = nextTrustStatus(d.trustStatus, readout);
      const checkedAt = storedTime(readout.checkedAt);
      const written = await recordTrust(tenantId, d.id, { status, readout, checkedAt }, { by });
      if (status === 'flagged') await forgetWarm(tenantId, d.address);
      settled.push(written ? { ...d, trustStatus: status, trustCheckedAt: checkedAt, trust: readout } : d);
    }
    added = settled;
  }

  skipped.sort((a, b) => a.line - b.line);
  const count = (status: TrustStatus) => added.filter((d) => d.trustStatus === status).length;
  return {
    ok: true,
    tinId,
    checked,
    summary: {
      added: added.length,
      trusted: count('trusted'),
      flagged: count('flagged'),
      pending: count('pending'),
      skipped: skipped.length,
      rejected: rejected.length,
    },
    destinations: added,
    skipped,
    rejected,
  };
}

export interface TrustDestinationsResult {
  ok: true;
  tinId: string;
  /** The destinations that were checked, in their status now. */
  destinations: Destination[];
  /** Flagged destinations that stayed flagged: a flag is never cleared by a check. */
  stillFlagged: string[];
  /** Ids asked for that are not live destinations of this tin. */
  notFound: string[];
  /** Pending destinations left for a next call (a call checks at most MAX_BATCH). */
  remaining: number;
}

/**
 * (Re)checks destinations of a tin. With `ids`, exactly those; without, the tin's pending ones
 * (at most MAX_BATCH per call, `remaining` says how many are left). A flagged destination is
 * checked again but stays flagged: its stored readout is only ever replaced by another flag, so
 * a later clean answer, a partial one or a failed lookup cannot clear a warning. To clear one,
 * remove the destination and add it again.
 */
export async function trustDestinations(
  tenantId: string,
  input: { tinId?: unknown; ids?: unknown },
  deps: TrustDeps = defaultTrustDeps,
  by: Actor = NOBODY,
): Promise<TrustDestinationsResult | Failure> {
  const tinId = idOf(input.tinId);
  if (!tinId) return fail('invalid_id');
  if (!(await getTin(tenantId, tinId))) return fail('tin_not_found');

  let rows: Destination[];
  let notFound: string[] = [];
  let remaining = 0;
  if (input.ids !== undefined) {
    if (!Array.isArray(input.ids)) return fail('invalid_id');
    const wanted: string[] = [];
    for (const raw of input.ids) {
      const id = idOf(raw);
      if (!id) return fail('invalid_id');
      if (!wanted.includes(id)) wanted.push(id);
    }
    if (wanted.length > MAX_BATCH) return fail('too_many', MAX_BATCH);
    rows = await getDestinations(tenantId, tinId, wanted);
    notFound = wanted.filter((id) => !rows.some((r) => r.id === id));
  } else {
    const pending = (await listDestinations(tenantId, tinId)).filter((d) => d.trustStatus === 'pending');
    rows = pending.slice(0, MAX_BATCH);
    remaining = pending.length - rows.length;
  }

  // The same budget as an add: the checks are paid for before they are asked, and over it nothing runs.
  if (rows.length > 0 && deps.budget) {
    const { limits } = await getEntitlements(tenantId);
    if (limits.addresses !== null && !deps.budget.spend(tenantId, rows.length)) return fail('rate_limited');
  }
  // A person asked to check these again: a new screening each, never an answer remembered from a moment ago.
  const readouts = await runTrustChecks(tenantId, rows.map((d) => d.address), deps, { fresh: true });
  const destinations: Destination[] = [];
  const stillFlagged: string[] = [];
  for (const d of rows) {
    const readout = readouts.get(d.address);
    if (!readout) {
      destinations.push(d);
      continue;
    }
    if (d.trustStatus === 'flagged' && readout.result !== 'fail') {
      // Kept as it is, readout and all: the reasons it was flagged stay on record.
      stillFlagged.push(d.id);
      destinations.push(d);
      continue;
    }
    const status = nextTrustStatus(d.trustStatus, readout);
    const checkedAt = storedTime(readout.checkedAt);
    const written = await recordTrust(tenantId, d.id, { status, readout, checkedAt }, { by });
    if (status === 'flagged') await forgetWarm(tenantId, d.address);
    destinations.push(written ? { ...d, trustStatus: status, trustCheckedAt: checkedAt, trust: readout } : d);
  }
  return { ok: true, tinId, destinations, stillFlagged, notFound, remaining };
}

export async function listTinDestinations(
  tenantId: string,
  tinIdRaw: unknown,
): Promise<{ ok: true; destinations: Destination[] } | Failure> {
  const tinId = idOf(tinIdRaw);
  if (!tinId) return fail('invalid_id');
  if (!(await getTin(tenantId, tinId))) return fail('tin_not_found');
  return { ok: true, destinations: await listDestinations(tenantId, tinId) };
}

/**
 * Takes a destination out of the watched set. The row stays as history; the same address can be added again
 * later, and then it is screened again: removing it forgets what was remembered of the account's screenings,
 * because "remove it and add it back" is how a flagged address is checked again (a flag is never cleared by a check).
 */
export async function removeDestination(
  tenantId: string,
  id: unknown,
  input: { reason?: unknown } = {},
  by: Actor = NOBODY,
): Promise<{ ok: true } | Failure> {
  const destinationId = idOf(id);
  if (!destinationId) return fail('invalid_id');
  const why = cleanReason(input.reason);
  if (!why.ok) return fail('reason_too_long', MAX_REASON_LENGTH);
  if (!(await softDeleteDestination(tenantId, destinationId, nowUtc(), { by, reason: why.reason }))) return fail('destination_not_found');
  forgetAnswersOf(tenantId);
  return { ok: true };
}

/**
 * Puts a new address in the place of a registered one, in one step. It asks for two things an add does
 * not: how the person confirmed the new address (`not_confirmed` is an answer), and a short reason. Both
 * go in the line that records the change, with the sign-in and what the checks said.
 *
 * The chain and the label stay; only the address changes. It takes no new place, so it works on a plan
 * that is full. The new address gets the checks an added one gets, paid for from the same budget, and
 * they run before anything is written:
 *
 *   - every check came back without a flag: the new address is trusted;
 *   - a check could not run: it goes on the list as pending, exactly as an added one would;
 *   - a check flags it: it goes on the list flagged, as an added one would. The old address still comes
 *     off. The person has said it is no longer the right one, and leaving it trusted would have the
 *     agent go on paying it, while a flagged one is answered as flagged until a person deals with it.
 */
export async function changeDestination(
  tenantId: string,
  input: { id?: unknown; address?: unknown; confirmedBy?: unknown; reason?: unknown },
  deps: TrustDeps = defaultTrustDeps,
  by: Actor = NOBODY,
): Promise<{ ok: true; replaced: string; destination: Destination } | Failure> {
  const destinationId = idOf(input.id);
  if (!destinationId) return fail('invalid_id');
  const confirmedBy = confirmationOf(input.confirmedBy);
  if (!confirmedBy) return fail('confirmation_required');
  const why = cleanReason(input.reason);
  if (!why.ok) return fail('reason_too_long', MAX_REASON_LENGTH);
  if (!why.reason) return fail('reason_required');

  const old = await getLiveDestination(tenantId, destinationId);
  if (!old) return fail('destination_not_found');
  const address = normalizeAddress(old.chain, input.address);
  if (!address) return fail(old.chain === 'tron' ? 'invalid_tron_address' : 'invalid_address');
  if (address === old.address) return fail('same_address');
  if (await findLiveDestination(tenantId, old.tinId, old.chain, address)) return fail('already_registered');

  const { limits } = await getEntitlements(tenantId);
  if (limits.addresses !== null && deps.budget && !deps.budget.spend(tenantId, 1)) return fail('rate_limited');
  const readout = (await runTrustChecks(tenantId, [address], deps)).get(address) ?? null;
  const status: TrustStatus = readout ? nextTrustStatus(null, readout) : 'pending';
  const r = await replaceDestination(
    tenantId,
    old,
    { address, status, readout, checkedAt: readout ? storedTime(readout.checkedAt) : null, at: nowUtc() },
    { by, reason: why.reason, confirmedBy },
  );
  // Another request got there first: nothing was written, and the list is as that request left it.
  if (r.kind === 'duplicate') return fail('already_registered');
  if (r.kind === 'gone') return fail('destination_not_found');
  if (status === 'flagged') await forgetWarm(tenantId, address);
  forgetAnswersOf(tenantId);
  return { ok: true, replaced: old.id, destination: r.destination };
}

// ── The ledger ───────────────────────────────────────────────────────────────

export const DEFAULT_EVENT_PAGE = 50;
export const MAX_EVENT_PAGE = 200;

/**
 * An event as the endpoint answers it: the ledger row, and whether the key that asked is still
 * active. The caller's hash (`sourceIp`) is metadata for the Vault and is not part of the answer.
 */
export interface EventView extends Omit<LedgerEvent, 'sourceIp'> {
  keyStatus: 'active' | 'pending' | 'revoked' | 'unknown' | null;
}

export type EventPage = { ok: true; events: EventView[]; next: string | null };

/** A page of an agent's ledger: its checks and transfers, and the changes to its list between them. */
export type LedgerPage = { ok: true; events: Array<EventView | ListChangeView>; next: string | null };

/** Newest first, by time and then id: the order the ledger's own query and its cursor use. */
const newestFirst = (a: { at: string; id: string }, b: { at: string; id: string }): number =>
  a.at === b.at ? (a.id < b.id ? 1 : a.id > b.id ? -1 : 0) : a.at < b.at ? 1 : -1;

/**
 * The list changes that belong on one page of the ledger: at most `limit` + 1 of them, so the caller can
 * tell whether more wait. A narrowed page (transfers not on the list) has none.
 */
async function listChangesFor(tenantId: string, tinId: string, limit: number, before: { at: string; id: string } | null): Promise<ListChangeView[]> {
  const [recorded, earlier] = await Promise.all([listRecorded(tenantId, tinId, { limit: limit + 1, before }), listUnrecorded(tenantId, tinId)]);
  const older = before ? earlier.filter((c) => newestFirst(before, c) < 0) : earlier;
  return [...recorded, ...older].sort(newestFirst).slice(0, limit + 1);
}

/**
 * A tin's ledger, newest first. Changes to the approved list (./listStore.ts) stand among the checks
 * and transfers in time order, and one cursor pages over all of them. They are read here, for the
 * agent's page, and nowhere else yet: the signed export, the reports and the live feed read
 * agent_events on their own and hold checks and transfers only.
 *
 * `limit` and `before` come straight from a query string, so both
 * are checked here: a limit that is not a positive integer falls back to the default and is
 * capped, and a cursor that is not one this code made is refused.
 */
export async function listTinEvents(
  tenantId: string,
  tinId: unknown,
  opts: { limit?: unknown; before?: unknown; filter?: unknown } = {},
): Promise<LedgerPage | Failure> {
  const id = idOf(tinId);
  if (!id) return fail('invalid_id');
  const tin = await getTin(tenantId, id);
  if (!tin) return fail('tin_not_found');
  const asked = Number(opts.limit);
  const limit = Number.isInteger(asked) && asked >= 1 ? Math.min(asked, MAX_EVENT_PAGE) : DEFAULT_EVENT_PAGE;
  let before: { at: string; id: string } | null = null;
  if (opts.before != null && opts.before !== '') {
    before = parseCursor(opts.before);
    if (!before) return fail('invalid_cursor');
  }
  // The one narrowing a page can ask for; any other word is no narrowing at all, never a guess.
  const filter: LedgerFilter | null = opts.filter === 'unregistered' ? 'unregistered' : null;
  const [page, changes] = await Promise.all([
    listEvents(tenantId, tin.id, { limit, before, filter }),
    filter ? [] : listChangesFor(tenantId, tin.id, limit, before),
  ]);
  // A rotated key stays on the events it made, marked: the ledger never forgets who asked.
  const statuses = new Map((await listAgentKeys(tenantId)).map((k) => [k.id, k.status]));
  const events = page.events.map(({ sourceIp: _hash, ...e }): EventView => ({ ...e, keyStatus: e.keyId ? (statuses.get(e.keyId) ?? 'unknown') : null }));
  const all: LedgerPage['events'] = [...events, ...changes].sort(newestFirst);
  const shown = all.slice(0, limit);
  const more = page.next !== null || all.length > limit;
  return { ok: true, events: shown, next: more && shown.length ? cursorOf(shown[shown.length - 1]) : null };
}

// ── One wallet's windows ─────────────────────────────────────────────────────

/** The rows a wallet window loads at a time: it shows about eight and scrolls; "load more" asks for the next ones. */
export const WALLET_WINDOW_PAGE = 25;

/** A direction from a query string: `in` or `out`, and nothing else. */
export const directionOf = (raw: unknown): TransferDirection | null => (raw === 'in' || raw === 'out' ? raw : null);

/**
 * One page of one of the agent's own wallets, in one direction, newest first: what it received (`in`)
 * or what it sent (`out`). Everything comes from a query string, so all of it is checked here: the
 * agent and the wallet must be this account's, and the wallet that agent's; a limit falls back to
 * WALLET_WINDOW_PAGE and is capped; a cursor this code did not make is refused.
 */
export async function listWalletWindow(
  tenantId: string,
  opts: { tinId: unknown; walletId: unknown; direction: unknown; limit?: unknown; before?: unknown },
): Promise<(EventPage & { chain: AgentWallet['chain'] }) | Failure> {
  const tinId = idOf(opts.tinId);
  const walletId = idOf(opts.walletId);
  if (!tinId || !walletId) return fail('invalid_id');
  const direction = directionOf(opts.direction);
  if (!direction) return fail('invalid_format');
  const tin = await getTin(tenantId, tinId);
  if (!tin) return fail('tin_not_found');
  const wallet = (await listWallets(tenantId, tin.id)).find((w) => w.id === walletId);
  if (!wallet) return fail('wallet_not_found');
  const asked = Number(opts.limit);
  const limit = Number.isInteger(asked) && asked >= 1 ? Math.min(asked, MAX_EVENT_PAGE) : WALLET_WINDOW_PAGE;
  let before: { at: string; id: string } | null = null;
  if (opts.before != null && opts.before !== '') {
    before = parseCursor(opts.before);
    if (!before) return fail('invalid_cursor');
  }
  const page = await listWalletTransfers(tenantId, tin.id, { chain: wallet.chain, wallet: wallet.address, direction, limit, before });
  // A transfer has no key behind it, so there is no key status to look up.
  return { ok: true, events: page.events.map(({ sourceIp: _hash, ...e }) => ({ ...e, keyStatus: null })), next: page.next, chain: wallet.chain };
}

// ── Watching the destinations ────────────────────────────────────────────────

/** How long one owner-triggered read may keep starting new calls: the web request has to answer well inside the host's limit. */
export const REFRESH_DEADLINE_MS = 20_000;

// A read of one tin at a time per process; a second ask while one runs is told so instead of doubling the explorer calls.
const refreshing = new Set<string>();

/**
 * Reads the chain now for one tin: the same pass the daily job runs, bounded by a deadline, so a
 * tin with many wallets may answer `partial` and finish on the next call or the daily run (the
 * cursor keeps what was read). The answer names the owner's own wallets and says nothing about
 * any address that is not in the registry.
 */
export async function refreshTin(
  tenantId: string,
  tinIdRaw: unknown,
  deps: WatchDeps = defaultWatchDeps,
): Promise<{ ok: true; pass: TinPassReport } | Failure> {
  const tinId = idOf(tinIdRaw);
  if (!tinId) return fail('invalid_id');
  const tin = await getTin(tenantId, tinId);
  if (!tin) return fail('tin_not_found');
  const key = `${tenantId}|${tin.id}`;
  if (refreshing.has(key)) return fail('refresh_in_progress');
  refreshing.add(key);
  try {
    return { ok: true, pass: await runTinPass(tenantId, tin, deps, { deadlineAt: deps.now() + REFRESH_DEADLINE_MS }) };
  } finally {
    refreshing.delete(key);
  }
}

/** What a tin's recorded transfers add up to: raw value in (bought) and out (sold), in USD at the time of each transfer. */
export async function getTinTotals(tenantId: string, tinIdRaw: unknown): Promise<{ ok: true; tinId: string; totals: TinTotals } | Failure> {
  const tinId = idOf(tinIdRaw);
  if (!tinId) return fail('invalid_id');
  const tin = await getTin(tenantId, tinId);
  if (!tin) return fail('tin_not_found');
  return { ok: true, tinId: tin.id, totals: await sumTransactions(tenantId, tin.id) };
}
