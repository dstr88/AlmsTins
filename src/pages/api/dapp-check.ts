import type { APIRoute } from 'astro';
import { checkLocalPhishingDb } from '@/lib/phishingDomains';
import { recordCheck } from '@/lib/checkLog';
import { clientIpKey, createFixedWindowLimiter } from '@/lib/rateLimit';
import { siteVerdict, type SourceResult } from '@/lib/siteVerdict';
import { json } from '@/lib/http';
import { sourceDetail } from '@/i18n/components/siteFacts';
import { lookupSiteAge, searchName } from '@/lib/siteAge/server/registration';

/**
 * /api/dapp-check?url={url}
 *
 * Checks a URL/domain against every free scam-detection source available:
 *
 * Keyless (no API key needed):
 *   1. MetaMask eth-phishing-detect  — 198K+ crypto phishing domains (GitHub)
 *   2. ScamSniffer blocklist         — 345K+ crypto phishing domains (GitHub)
 *   3. GoPlus Security               — live web3 phishing API
 *   4. URLScan.io                    — search existing security scans
 *   5. OpenPhish public feed         — ~300 active phishing URLs (GitHub)
 *
 * Optional (activated by env vars):
 *   6. Google Web Risk               — GOOGLE_WEB_RISK_KEY
 *   7. VirusTotal                    — VIRUSTOTAL_API_KEY
 *
 * Almstins' own list:
 *   8. Spam airdrop names            — domains advertised inside unsolicited airdrop
 *      token names (known_phishing_domains). Our own observation, not a third-party
 *      report, so it can only raise a caution: it never makes a site red on its own and
 *      never overrides MetaMask's verified-safe list. A token name is attacker-chosen
 *      text, so anyone could airdrop "Claim at <real site>" to put a real site on it.
 *
 * The overall verdict comes from siteVerdict() (src/lib/siteVerdict.ts): any flag wins, and a
 * source that could not be reached keeps the site from reading green ("limited check").
 *
 * The reply also says how old the site's name is (`age`, src/lib/siteAge/): a site registered less
 * than six months ago is never green. `site` is the name to search the regulators' list for.
 *
 * Public, so it is rate limited per client IP (the same fixed-window pattern as the address
 * checker), and an upstream failure is reported in plain words, never with the raw error text.
 */

const TIMEOUT_MS      = 12_000;  // per-request API calls (GoPlus, URLScan, etc.)
const LIST_TIMEOUT_MS = 45_000;  // one-time list downloads — needs to survive cold start + GitHub fetch
const LIST_TTL_MS     = 4 * 60 * 60 * 1000; // 4 hours
const MAX_URL_LENGTH  = 2048;

// 10 checks a minute per client IP, like /api/wallet-check. Each full check calls several
// outside services, so an unthrottled caller could spend their shared free-tier budgets.
const RATE_LIMIT_PER_MINUTE = 10;
const limiter = createFixedWindowLimiter({ windowMs: 60_000, max: RATE_LIMIT_PER_MINUTE });

// ── Static list cache ─────────────────────────────────────────────────────────
type ListCache = {
  metamask:    { blacklist: Set<string>; whitelist: Set<string> } | null;
  scamsniffer: Set<string> | null;
  openphish:   string[] | null;
  loadedAt:    number;
};

const lists: ListCache = {
  metamask:    null,
  scamsniffer: null,
  openphish:   null,
  loadedAt:    0,
};

// Track whether a background load is already in flight so we don't double-fetch
let listsLoading = false;

async function loadListsInBackground(): Promise<void> {
  if (listsLoading) return;
  if (Date.now() - lists.loadedAt < LIST_TTL_MS) return;
  listsLoading = true;

  try {
    const [mm, ss, op] = await Promise.allSettled([
      fetchWithTimeout(
        'https://raw.githubusercontent.com/MetaMask/eth-phishing-detect/main/src/config.json',
        LIST_TIMEOUT_MS,
      ).then((r) => r.json()),
      fetchWithTimeout(
        'https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json',
        LIST_TIMEOUT_MS,
      ).then((r) => r.json()),
      fetchWithTimeout(
        'https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt',
        LIST_TIMEOUT_MS,
      ).then((r) => r.text()),
    ]);

    if (mm.status === 'fulfilled' && mm.value?.blacklist) {
      lists.metamask = {
        blacklist: new Set((mm.value.blacklist as string[]).map((d) => d.toLowerCase())),
        whitelist: new Set((mm.value.whitelist as string[]).map((d) => d.toLowerCase())),
      };
    }
    if (ss.status === 'fulfilled' && Array.isArray(ss.value)) {
      lists.scamsniffer = new Set((ss.value as string[]).map((d) => d.toLowerCase()));
    }
    if (op.status === 'fulfilled' && typeof op.value === 'string') {
      lists.openphish = op.value.trim().split('\n').filter(Boolean);
    }
    lists.loadedAt = Date.now();
  } finally {
    listsLoading = false;
  }
}

// Kick off list loading immediately at module init so lists are ready
// (or nearly ready) by the time the first user request arrives.
loadListsInBackground();

function refreshLists(): void {
  // Non-blocking — fires and forgets. Checks that use these lists
  // return "warming up" results if lists are not yet loaded.
  if (Date.now() - lists.loadedAt >= LIST_TTL_MS) {
    void loadListsInBackground();
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function extractDomain(raw: string): string {
  try {
    const href = raw.startsWith('http') ? raw : `https://${raw}`;
    return new URL(href).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return raw.toLowerCase().replace(/^www\./, '');
  }
}

async function fetchWithTimeout(url: string, ms: number, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(id);
  }
}

// ── Per-source checks ─────────────────────────────────────────────────────────

function checkMetaMask(domain: string): SourceResult {
  const src = 'MetaMask Blocklist';
  if (!lists.metamask) return { name: src, verdict: 'unscanned', detail: 'List is warming up — try again in a moment', icon: '🦊' };
  // MetaMask's verified-safe list outranks its own blocklist, and nothing else: siteVerdict()
  // reads 'whitelisted' as a clean answer from this one source, never as a pass for the site.
  if (lists.metamask.whitelist.has(domain))
    return { name: src, verdict: 'whitelisted', detail: 'On MetaMask verified-safe list', icon: '🦊' };
  if (lists.metamask.blacklist.has(domain))
    return { name: src, verdict: 'flagged', detail: 'In MetaMask crypto phishing blocklist (198K+ domains)', icon: '🦊' };
  return { name: src, verdict: 'clean', detail: 'Not in MetaMask phishing list', icon: '🦊' };
}

function checkScamSniffer(domain: string): SourceResult {
  const src = 'ScamSniffer';
  if (!lists.scamsniffer) return { name: src, verdict: 'unscanned', detail: 'List is warming up — try again in a moment', icon: '🕵️' };
  if (lists.scamsniffer.has(domain))
    return { name: src, verdict: 'flagged', detail: 'In ScamSniffer crypto phishing blocklist (345K+ domains)', icon: '🕵️' };
  return { name: src, verdict: 'clean', detail: 'Not in ScamSniffer phishing list', icon: '🕵️' };
}

function checkOpenPhish(rawUrl: string): SourceResult {
  const src = 'OpenPhish';
  if (!lists.openphish) return { name: src, verdict: 'unscanned', detail: 'List is warming up — try again in a moment', icon: '🎣' };
  const match = lists.openphish.some((entry) => rawUrl.toLowerCase().includes(entry.toLowerCase().replace(/^https?:\/\//, '')));
  if (match)
    return { name: src, verdict: 'flagged', detail: 'Matches active phishing URL in OpenPhish feed', icon: '🎣' };
  return { name: src, verdict: 'clean', detail: 'Not in OpenPhish active feed', icon: '🎣' };
}

async function checkGoPlus(rawUrl: string): Promise<SourceResult> {
  const src = 'GoPlus Security';
  try {
    const endpoint = `https://api.gopluslabs.io/api/v1/phishing_site?url=${encodeURIComponent(rawUrl)}`;
    const res = await fetchWithTimeout(endpoint, TIMEOUT_MS);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const flagged = json?.result?.phishing_site === 1 || json?.result?.phishing_site === '1';
    const contracts: unknown[] = json?.result?.website_contract_security ?? [];
    const detail = flagged
      ? 'Reported as a phishing site by GoPlus Security'
      : contracts.length
        ? `Clean — ${contracts.length} contract(s) detected on page`
        : 'No phishing signals detected';
    return { name: src, verdict: flagged ? 'flagged' : 'clean', detail, icon: '🛡️' };
  } catch (e) {
    console.warn('[dapp-check] GoPlus failed:', e instanceof Error ? e.message : e);
    return { name: src, verdict: 'error', detail: 'GoPlus Security could not be reached', icon: '🛡️' };
  }
}

async function checkURLScan(domain: string): Promise<SourceResult> {
  const src = 'URLScan.io';
  try {
    const endpoint = `https://urlscan.io/api/v1/search/?q=page.domain:${encodeURIComponent(domain)}&size=5`;
    const res = await fetchWithTimeout(endpoint, TIMEOUT_MS);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const results: any[] = json?.results ?? [];
    if (!results.length)
      return { name: src, verdict: 'unscanned', detail: 'No prior scans found — domain is unverified', icon: '🔬' };

    // Check if any scan verdicts flag it as malicious
    const malicious = results.some(
      (r) => r?.verdicts?.overall?.malicious === true || r?.verdicts?.overall?.score > 50,
    );
    if (malicious)
      return { name: src, verdict: 'flagged', detail: 'Flagged as malicious in URLScan.io security scans', icon: '🔬' };

    const latest = results[0]?.task?.time?.slice(0, 10) ?? 'recently';
    return { name: src, verdict: 'clean', detail: `${results.length} scan(s) found, no malicious verdicts (latest: ${latest})`, icon: '🔬' };
  } catch (e) {
    console.warn('[dapp-check] URLScan failed:', e instanceof Error ? e.message : e);
    return { name: src, verdict: 'error', detail: 'URLScan.io could not be reached', icon: '🔬' };
  }
}

// Google Web Risk is Google's version of Safe Browsing for commercial products (the free Safe
// Browsing API this replaced on Dec 20, 2026 is for non-commercial use only).
const WEB_RISK_THREATS: Record<string, string> = {
  SOCIAL_ENGINEERING: 'phishing or another deceptive page',
  MALWARE:            'malware',
  UNWANTED_SOFTWARE:  'unwanted software',
};

async function checkGoogleWebRisk(rawUrl: string, key: string): Promise<SourceResult> {
  const src = 'Google Web Risk';
  try {
    const params = new URLSearchParams({ uri: rawUrl });
    for (const threat of Object.keys(WEB_RISK_THREATS)) params.append('threatTypes', threat);
    // The key travels in a header, so it is never part of a link that could be logged.
    const res = await fetchWithTimeout(`https://webrisk.googleapis.com/v1/uris:search?${params}`, TIMEOUT_MS, {
      headers: { 'X-Goog-Api-Key': key },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // An empty object means the link is on none of the lists.
    const threats = ((await res.json()) as { threat?: { threatTypes?: string[] } })?.threat?.threatTypes ?? [];
    if (threats.length)
      return { name: src, verdict: 'flagged', detail: `Google lists this link as suspected ${WEB_RISK_THREATS[threats[0]] ?? 'threat'}`, icon: '🔍' };
    return { name: src, verdict: 'clean', detail: 'Not on Google\'s lists of suspected phishing, malware or unwanted software', icon: '🔍' };
  } catch (e) {
    console.warn('[dapp-check] Web Risk failed:', e instanceof Error ? e.message : 'unknown');
    return { name: src, verdict: 'error', detail: 'Google Web Risk could not be reached', icon: '🔍' };
  }
}

// VirusTotal runs ~90 engines, and one or two of them flag some real sites (on
// 2026-10-08 uniswap.org read 1/93 and google.com 2/93). So VirusTotal alone makes a site
// red only when at least this many engines call it malicious. Fewer, or "suspicious"
// ratings alone, are a caution (yellow) with the count shown. The words never call it a false alarm:
// of 15 sites regulators had warned about, four came back with one or two flags (Dec 20, 2026).
const VT_MALICIOUS_FOR_RED = 3;

async function checkVirusTotal(rawUrl: string, key: string): Promise<SourceResult> {
  const src = 'VirusTotal';
  try {
    // Lookup only. A link VirusTotal has never seen is NOT submitted for scanning:
    // VirusTotal keeps submitted links and shares them with its security community, and
    // the link someone checks can carry private codes (privacy policy v1.2, 2026-10-10).
    const urlId = Buffer.from(rawUrl).toString('base64url').replace(/=/g, '');
    const res = await fetch(`https://www.virustotal.com/api/v3/urls/${urlId}`, {
      headers: { 'x-apikey': key },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (res.status === 404) {
      return { name: src, verdict: 'unscanned', detail: 'VirusTotal has no record of this link yet', icon: '🦠' };
    }

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const stats = json?.data?.attributes?.last_analysis_stats ?? {};
    const malicious  = Number(stats.malicious ?? 0);
    const suspicious = Number(stats.suspicious ?? 0);
    const total      = Object.values(stats).reduce((s: number, v) => s + Number(v), 0);
    if (malicious >= VT_MALICIOUS_FOR_RED)
      return { name: src, verdict: 'flagged', detail: `${malicious}/${total} security engines flagged this URL as malicious`, icon: '🦠' };
    if (malicious + suspicious > 0)
      return {
        name: src,
        verdict: 'caution',
        detail: sourceDetail({ engines: { flagged: malicious + suspicious, total } }, 'en'),
        icon: '🦠',
        engines: { flagged: malicious + suspicious, total },
      };
    return { name: src, verdict: 'clean', detail: `${total} engines scanned — no threats found`, icon: '🦠' };
  } catch (e) {
    return { name: src, verdict: 'error', detail: `VirusTotal unavailable`, icon: '🦠' };
  }
}

// ── Route handler ─────────────────────────────────────────────────────────────

export const GET: APIRoute = async ({ url, request }) => {
  const rawInput = url.searchParams.get('url')?.trim() ?? '';
  if (!rawInput) {
    return json({ error: true, message: 'url parameter is required' }, 400);
  }
  if (rawInput.length > MAX_URL_LENGTH) {
    return json({ error: true, message: 'url is too long' }, 400);
  }

  // Keyed on the Cloudflare-set client IP (an IPv6 client by its /64), never a caller header.
  if (limiter.hit(clientIpKey(request))) {
    return json({ error: true, rateLimited: true, message: 'Too many checks. Please wait a minute and try again.' }, 429);
  }

  const phase = url.searchParams.get('phase') ?? 'all';

  // Normalize
  const fullUrl = rawInput.startsWith('http') ? rawInput : `https://${rawInput}`;
  const domain  = extractDomain(fullUrl);

  // Trigger background list refresh (non-blocking — lists may still be loading
  // on first cold-start request; static checkers return "warming up" if so)
  refreshLists();

  // Fast phase: only static in-memory list checks (~instant, no network calls). The live
  // sources have not been asked yet, so a fast result is never green: at best it is limited.
  if (phase === 'fast') {
    const sources: SourceResult[] = [
      checkMetaMask(domain),
      checkScamSniffer(domain),
      checkOpenPhish(fullUrl),
    ];
    const v = siteVerdict(sources);
    const preview = v.verdict === 'green' ? { verdict: 'yellow' as const, limited: true, reason: 'limited' as const } : v;
    return new Response(
      JSON.stringify({ url: fullUrl, domain, verdict: preview.verdict, limited: preview.limited, reason: preview.reason, sources, vtPending: false }),
      { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } },
    );
  }

  // Count this as one site check — the full 'all' pass ('fast' is just an instant
  // preview, so it isn't counted). Fire-and-forget via the shared counter.
  recordCheck({ kind: 'dapp', subject: domain, request });

  // Env-var-gated sources
  const webRisk = process.env.GOOGLE_WEB_RISK_KEY ?? '';
  const vt   = process.env.VIRUSTOTAL_API_KEY ?? '';

  // Local spam-airdrop list — runs in parallel with external APIs; a hit is a caution only
  const localDbPromise = checkLocalPhishingDb(domain);

  // Run all checks in parallel
  const [localDbHit, goplusResult, urlscanResult, webRiskResult, vtResult, age] = await Promise.all([
    localDbPromise,
    checkGoPlus(fullUrl),
    checkURLScan(domain),
    webRisk ? checkGoogleWebRisk(fullUrl, webRisk) : Promise.resolve<SourceResult>({ name: 'Google Web Risk', verdict: 'skipped', detail: 'API key not configured (GOOGLE_WEB_RISK_KEY)', icon: '🔍' }),
    vt   ? checkVirusTotal(fullUrl, vt)           : Promise.resolve<SourceResult>({ name: 'VirusTotal',           verdict: 'skipped', detail: 'API key not configured (VIRUSTOTAL_API_KEY)',       icon: '🦠' }),
    lookupSiteAge(domain),
  ]);

  const metamask = checkMetaMask(domain);
  const isKnownSafe = metamask.verdict === 'whitelisted';

  const sources: SourceResult[] = [
    metamask,
    checkScamSniffer(domain),
    goplusResult,
    urlscanResult,
    checkOpenPhish(fullUrl),
    webRiskResult,
    vtResult,
  ];

  // Our spam-airdrop list: a caution next to the other sources, never a verdict of its
  // own, and dropped for a site MetaMask lists as verified-safe (see the header). This is
  // the one place the allowlist reaches past MetaMask: the list is built from attacker-chosen
  // token names, so a real site named in a scam airdrop would otherwise read as a caution.
  if (localDbHit && !isKnownSafe) {
    sources.push({
      name:    'Spam airdrop names (Almstins)',
      verdict: 'caution',
      detail:  'This site was named inside an unsolicited airdrop token. Scam airdrops use token names to send people to drainer sites. This is not a scam report.',
      icon:    '🪂',
    });
  }

  // Any flag wins; an unreachable source or a new site keeps the answer off green (siteVerdict).
  const { verdict, limited, reason } = siteVerdict(sources, { newSite: age.status === 'known' && age.isNew });

  return new Response(
    // vtPending stays in the response for older clients; nothing is submitted, so nothing is pending.
    JSON.stringify({ url: fullUrl, domain, site: searchName(domain), verdict, limited, reason, age, sources, vtPending: false }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    },
  );
};
