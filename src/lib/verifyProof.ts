/**
 * Almstins Verify — Phase 3: proof of control (domain attestation).
 *
 * A destination owner proves they control the domain that publishes an address by
 * hosting an Almstins-issued challenge at
 *   https://<domain>/.well-known/almstins-verify.json
 * We fetch it server-side, confirm the challenge token matches the one we issued
 * to THIS tenant for THIS domain (account-bound: copying another entity's file
 * fails — it carries their token, not ours), and read the address list the domain
 * vouches for. The caller then flips any of the tenant's registered destinations
 * whose value appears in that list to proof_status='proven'.
 *
 * This module is pure mechanism — NO database. It returns structured outcome codes
 * (never human prose) so the UI maps them to localized EN/ES/FR copy, the same way
 * the safety overlay maps wallet-check/dapp-check verdicts. Storage + the endpoints
 * that issue/record challenges live in verifyRegistry.ts and the API layer.
 *
 * NON-NEGOTIABLE: read-only, no custody, no fund movement, no attribution. Proving
 * a domain is owner→self self-disclosure ("this domain is mine"), never a global
 * address→identity map.
 */
import { randomBytes } from 'node:crypto';
import { lookup, resolveTxt } from 'node:dns/promises';
import { isIP } from 'node:net';
import { decryptRosterDocument } from './verifyEncryption';
import { EVM_ADDRESS } from '@/lib/addressFormats';

/** Where the owner publishes the proof. The path is fixed; the file is per-domain. */
export const WELL_KNOWN_PATH = '/.well-known/almstins-verify.json';

/**
 * Canonical path where a platform serves its live address list for the entity pull.
 * Deliberately UNBRANDED: the public strategy is that the proof format stays boring
 * and vendor-neutral ("whoever tries to own that standard will lose to whoever makes
 * it boring") — a standard carrying our name inside it would contradict the pitch.
 * Any on-domain https path still validates (validateEntityEndpoint); the legacy
 * convention `/almstins/addresses` keeps working for platforms already serving it.
 */
export const WELL_KNOWN_ADDRESSES_PATH = '/.well-known/payment-addresses';

const CHALLENGE_PREFIX = 'almstins-verify-';
const FETCH_TIMEOUT_MS = 8_000;
const MAX_BYTES = 64 * 1024; // any other page: cap to avoid a hostile large body
/** One proof file, encrypted list or list page: about ten thousand addresses. Over it is an error, never a shorter list. */
const MAX_LIST_BYTES = 1024 * 1024;
/** The time one platform's whole list may take, however many pages it has. */
const LIST_BUDGET_MS = 5 * 60_000;
const LIST_PAGE_TIMEOUT_MS = 20_000;

/** Outcome codes — each maps to a localized string in src/i18n/dashboard/verify.ts. */
export type ProofFailCode =
  | 'invalid_domain'     // not a public domain we can fetch (malformed, IP literal, or SSRF-blocked)
  | 'unreachable'        // DNS/connection/timeout/non-200 — file not published or server down
  | 'malformed'          // fetched, but not the JSON shape we expect
  | 'challenge_mismatch'; // file present, but its challenge token isn't the one we issued

export type ProofResult =
  | { ok: true; addresses: string[] } // challenge matched; normalized addresses the domain vouches for
  | { ok: false; code: ProofFailCode };

/** Issue an account-bound challenge token. Stored per (tenant, domain) by the caller. */
export function generateChallenge(): string {
  return CHALLENGE_PREFIX + randomBytes(16).toString('hex');
}

/** The exact file the owner must publish, so the UI/docs can show a copy-paste sample. */
export function buildProofFile(challenge: string, addresses: string[]): string {
  return JSON.stringify({ almstins: { version: 1, challenge, addresses } }, null, 2);
}

// ── SSRF guard ──────────────────────────────────────────────────────────────
// We fetch a user-supplied domain server-side, so an attacker could try to point
// us at internal infrastructure. Defense: https-only, reject IP-literal/localhost
// hosts, resolve DNS and block any private/loopback/link-local/ULA result, no
// redirects, hard timeout, capped body. Residual: DNS-rebinding between our lookup
// and fetch — acceptable for a low-frequency, authenticated, owner-initiated proof.

function ipv4ToLong(ip: string): number | null {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const o = m.slice(1).map(Number);
  if (o.some((n) => n > 255)) return null;
  return ((o[0] << 24) >>> 0) + (o[1] << 16) + (o[2] << 8) + o[3];
}

function isPrivateIpv4(ip: string): boolean {
  const n = ipv4ToLong(ip);
  if (n === null) return true; // unparseable → treat as unsafe
  const inRange = (base: string, bits: number): boolean => {
    const b = ipv4ToLong(base);
    if (b === null) return false;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (n & mask) === (b & mask);
  };
  return (
    inRange('0.0.0.0', 8) ||      // "this network"
    inRange('10.0.0.0', 8) ||     // RFC1918
    inRange('100.64.0.0', 10) ||  // CGNAT
    inRange('127.0.0.0', 8) ||    // loopback
    inRange('169.254.0.0', 16) || // link-local (incl. 169.254.169.254 cloud metadata)
    inRange('172.16.0.0', 12) ||  // RFC1918
    inRange('192.0.0.0', 24) ||   // IETF protocol assignments
    inRange('192.168.0.0', 16) || // RFC1918
    inRange('198.18.0.0', 15) ||  // benchmarking
    inRange('224.0.0.0', 4) ||    // multicast
    inRange('240.0.0.0', 4)       // reserved
  );
}

function isPrivateIp(ip: string): boolean {
  const fam = isIP(ip);
  if (fam === 4) return isPrivateIpv4(ip);
  if (fam === 6) {
    const lc = ip.toLowerCase();
    const mapped = lc.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); // IPv4-mapped
    if (mapped) return isPrivateIpv4(mapped[1]);
    return (
      lc === '::1' || lc === '::' ||
      lc.startsWith('fc') || lc.startsWith('fd') ||                 // fc00::/7 unique-local
      /^fe[89ab]/.test(lc) ||                                       // fe80::/10 link-local
      lc.startsWith('ff')                                           // multicast
    );
  }
  return true; // not a recognizable IP → unsafe
}

/**
 * Normalize a user-supplied domain to a bare hostname we're willing to fetch, or
 * null if it's not a public domain. Accepts "shop.com", "https://shop.com/x", etc.
 */
export function normalizeProofDomain(raw: string): string | null {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s || s.length > 253) return null;
  let host: string;
  try {
    host = new URL(/^https?:\/\//.test(s) ? s : `https://${s}`).hostname;
  } catch {
    return null;
  }
  if (!host || isIP(host)) return null;                 // we attest domains, not IP literals
  if (host === 'localhost' || host.endsWith('.localhost')) return null;
  if (host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) return null; // must be a dotted public-style name
  return host;
}

/** Resolve the host and confirm every resolved IP is public. */
async function hostResolvesPublic(host: string): Promise<boolean> {
  try {
    const records = await lookup(host, { all: true });
    if (!records.length) return false;
    return records.every((r) => !isPrivateIp(r.address));
  } catch {
    return false;
  }
}

/** A user-supplied address we're willing to fetch, before its host is resolved: https, a dotted public name. */
function publicHttpsUrl(raw: string, base?: URL): URL | null {
  try {
    const s = (raw ?? '').trim();
    if (!base && !/^https?:\/\//i.test(s)) return null;
    const u = new URL(s, base);
    return u.protocol === 'https:' && normalizeProofDomain(u.hostname) ? u : null;
  } catch {
    return null;
  }
}

export type SafeFetchResult =
  | { ok: true; text: string }
  | { ok: false; code: 'invalid_url' | 'unreachable' };

/**
 * SSRF-guarded GET of a user-supplied public URL (full URL, may have a path). Same
 * defense as the proof fetch: https-only, reject IP-literal/localhost hosts, resolve
 * DNS and block any private result, no redirects, hard timeout, capped body (`whole`: a body
 * over the cap is a failure instead of its start). Used by
 * the published-source swap monitor to read a merchant's OWN public page server-side.
 */
export async function safeFetchPublicUrl(
  rawUrl: string,
  opts: { timeoutMs?: number; maxBytes?: number; accept?: string; whole?: boolean } = {},
): Promise<SafeFetchResult> {
  const timeoutMs = opts.timeoutMs ?? FETCH_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? MAX_BYTES;
  const u = publicHttpsUrl(rawUrl);
  if (!u || !(await hostResolvesPublic(u.hostname))) return { ok: false, code: 'invalid_url' };
  try {
    const res = await fetch(u.toString(), {
      redirect: 'error', // a redirect could bounce us to an internal host — refuse it
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: opts.accept ?? 'text/html,application/xhtml+xml' },
    });
    if (!res.ok) return { ok: false, code: 'unreachable' };
    const { text, truncated } = await readUpTo(res, maxBytes);
    // `whole`: half of a list is never read as the list.
    return truncated && opts.whole ? { ok: false, code: 'unreachable' } : { ok: true, text };
  } catch {
    return { ok: false, code: 'unreachable' };
  }
}

export type SafePageResult =
  /** `truncated`: the page is longer than maxBytes and `text` is only its start. */
  | { ok: true; text: string; truncated: boolean }
  | { ok: false; code: 'invalid_url' | 'unreachable' | 'redirects' };

/**
 * The same guarded GET for a web page a customer would open, which may redirect (http://shop.com to
 * https://www.shop.com/pay). Each step is a new user-controlled address, so each one passes the
 * whole guard before it is fetched: https, a public name, and public IPs only. At most
 * `maxRedirects` steps, one deadline for all of them, and the body is read only up to maxBytes.
 */
export async function safeFetchPublicPage(
  rawUrl: string,
  opts: { timeoutMs?: number; maxBytes?: number; maxRedirects?: number } = {},
): Promise<SafePageResult> {
  const maxBytes = opts.maxBytes ?? MAX_BYTES;
  const maxRedirects = opts.maxRedirects ?? 3;
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 15_000);
  let u = publicHttpsUrl(rawUrl);
  for (let step = 0; ; step++) {
    if (!u || !(await hostResolvesPublic(u.hostname))) return { ok: false, code: step === 0 ? 'invalid_url' : 'unreachable' };
    try {
      const res: Response = await fetch(u.toString(), {
        redirect: 'manual', // followed here, so every step is checked first
        signal,
        headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'AlmstinsVerify/1.0 (+https://almstins.com/verify)' },
      });
      const to = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (to) {
        await res.body?.cancel().catch(() => undefined);
        if (step >= maxRedirects) return { ok: false, code: 'redirects' };
        u = publicHttpsUrl(to, u);
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        return { ok: false, code: 'unreachable' };
      }
      return { ok: true, ...(await readUpTo(res, maxBytes)) };
    } catch {
      return { ok: false, code: 'unreachable' };
    }
  }
}

/** The first maxBytes of a body, and whether there was more. The rest is never downloaded. */
async function readUpTo(res: Response, maxBytes: number): Promise<{ text: string; truncated: boolean }> {
  const reader = res.body?.getReader?.();
  if (!reader) {
    const body = typeof res.text === 'function' ? await res.text() : '';
    return { text: body.slice(0, maxBytes), truncated: body.length > maxBytes };
  }
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { text: text + decoder.decode(), truncated: false };
    const room = maxBytes - size;
    if (value.byteLength > room) {
      text += decoder.decode(value.subarray(0, room));
      await reader.cancel().catch(() => undefined);
      return { text, truncated: true };
    }
    size += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
}

interface ProofFile { challenge: string; addresses: string[] }

function parseProofFile(text: string): ProofFile | null {
  let data: any;
  try { data = JSON.parse(text); } catch { return null; }
  const node = data?.almstins ?? data; // tolerate either namespaced or flat
  const challenge = typeof node?.challenge === 'string' ? node.challenge.trim() : '';
  const addresses = Array.isArray(node?.addresses)
    ? node.addresses.filter((a: unknown): a is string => typeof a === 'string')
    : [];
  if (!challenge) return null;
  return { challenge, addresses };
}

/**
 * Fetch and verify the proof published at the domain against the challenge we
 * issued. On success, returns the normalized addresses the domain vouches for.
 */
export async function verifyDomainProof(rawDomain: string, expectedChallenge: string): Promise<ProofResult> {
  const host = normalizeProofDomain(rawDomain);
  if (!host) return { ok: false, code: 'invalid_domain' };
  if (!(await hostResolvesPublic(host))) return { ok: false, code: 'invalid_domain' };

  const url = `https://${host}${WELL_KNOWN_PATH}`;
  let text: string;
  try {
    const res = await fetch(url, {
      redirect: 'error', // a redirect could bounce us to an internal host — refuse it
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { ok: false, code: 'unreachable' };
    const body = await readUpTo(res, MAX_LIST_BYTES);
    if (body.truncated) return { ok: false, code: 'unreachable' }; // Too long to read whole: never judged by its start.
    text = body.text;
  } catch {
    return { ok: false, code: 'unreachable' };
  }

  const file = parseProofFile(text);
  if (!file) return { ok: false, code: 'malformed' };
  if (file.challenge !== expectedChallenge) return { ok: false, code: 'challenge_mismatch' };

  // Challenge matched → the domain controller published our token. Hand back the
  // addresses it vouches for, as published. The caller (verifyRegistry) normalizes
  // both sides when matching them to the tenant's registered destinations.
  const addresses = Array.from(new Set(file.addresses.map((a) => a.trim()).filter(Boolean)));
  return { ok: true, addresses };
}

// ── DNS TXT proof (the easier path for managed-host merchants) ────────────────
// A merchant who can't drop a /.well-known file (Shopify/Wix/Squarespace) can instead
// add a TXT record carrying the same account-bound challenge. DNS control proves the
// same authority a file does. Unlike the file, a TXT record carries NO address list —
// so DNS proves CONTROL (→ reserve the business name), it does not vouch for addresses.

export type DnsTxtResult = { ok: true } | { ok: false; code: 'invalid_domain' | 'unreachable' | 'challenge_mismatch' };

/** Pure: does any published TXT record carry the challenge token? Exported for tests. */
export function txtRecordsContainChallenge(records: string[], challenge: string): boolean {
  if (!challenge) return false;
  return records.some((r) => r.includes(challenge));
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

/**
 * Verify the challenge is published as a TXT record on the domain (root) or on the
 * dedicated `_almstins-verify.<domain>` host. Read-only DNS lookup — no HTTP, no SSRF
 * surface. Returns ok when any record contains the token.
 */
export async function verifyDnsTxt(rawDomain: string, expectedChallenge: string): Promise<DnsTxtResult> {
  const host = normalizeProofDomain(rawDomain);
  if (!host) return { ok: false, code: 'invalid_domain' };
  const names = [host, `_almstins-verify.${host}`];
  const collected: string[] = [];
  let anyResolved = false;
  for (const name of names) {
    try {
      const recs = await withTimeout(resolveTxt(name), FETCH_TIMEOUT_MS); // string[][]
      anyResolved = true;
      for (const chunks of recs) collected.push(chunks.join(''));
    } catch { /* NXDOMAIN / no TXT / timeout — try the next name */ }
  }
  if (!collected.length) return { ok: false, code: anyResolved ? 'challenge_mismatch' : 'unreachable' };
  return txtRecordsContainChallenge(collected, expectedChallenge) ? { ok: true } : { ok: false, code: 'challenge_mismatch' };
}

// ── Roster document (encrypted, multi-address, self-hosted) ──────────────────
// A merchant with more than a couple of addresses publishes ONE file on their own
// domain, same as the plain proof file, except its contents are encrypted to
// Almstins' public key (see verifyEncryption.ts) — anyone can fetch it, only
// Almstins can read it. The DNS TXT record at the same name used for the control-
// only proof (`_almstins-verify.<domain>`) now carries a URL instead of a bare
// challenge token; we tell the two apart by shape, no new record name needed. The
// decrypted payload carries the SAME account-bound challenge as the plain file —
// without it, copying someone else's already-published (identical) ciphertext onto
// a different domain would decrypt to their real, valid address list and falsely
// inherit their proof. The challenge is what still ties the document to THIS domain.

export interface RosterAddressEntry { address: string; label: string | null }
export type RosterFailCode = ProofFailCode | 'no_pointer' | 'not_configured' | 'decrypt_failed';
export type RosterResult =
  | { ok: true; addresses: RosterAddressEntry[] }
  | { ok: false; code: RosterFailCode };

/** Does this TXT value look like a document pointer rather than a bare challenge? */
export function looksLikePointerUrl(value: string): boolean {
  return /^https:\/\//i.test(value.trim());
}

/**
 * Look up `_almstins-verify.<domain>` (and the bare domain, same fallback order as
 * verifyDnsTxt) for a TXT value shaped like a URL. Returns the first one found, or
 * null if every TXT value there is a plain challenge token or nothing resolves.
 */
export async function resolveRosterDocumentUrl(rawDomain: string): Promise<string | null> {
  const host = normalizeProofDomain(rawDomain);
  if (!host) return null;
  const names = [`_almstins-verify.${host}`, host];
  for (const name of names) {
    try {
      const recs = await withTimeout(resolveTxt(name), FETCH_TIMEOUT_MS);
      for (const chunks of recs) {
        const value = chunks.join('').trim();
        if (looksLikePointerUrl(value)) return value;
      }
    } catch { /* NXDOMAIN / no TXT / timeout — try the next name */ }
  }
  return null;
}

/** Tolerant address-entry parse: accepts a bare string (legacy shape) or {address,label}. */
function parseRosterAddressEntry(item: unknown): RosterAddressEntry | null {
  if (typeof item === 'string') {
    const address = item.trim();
    return address ? { address, label: null } : null;
  }
  if (item && typeof item === 'object' && typeof (item as any).address === 'string') {
    const address = (item as any).address.trim();
    if (!address) return null;
    const label = typeof (item as any).label === 'string' ? (item as any).label.trim() || null : null;
    return { address, label };
  }
  return null;
}

function parseRosterPayload(plaintext: string): { challenge: string; addresses: RosterAddressEntry[] } | null {
  let data: any;
  try { data = JSON.parse(plaintext); } catch { return null; }
  const node = data?.almstins ?? data;
  const challenge = typeof node?.challenge === 'string' ? node.challenge.trim() : '';
  if (!challenge) return null;
  const rawAddresses = Array.isArray(node?.addresses) ? node.addresses : [];
  const addresses = rawAddresses
    .map(parseRosterAddressEntry)
    .filter((e: RosterAddressEntry | null): e is RosterAddressEntry => e !== null);
  return { challenge, addresses };
}

/**
 * Resolve the DNS pointer, fetch the document it names (SSRF-guarded, same as every
 * other user-supplied URL fetch in this module), decrypt it, and verify its embedded
 * challenge matches the one issued for this (tenant, domain). Returns the address
 * list (with optional labels) the domain vouches for.
 */
export async function verifyRosterDocument(rawDomain: string, expectedChallenge: string): Promise<RosterResult> {
  const url = await resolveRosterDocumentUrl(rawDomain);
  if (!url) return { ok: false, code: 'no_pointer' };

  const fetched = await safeFetchPublicUrl(url, { accept: 'application/json', maxBytes: MAX_LIST_BYTES, whole: true });
  if (!fetched.ok) return { ok: false, code: fetched.code === 'invalid_url' ? 'invalid_domain' : 'unreachable' };

  const decrypted = await decryptRosterDocument(fetched.text);
  if (!decrypted.ok) {
    return { ok: false, code: decrypted.code === 'not_configured' ? 'not_configured' : 'decrypt_failed' };
  }

  const payload = parseRosterPayload(decrypted.plaintext);
  if (!payload) return { ok: false, code: 'malformed' };
  if (payload.challenge !== expectedChallenge) return { ok: false, code: 'challenge_mismatch' };

  // de-dup by address, first label wins
  const seen = new Set<string>();
  const addresses = payload.addresses.filter((e) => {
    const key = e.address.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { ok: true, addresses };
}

// ── Hosted-API-endpoint variant (Verified Entity) ────────────────────────────
// An exchange hosts a live address list on its OWN domain and gives us an API key.
// The domain stays the trust anchor: the endpoint must live on the verified domain
// (or a subdomain), so reachability there proves control. The key is access control
// + live updates, not the root of trust.

/** 'too_long': one page is over the size a page may have. The platform has to split it. */
export type EntityPullCode = 'invalid_endpoint' | 'unreachable' | 'unauthorized' | 'malformed' | 'too_long';
export type EntityPullResult =
  | { ok: true; addresses: Array<{ address: string; chain: string }> }
  | { ok: false; code: EntityPullCode };

/**
 * Validate that an endpoint URL is https and lives on the verified domain (or a
 * subdomain of it). Returns the normalized URL string, or null if it's off-domain,
 * not https, or an IP literal. This is the anchor check — without it, anyone could
 * host an endpoint anywhere and claim addresses.
 */
export function validateEntityEndpoint(endpoint: string, verifiedDomain: string): string | null {
  let u: URL;
  try { u = new URL(endpoint); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase();
  const dom = (verifiedDomain ?? '').trim().toLowerCase();
  if (!dom || isIP(host)) return null;
  if (host !== dom && !host.endsWith('.' + dom)) return null; // same domain or subdomain only
  return u.toString();
}

function normalizeEvm(a: string): string {
  const s = a.trim();
  return EVM_ADDRESS.test(s) ? s.toLowerCase() : s;
}

type ListedAddress = { address: string; chain: string };

/** One page: {addresses:[{address,chain}], next?} | {addresses:["0x…"], next?} | ["0x…"]. `next` is the address of the page after it. */
function parseEntityPage(text: string): { addresses: ListedAddress[]; next: string | null } | null {
  let data: any;
  try { data = JSON.parse(text); } catch { return null; }
  const arr = Array.isArray(data) ? data : Array.isArray(data?.addresses) ? data.addresses : null;
  if (!arr) return null;
  const addresses: ListedAddress[] = [];
  for (const item of arr) {
    if (typeof item === 'string') {
      const address = normalizeEvm(item);
      if (address) addresses.push({ address, chain: '' });
    } else if (item && typeof item.address === 'string') {
      const address = normalizeEvm(item.address);
      if (address) addresses.push({ address, chain: typeof item.chain === 'string' ? item.chain.trim() : '' });
    }
  }
  const next = Array.isArray(data) ? null : data.next;
  // A `next` that isn't a web address is a broken page: stopping there would read half a list as the list.
  if (next !== undefined && next !== null && next !== '' && typeof next !== 'string') return null;
  return { addresses, next: next || null };
}

/** The page after this one, on the same verified domain; null when it points anywhere else. */
function nextPageUrl(next: string, from: string, verifiedDomain: string): string | null {
  try { return validateEntityEndpoint(new URL(next, from).toString(), verifiedDomain); } catch { return null; }
}

/**
 * Pull a Verified Entity's live address list from its hosted endpoint using the API key it issued
 * us. Anchored to the verified domain, SSRF-guarded, key sent as a Bearer token.
 *
 * The list may have as many pages as it needs: each one may carry `next`, the address of the page
 * after it, on the same verified domain. All of them are read, or the pull fails: a page that
 * can't be read, is too long, or leads back to one already read never gives a shorter list.
 */
export async function pullEntityList(
  endpoint: string, apiKey: string, verifiedDomain: string, budgetMs: number = LIST_BUDGET_MS,
): Promise<EntityPullResult> {
  let url = validateEntityEndpoint(endpoint, verifiedDomain);
  if (!url) return { ok: false, code: 'invalid_endpoint' };
  const deadline = Date.now() + budgetMs;
  const read = new Set<string>();
  const publicHosts = new Set<string>();
  const found = new Map<string, ListedAddress>();
  while (url) {
    const host = new URL(url).hostname;
    if (!publicHosts.has(host)) {
      if (!(await hostResolvesPublic(host))) return { ok: false, code: read.size ? 'malformed' : 'invalid_endpoint' };
      publicHosts.add(host);
    }
    read.add(url);
    if (Date.now() >= deadline) return { ok: false, code: 'unreachable' };
    let res: Response;
    let text: string;
    try {
      res = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(Math.min(LIST_PAGE_TIMEOUT_MS, Math.max(1, deadline - Date.now()))),
        headers: { Accept: 'application/json', Authorization: `Bearer ${apiKey}` },
      });
      if (res.status === 401 || res.status === 403) return { ok: false, code: 'unauthorized' };
      if (!res.ok) return { ok: false, code: 'unreachable' };
      const body = await readUpTo(res, MAX_LIST_BYTES);
      if (body.truncated) return { ok: false, code: 'too_long' };
      text = body.text;
    } catch {
      return { ok: false, code: 'unreachable' };
    }
    const page = parseEntityPage(text);
    if (!page) return { ok: false, code: 'malformed' };
    for (const a of page.addresses) found.set(`${a.address}|${a.chain}`, found.get(`${a.address}|${a.chain}`) ?? a);
    if (!page.next) break;
    url = nextPageUrl(page.next, url, verifiedDomain);
    if (!url || read.has(url)) return { ok: false, code: 'malformed' };
  }
  return { ok: true, addresses: [...found.values()] };
}
