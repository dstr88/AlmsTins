/**
 * GET /api/verify/check?value=<address | payment URL | EMV/UPI payload>&expect=<domain>
 *
 * PUBLIC, login-free — the machine-readable pre-send destination check for payment
 * agents. Same proof registry as /api/verify/lookup, but with an agent-grade contract:
 *
 *   status: 'proven'     — a website lists the address now (level 'verified' or 'listed'), and
 *                          (no `expect` given, or that domain matches it)
 *           'mismatch'   — a website lists it, but the domain is DIFFERENT
 *                          from `expect`. The loudest signal here: the invoice says one
 *                          business, the address belongs to another. Never soft-pedaled.
 *           'unanchored' — the destination HAS a proof on record (a passed satoshi test, or a
 *                          payment link registered to an account), but no
 *                          domain currently vouches for it. Not a fraud signal — treat it
 *                          the way `unknown` is treated: hold and confirm out of band.
 *           'unknown'    — no proof on record at all (registered-but-unproven is never
 *                          surfaced as positive, same rule as /lookup)
 *
 * `level` says which facts stand behind the status: 'verified' (a website lists the address AND
 * its owner passed the satoshi test), 'listed' (the website only: nobody tested the wallet) or
 * 'claimed' (the test only). `claimedSince` and `lastTestedAt` are the oldest and newest test
 * passed on the wallet, null when nobody tested it and for a payment link. `since` is the date
 * behind the level, as before.
 *
 * C5/S7b (this contract, replacing the earlier domain-match-only one): `status` used to
 * come from the domain match alone, so a stale anchor, or a self-send wallet whose
 * account merely HELD a business name, both answered `proven`; a self-send wallet with no
 * name answered `mismatch` whenever `expect` was passed. Gating on `level` first closes
 * both: only a domain that vouches now can make an answer `proven` or `mismatch`, and `domain`
 * below is now always the domain that actually anchors THIS destination (provingDomain),
 * never the account's business name — see VerifiedAddressHit in verifyEntities.ts.
 *
 * Error semantics differ from /lookup ON PURPOSE. /lookup fails soft (a badge just
 * doesn't render). An agent must be able to tell "verify says no proof" (200 unknown,
 * act on fail-closed policy) from "verify is unavailable" (503, retry) — collapsing an
 * outage into `unknown` would make downtime look like fraud signals.
 *
 * Returns proof status ONLY — never reputation, risk scores, or safe/unsafe judgments;
 * never tenant ids or legal identity. `label` is returned only alongside a `proven` or
 * `mismatch` answer, and only when it derives from `domain` under the same rule public
 * cards use (displayableName) — never the account's raw freeform text, which is never an
 * identity we can vouch for (S7b: the same "no freeform label, ever, in public" rule
 * verifyPublicCard.ts already enforces for wallet-checker and /verify/scan). Read-only. The public
 * answer makes no upstream fetch at check time (no SSRF surface); only the vault path below screens,
 * through the public wallet checker's own validated, timed-out calls. Additive-only response contract; `v`
 * bumps only on a breaking change — a new `status` value is additive (an agent that reads
 * status verbatim without an exhaustive switch already treats anything but `proven` as a
 * hold, per /agentics/docs).
 *
 * A KEYED call whose key is linked to one of the owner's Agent Vault tins is also written to that
 * tin's ledger, and its answer gains one more field, `vault` (cleared, answer, registry, history,
 * eventId, logged, screening): see src/lib/agentVault/checkLog.ts. On that path the address is also
 * screened (sanctions and security, src/lib/agentVault/checkScreening.ts; on Tron, sanctions and
 * Tether's freeze list, with `screening.notRun` saying what no source screens there), or the screening is reused
 * from the account's warm-address cache when it passed within the last ten minutes of use
 * (src/lib/agentVault/warmCache.ts); a screening hit flags the vault answer. Nothing above changes,
 * anonymous calls never get the field and are never screened or recorded, and a failure there never
 * changes the public answer.
 *
 * Every 200 answer also carries `addressFormat`: for a bc1…/ltc1… address, what its own format says
 * (ok, typo, broken, open, unused-version; src/lib/segwitAddress.ts); for a Tron address, `typo` when
 * its checksum is wrong (a mistyped character, or capital letters lost); else null. It is read from the
 * address alone and never changes `status`.
 *
 * Every 200 answer also carries `warning`: one sentence naming the hazard, what it costs and what
 * to do, built from the fields above by src/lib/verifyCheckWarning.ts. It never calls anything safe.
 * A typo, broken, open or unused-version address leads with its own sentence.
 *
 * Every answer, anonymous or keyed, also adds one to a per-day total (src/lib/checkCounts.ts): the
 * UTC day, anonymous or keyed, and the status. Nothing about the call is kept, no address, no
 * payment link, no IP, no key. The answer never waits for the count, and a failed count changes
 * nothing.
 */
import type { APIRoute } from 'astro';
import { clientIpKey, createFixedWindowLimiter } from '@/lib/rateLimit';
import { isValidAddress } from '@/lib/walletChecker';
import { lookupVerifiedAddress, lookupVerifiedUrl } from '@/lib/verifyEntities';
import { displayableName } from '@/lib/verifyPublicCard';
import { isEmvPayload } from '@/lib/paymentQr';
import { authenticateAgentKey } from '@/lib/agentKeys';
import type { VaultBlock } from '@/lib/agentVault/checkLog';
import { json } from '@/lib/http';
import { countCheck } from '@/lib/checkCounts';
import { addressFormatOf, checkWarning } from '@/lib/verifyCheckWarning';

const HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  // Public read-only API: browser-based agents and demos may call cross-origin.
  'Access-Control-Allow-Origin': '*',
};

// Own budget, separate from /lookup's — an agent hammering the check must not starve
// the badge lookups (or vice versa). Anonymous callers get a per-IP budget; a
// domain-proven key (see /api/verify/agent-keys) gets a fleet-scale per-key budget.
// Anonymous budgets are keyed on the Cloudflare-set client IP (an IPv6 client by its /64);
// both limiters are bounded so unique keys can't grow memory without limit.
const ANON_PER_WINDOW = 30;
const KEYED_PER_WINDOW = 300;
const anonLimiter = createFixedWindowLimiter({ windowMs: 60_000, max: ANON_PER_WINDOW });
const keyedLimiter = createFixedWindowLimiter({ windowMs: 60_000, max: KEYED_PER_WINDOW });

/**
 * Normalize a caller's `expect` (or a hit's publishing domain) to a bare lowercase
 * hostname: accepts "x-capital.com", "https://x-capital.com/pay", "WWW.X-Capital.com.".
 * Returns null when nothing hostname-shaped survives.
 */
function normDomain(raw: string | null | undefined): string | null {
  let s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/^https?:\/\//.test(s)) {
    try { s = new URL(s).hostname; } catch { return null; }
  }
  s = s.replace(/^www\./, '').replace(/\.+$/, '').split('/')[0].split(':')[0];
  if (!s || !s.includes('.') || s.length > 253) return null;
  return s;
}

/** True when the proving domain is `expect` itself or any subdomain of it. */
function domainMatches(proving: string, expect: string): boolean {
  return proving === expect || proving.endsWith('.' + expect);
}

export const GET: APIRoute = async ({ request, url }) => {
  const raw = (url.searchParams.get('value') ?? url.searchParams.get('address') ?? '').trim();
  if (!raw) return json({ ok: false, error: 'value is required' }, 400, { headers: HEADERS });

  // Same input discrimination as /lookup: a payment link / EMV / UPI payload vs a
  // crypto address, with the same bounds.
  const isQrValue = /^https?:\/\//i.test(raw) || /^upi:\/\//i.test(raw) || isEmvPayload(raw);
  if (isQrValue) {
    if (raw.length > 1024) return json({ ok: false, error: 'value too long' }, 400, { headers: HEADERS });
  } else {
    if (raw.length > 128) return json({ ok: false, error: 'value too long' }, 400, { headers: HEADERS });
    if (!isValidAddress(raw)) return json({ ok: false, error: 'invalid address format' }, 400, { headers: HEADERS });
  }

  const expectRaw = url.searchParams.get('expect');
  const expect = expectRaw != null && expectRaw.trim() !== '' ? normDomain(expectRaw) : null;
  if (expectRaw != null && expectRaw.trim() !== '' && !expect) {
    return json({ ok: false, error: 'expect must be a domain' }, 400, { headers: HEADERS });
  }

  // A presented key must be valid — a dead or malformed key gets 401, never a silent
  // downgrade to anonymous, because an agent fleet needs to KNOW its key stopped working.
  const authz = request.headers.get('authorization') ?? '';
  const bearer = authz.replace(/^Bearer\s+/i, '').trim();
  let keyId: string | null = null;
  if (bearer) {
    const key = await authenticateAgentKey(bearer);
    if (!key) return json({ ok: false, error: 'invalid key' }, 401, { headers: HEADERS });
    keyId = key.id;
  }

  const limited = keyId ? keyedLimiter.hit(`k:${keyId}`) : anonLimiter.hit(clientIpKey(request));
  if (limited) {
    return json({ ok: false, error: 'rate limited' }, 429, { headers: { ...HEADERS, 'Retry-After': '60' } });
  }

  let hit;
  try {
    hit = isQrValue ? await lookupVerifiedUrl(raw) : await lookupVerifiedAddress(raw);
  } catch (err) {
    console.error('[verify-check] error:', err instanceof Error ? err.message : err);
    return json({ ok: false, error: 'check unavailable' }, 503, { headers: { ...HEADERS, 'Retry-After': '30' } });
  }

  // The domain that actually vouches for this destination right now, never the account's
  // business-name domain (VerifiedAddressHit.provingDomain — null unless the level is 'verified'
  // or 'listed', so this branch never runs on a stale or control-only hit).
  const provingDomain = normDomain(hit?.provingDomain);
  // Two accounts stand behind the destination (a platform list and a merchant's proof, or two
  // lists): nothing vouches for it until one withdraws, so it reads unknown, with reason
  // disputed, never unanchored (that would say a proof is on record for the caller).
  const disputed = hit?.level === 'disputed';
  const status =
    !hit || disputed ? 'unknown'
    : hit.level !== 'verified' && hit.level !== 'listed' ? 'unanchored'
    : expect ? (provingDomain && domainMatches(provingDomain, expect) ? 'proven' : 'mismatch')
    : 'proven';
  const anchored = status === 'proven' || status === 'mismatch';

  const day = (v: string | null | undefined): string | null => (v ? String(v).slice(0, 10) : null);
  const since = day(hit?.since);
  const proofAgeDays = since
    ? Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 86_400_000))
    : null;
  // A shown label always derives from `domain` (never the account's raw text) — the same
  // rule verifyPublicCard.ts uses for the wallet-checker and /verify/scan cards.
  const label = anchored && provingDomain ? displayableName(hit?.label ?? null, provingDomain) : null;

  const checkedAt = new Date();

  // What a bc1…/ltc1… address's own format says (src/lib/segwitAddress.ts): typo, broken, open
  // (anyone can take coins sent there), unused-version, or ok. A mistyped Tron address: typo. Null for
  // anything else.
  const addressFormat = isQrValue ? null : addressFormatOf(raw);

  // The sentence naming the hazard, its cost and the action, from the fields above only.
  const warning = checkWarning({
    status,
    reason: disputed ? 'disputed' : null,
    domain: anchored ? provingDomain : null,
    expect,
    since,
    listedOnly: hit?.level === 'listed',
    isQrValue,
    addressFormat,
  });

  // One more on the day's total; nothing about this call is kept (src/lib/checkCounts.ts).
  void countCheck({ caller: keyId ? 'keyed' : 'anonymous', status, now: checkedAt });

  // A keyed call whose key is linked to one of the owner's Agent Vault tins is also written to that
  // tin's ledger, and the answer gains one `vault` field. Everything else is unchanged, and a
  // failure here never changes the answer (src/lib/agentVault/checkLog.ts). Anonymous calls and
  // payment links or QR payloads never get one. The module loads only on this path. The field is
  // documented on /agentics/docs (Your vault), and tests/verify/agentDocs.test.ts holds that page to the
  // VaultBlock type the module builds, so a key added there must be explained there.
  let vault: VaultBlock | null = null;
  if (keyId && !isQrValue) {
    try {
      const { recordKeyedCheck } = await import('@/lib/agentVault/checkLog');
      vault = await recordKeyedCheck({
        keyId,
        value: raw,
        status,
        level: hit?.level ?? null,
        domain: anchored ? provingDomain : null,
        proofAgeDays,
        sourceIp: clientIpKey(request).replace(/^ip:/, ''),
        now: checkedAt,
        disputed,
      });
    } catch {
      // The Vault is optional: the check's own answer stands.
    }
  }

  return json({
    v: 1,
    status,
    level: disputed ? null : (hit?.level ?? null),
    domain: anchored ? provingDomain : null,
    label,
    chain: hit?.chain ?? null,
    since,
    proofAgeDays,
    claimedSince: day(hit?.claimedSince),
    lastTestedAt: day(hit?.lastTestedAt),
    checkedAt: checkedAt.toISOString(),
    reason: disputed ? 'disputed' : null,
    addressFormat,
    warning,
    ...(vault ? { vault } : {}),
  }, 200, { headers: HEADERS });
};

// CORS preflight (Authorization header in slice 2 will trigger these).
export const OPTIONS: APIRoute = () =>
  new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization',
      'Access-Control-Max-Age': '86400',
    },
  });

export const POST: APIRoute = () => json({ ok: false, error: 'method not allowed' }, 405, { headers: HEADERS });
export const PUT: APIRoute = () => json({ ok: false, error: 'method not allowed' }, 405, { headers: HEADERS });
