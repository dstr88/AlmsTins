/**
 * When a website's name was registered, from the public registry for its ending (RDAP, the
 * registries' own lookup service). The registry receives the registered name only: never the full
 * link, never anything about who asked. Read by GET /api/dapp-check.
 *
 * Which registry answers for an ending comes from IANA's public list. A few registries answer but
 * are not on that list; they are named in EXTRA. Some endings (.de, .eu) publish no date.
 *
 * Every failure is "unknown", which changes nothing about a site's answer. Never throws.
 */
import { parse } from 'tldts';
import { onSharedHost } from '@/lib/verifyPublicCard';
import { AGE_UNKNOWN, siteAgeFrom, type SiteAge } from '../rules';

const IANA_LIST = 'https://data.iana.org/rdap/dns.json';
const LIST_TTL_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
/** The whole lookup, the list included, gets this long. */
const BUDGET_MS = 5_000;
const FOUND_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 60 * 60 * 1000;
const MAX_CACHED = 5_000;

/** Registries that answer but are missing from IANA's list (each checked Dec 20, 2026). */
const EXTRA: Record<string, string> = {
  io: 'https://rdap.identitydigital.services/rdap/',
  me: 'https://rdap.identitydigital.services/rdap/',
  co: 'https://rdap.registry.co/co/',
  us: 'https://rdap.nic.us/',
};

let registries: Map<string, string> | null = null;
let registriesAt = 0;
let registriesTriedAt = 0;
const cache = new Map<string, { registered: string | null; until: number }>();

async function registryFor(tld: string, signal: AbortSignal): Promise<string | null> {
  const now = Date.now();
  if (now - registriesAt > LIST_TTL_MS && now - registriesTriedAt > RETRY_MS) {
    registriesTriedAt = now;
    try {
      const res = await fetch(IANA_LIST, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { services } = (await res.json()) as { services: [string[], string[]][] };
      const next = new Map<string, string>();
      for (const [endings, urls] of services) {
        const url = urls.find((u) => u.startsWith('https://'));
        if (url) for (const ending of endings) next.set(ending.toLowerCase(), url.endsWith('/') ? url : `${url}/`);
      }
      if (next.size) { registries = next; registriesAt = now; }
    } catch (e) {
      // The last good list, if any, stays in use.
      console.warn('[site-age] registry list failed:', e instanceof Error ? e.message : 'unknown');
    }
  }
  return registries?.get(tld) ?? EXTRA[tld] ?? null;
}

/**
 * The registered name a date can be read for, or null: an IP address, a name with no real ending,
 * or a site on a shared host (shop.vercel.app), where the date would be the host's and not the site's.
 */
export function datedName(host: string): string | null {
  const own = parse(host);
  if (own.isIp || !own.isIcann || !own.domain) return null;
  const site = parse(host, { allowPrivateDomains: true });
  return site.isPrivate || onSharedHost(host) ? null : own.domain;
}

/** The name to look a site up by on another list: its registered name, or the host as given. */
export function searchName(host: string): string {
  return parse(host, { allowPrivateDomains: true }).domain ?? host;
}

export async function lookupSiteAge(host: string): Promise<SiteAge> {
  try {
    const domain = datedName(host);
    if (!domain) return AGE_UNKNOWN;
    const now = Date.now();
    const hit = cache.get(domain);
    if (hit && hit.until > now) return siteAgeFrom(domain, hit.registered, now);

    const signal = AbortSignal.timeout(BUDGET_MS);
    const registry = await registryFor(domain.slice(domain.lastIndexOf('.') + 1), signal);
    if (!registry) return AGE_UNKNOWN;
    const res = await fetch(`${registry}domain/${encodeURIComponent(domain)}`, {
      headers: { Accept: 'application/rdap+json' }, signal,
    });
    // 404: the registry has no such name. Anything else that fails is asked again next time.
    if (!res.ok && res.status !== 404) return AGE_UNKNOWN;
    const body = res.ok ? ((await res.json()) as { events?: { eventAction?: unknown; eventDate?: unknown }[] }) : {};
    const date = body.events?.find((e) => e?.eventAction === 'registration')?.eventDate;
    const registered = typeof date === 'string' ? date : null;
    if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value as string);
    cache.set(domain, { registered, until: now + (registered ? FOUND_TTL_MS : MISSING_TTL_MS) });
    return siteAgeFrom(domain, registered, now);
  } catch (e) {
    // The kind of failure only: the name being checked stays out of the log.
    console.warn('[site-age] lookup failed:', e instanceof Error ? e.name : 'unknown');
    return AGE_UNKNOWN;
  }
}

/** For tests. */
export function _resetSiteAge(): void {
  registries = null; registriesAt = 0; registriesTriedAt = 0; cache.clear();
}
