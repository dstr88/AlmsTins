/**
 * Agent Vault addresses: which chains the Vault tracks, how an address is normalized on each
 * one, and how a pasted list becomes destinations. Everything here is pure (no database, no
 * network), so it is unit-tested directly.
 *
 * The normalized form is what the Vault stores and what "one live row per (tenant, tin, chain,
 * address)" compares, so two spellings of one wallet can never be two destinations. An agent's
 * approved list takes four EVM chains (Ethereum, Polygon, Avalanche, Base) and Tron; the agent's own
 * wallets, which are the ones the Vault watches, are on the four EVM chains only. A new chain is one
 * entry in CHAIN_RULES. An address on any other chain is refused with a reason, never stored
 * half-understood.
 *
 * The shape of an address says whether it is on Tron: a 0x address never is, and a T address is on
 * nothing else. So a pasted T address is Tron whatever chain was picked for the paste.
 */

import { isCheckedTronAddress, looksLikeTron } from '@/lib/addressChecksum';
import { EVM_ADDRESS_ANY_PREFIX, EVM_ADDRESS_ANY_PREFIX_SOURCE } from '@/lib/addressFormats';
import { CHAINS, VAULT_CHAINS, VAULT_LIST_CHAINS } from '@/lib/chains';

export { isCheckedTronAddress, looksLikeTron, VAULT_CHAINS, VAULT_LIST_CHAINS };
/** A chain the Vault watches: the ones an agent's own wallet can be on. */
export type VaultChain = (typeof VAULT_CHAINS)[number];
/** A chain an address on an agent's approved list can be on: the watched ones, and Tron. */
export type VaultListChain = (typeof VAULT_LIST_CHAINS)[number];

/**
 * What a pasted list or a client may call each chain. A Map, so a name like "constructor" is never a hit.
 * Each chain's name, and its coin's symbol: ethereum/eth, polygon/pol, avalanche/avax. A symbol two
 * chains share stays with the first: Base's coin is ETH too, and "eth" still means Ethereum, so Base
 * is called only by its name.
 */
const CHAIN_NAMES = new Map<string, VaultChain>(VAULT_CHAINS.map((c): [string, VaultChain] => [c, c]));
for (const c of VAULT_CHAINS) {
  const symbol = CHAINS[c].native.symbol.toLowerCase();
  if (!CHAIN_NAMES.has(symbol)) CHAIN_NAMES.set(symbol, c);
}
// Polygon's coin before the 2024 rename.
CHAIN_NAMES.set('matic', 'polygon');

/** The same, with the chains only an approved list takes: tron/trx. */
const LIST_CHAIN_NAMES = new Map<string, VaultListChain>(CHAIN_NAMES);
for (const name of ['tron', CHAINS.tron.native.symbol.toLowerCase()]) LIST_CHAIN_NAMES.set(name, 'tron');

/** The canonical chain for a name (case and surrounding spaces ignored), or null if the Vault does not watch it. */
export function parseChain(raw: unknown): VaultChain | null {
  if (typeof raw !== 'string') return null;
  return CHAIN_NAMES.get(raw.trim().toLowerCase()) ?? null;
}

/** The canonical chain for a name on an approved list, or null if an address there cannot be listed. */
export function parseListChain(raw: unknown): VaultListChain | null {
  if (typeof raw !== 'string') return null;
  return LIST_CHAIN_NAMES.get(raw.trim().toLowerCase()) ?? null;
}

interface ChainRule {
  /** The normalized address, or null when the text is not an address on this chain. */
  normalize(raw: string): string | null;
}

// An EVM address is the same 20 bytes on every EVM chain, written as 0x plus 40 hex digits. The
// letter case carries only an optional checksum, never identity, so the lowercase form is the
// canonical one (the same form Verify's registry and lookups key on).
const evm: ChainRule = { normalize: (raw) => (EVM_ADDRESS_ANY_PREFIX.test(raw) ? raw.toLowerCase() : null) };

// A Tron address's letter case is part of the address: changing one letter's case is another address,
// and almost always no address at all. It is kept exactly as typed, here and everywhere after.
const tron: ChainRule = { normalize: (raw) => (isCheckedTronAddress(raw) ? raw : null) };

const CHAIN_RULES: Record<VaultListChain, ChainRule> = {
  ethereum: evm,
  polygon: evm,
  avalanche: evm,
  base: evm,
  tron,
};

/**
 * An address as the Vault stores it, for looking a stored row up: a 0x address in lowercase, anything
 * else exactly as it is, because letter case is part of it.
 */
export const storedCase = (address: string): string => (/^0x/i.test(address) ? address.toLowerCase() : address);

/**
 * The normalized form of `raw` on `chain`, or null when the chain cannot be listed or the text is
 * not an address there. Surrounding whitespace is ignored; nothing inside the address is
 * "repaired" (a typo is a rejection, not a guess).
 */
export function normalizeAddress(chain: unknown, raw: unknown): string | null {
  const c = parseListChain(chain);
  if (!c || typeof raw !== 'string') return null;
  return CHAIN_RULES[c].normalize(raw.trim());
}

// ── Pasted lists ─────────────────────────────────────────────────────────────

export const MAX_LABEL_LENGTH = 80;
/** A pasted line longer than this is refused outright (it is not a destination row). */
export const MAX_LINE_LENGTH = 500;

export type RejectReason =
  | 'no_address'
  | 'bad_address'
  /** A T address with a mistyped character, a wrong length, or its capital letters lost. */
  | 'bad_tron_address'
  | 'several_addresses'
  | 'unsupported_chain'
  /** The address and the network do not go together: a 0x address as Tron, or a T address on a line that names another network. */
  | 'wrong_chain'
  | 'line_too_long';

export interface ParsedEntry {
  /** 1-based line of the pasted text. */
  line: number;
  chain: VaultListChain;
  /** Normalized (see normalizeAddress). */
  address: string;
  label: string | null;
}

export interface RejectedLine {
  line: number;
  reason: RejectReason;
  /** The line as pasted, cut to 80 characters. */
  text: string;
}

export interface ParsedDestinations {
  entries: ParsedEntry[];
  rejected: RejectedLine[];
}

// An EVM address as a token of its own: no letter or digit on either side, so the first 40 digits
// of a longer hex value (a 32-byte address, a transaction hash) are never read as an address.
const ADDRESS_TOKEN = new RegExp(`(?<![0-9A-Za-z])${EVM_ADDRESS_ANY_PREFIX_SOURCE}(?![0-9A-Za-z])`, 'g');
// Any word of letters and digits long enough to be a Tron address; looksLikeTron and the checksum decide.
const WORD_TOKEN = /(?<![0-9A-Za-z])[0-9A-Za-z]{30,38}(?![0-9A-Za-z])/g;
// Any 0x-prefixed token, to tell "an address with a typo" from "no address on this line".
const HEX_TOKEN = /(?<![0-9A-Za-z])0[xX][0-9A-Za-z]*/;
// A long single word of letters and digits: what an address on another chain looks like.
const LONG_WORD = /(?<![0-9A-Za-z])[0-9A-Za-z]{26,90}(?![0-9A-Za-z])/;
const HEADER_WORDS = new Set(['address', 'wallet', 'wallet address', 'destination']);

/** Cells of one pasted line: comma, tab, semicolon or pipe separated, with "double quoted" cells kept whole. */
function splitCells(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
      } else cur += c;
    } else if (c === '"' && cur.trim() === '') {
      quoted = true;
      cur = '';
    } else if (c === ',' || c === '\t' || c === ';' || c === '|') {
      cells.push(cur);
      cur = '';
    } else cur += c;
  }
  cells.push(cur);
  return cells.map((s) => s.trim());
}

const clip = (s: string) => s.slice(0, 80);

/** A label for display: control characters out, whitespace collapsed, loose separators trimmed, 80 characters at most. */
function cleanLabel(parts: string[]): string | null {
  const joined = parts
    .join(' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-:=>]+|[\s\-:=>]+$/g, '');
  if (!joined) return null;
  return Array.from(joined).slice(0, MAX_LABEL_LENGTH).join('');
}

/**
 * Reads a pasted list, one destination per line, in any of the shapes people paste:
 *
 *   0x…                      address only
 *   0x…, Kraken deposit      address, label (or label, address)
 *   polygon, 0x…, Payroll    a chain name or ticker in any cell sets that line's chain
 *   T…, USDT payouts         a Tron address, which is Tron whatever `defaultChain` is
 *
 * Cells are separated by comma, tab, semicolon or pipe ("double quotes" keep a cell whole). Blank
 * lines and lines starting with # or // are skipped, and so is a first line that is a header
 * ("address,label"). Every other line ends up in `entries` or in `rejected` with a reason, so
 * nothing a person pasted vanishes without a word. `defaultChain` applies to a 0x line with no chain;
 * with Tron as the default, such a line is refused (`wrong_chain`), never read as another chain's.
 */
export function parseDestinationText(text: string, defaultChain: VaultListChain): ParsedDestinations {
  const entries: ParsedEntry[] = [];
  const rejected: RejectedLine[] = [];
  const lines = String(text ?? '').split(/\r\n|\r|\n/);
  let seenContent = false;

  for (const [index, rawLine] of lines.entries()) {
    const line = index + 1;
    const body = rawLine.trim();
    if (!body || body.startsWith('#') || body.startsWith('//')) continue;
    const isFirst = !seenContent;
    seenContent = true;

    if (body.length > MAX_LINE_LENGTH) {
      rejected.push({ line, reason: 'line_too_long', text: clip(body) });
      continue;
    }

    const cells = splitCells(body);
    const found: Array<{ cell: number; address: string }> = [];
    for (const [cell, value] of cells.entries()) {
      for (const m of value.matchAll(ADDRESS_TOKEN)) found.push({ cell, address: m[0] });
      for (const m of value.matchAll(WORD_TOKEN)) if (isCheckedTronAddress(m[0])) found.push({ cell, address: m[0] });
    }

    if (found.length === 0) {
      if (isFirst && cells.some((c) => HEADER_WORDS.has(c.toLowerCase()))) continue; // a header row
      const reason: RejectReason = HEX_TOKEN.test(body) ? 'bad_address' : (body.match(WORD_TOKEN) ?? []).some(looksLikeTron) ? 'bad_tron_address' : LONG_WORD.test(body) ? 'unsupported_chain' : 'no_address';
      rejected.push({ line, reason, text: clip(body) });
      continue;
    }
    if (found.length > 1) {
      rejected.push({ line, reason: 'several_addresses', text: clip(body) });
      continue;
    }

    const { cell: addressCell, address } = found[0];
    const onTron = isCheckedTronAddress(address);
    let chain: VaultListChain | null = null;
    const labelParts: string[] = [];
    for (const [cell, value] of cells.entries()) {
      if (cell === addressCell) {
        const rest = value.replace(address, ' ').trim();
        if (rest) labelParts.push(rest);
        continue;
      }
      const named = parseListChain(value);
      if (named && !chain) { chain = named; continue; }
      if (value) labelParts.push(value);
    }

    // A T address is on Tron and nowhere else, so the chain picked for the paste does not apply to it.
    const lineChain: VaultListChain = chain ?? (onTron ? 'tron' : defaultChain);
    if (onTron !== (lineChain === 'tron')) {
      rejected.push({ line, reason: 'wrong_chain', text: clip(body) });
      continue;
    }
    const normalized = normalizeAddress(lineChain, address);
    if (!normalized) {
      rejected.push({ line, reason: 'bad_address', text: clip(body) });
      continue;
    }
    entries.push({ line, chain: lineChain, address: normalized, label: cleanLabel(labelParts) });
  }

  return { entries, rejected };
}

export interface RepeatedEntry {
  line: number;
  chain: VaultListChain;
  address: string;
}

/**
 * One entry per (chain, address): the first line wins, and a later line fills in a label the first
 * one lacked. Later repeats are returned so the caller can say they were skipped.
 */
export function dedupeEntries(entries: readonly ParsedEntry[]): { unique: ParsedEntry[]; repeated: RepeatedEntry[] } {
  const seen = new Map<string, ParsedEntry>();
  const unique: ParsedEntry[] = [];
  const repeated: RepeatedEntry[] = [];
  for (const e of entries) {
    const key = `${e.chain}:${e.address}`;
    const prior = seen.get(key);
    if (!prior) {
      const copy = { ...e };
      seen.set(key, copy);
      unique.push(copy);
      continue;
    }
    if (!prior.label && e.label) prior.label = e.label;
    repeated.push({ line: e.line, chain: e.chain, address: e.address });
  }
  return { unique, repeated };
}
