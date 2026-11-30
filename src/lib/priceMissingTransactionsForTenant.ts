import { db } from '@/lib/db';
import { rebuildAssetLifecycles } from '@/lib/lifecycle';
import {
  coingeckoReaches,
  getCoingeckoIdBySymbol,
  getUsdUnitPriceAtTimestampCoinGecko,
  isCoingeckoRateLimit,
  type ProviderLimit,
} from '@/lib/coingeckoHistorical';
import { getCache, setCache } from '@/lib/tursoCache';
import {
  countProviderCall,
  createPricingRunSummary,
  finalizePricingRunSummary,
  formatPricingRunOneLiner,
  markAttempted,
  markPriced,
  markRejected,
  markSkipped,
  trackUniqueAssetRequest,
} from '@/lib/prices/pricingRunSummary';

const MAX_ROWS_PER_RUN = 1500;
const STABLECOINS = new Set(['USDC', 'USDT', 'DAI', 'TUSD', 'FDUSD', 'USDP', 'GUSD', 'USDE']);

const normalizeConfusables = (s: string) =>
  s.replace(/[ЅТЕОАРНКМВСХІЈ]/g, (ch) => {
    switch (ch) {
      case 'Ѕ':
        return 'S';
      case 'Т':
        return 'T';
      case 'Е':
        return 'E';
      case 'О':
        return 'O';
      case 'А':
        return 'A';
      case 'Р':
        return 'P';
      case 'Н':
        return 'H';
      case 'К':
        return 'K';
      case 'М':
        return 'M';
      case 'В':
        return 'B';
      case 'С':
        return 'C';
      case 'Х':
        return 'X';
      case 'І':
        return 'I';
      case 'Ј':
        return 'J';
      default:
        return ch;
    }
  });

const stripUnicodeSpoof = (s: string) =>
  normalizeConfusables(s.normalize('NFKC')).replace(/[^\x20-\x7E]/g, '');

const normalizeSymbol = (symbolRaw: string, chain?: string | null) => {
  let s = stripUnicodeSpoof(symbolRaw || '').trim().toUpperCase();
  if (!s) return null;

  // Kill obvious garbage early
  if (s.length > 64) return null;
  if (s.includes(' ')) return null;

  // Chain-native mapping
  if (s === 'NATIVE') {
    if (chain === 'ethereum') return 'ETH';
    if (chain === 'polygon') return 'POL';
    if (chain === 'avalanche') return 'AVAX';
    return null;
  }

  // Skip obvious non-priceables
  if (s === 'UNI-V2') return null;
  if (s.startsWith('VARIABLEDEBT') || s.startsWith('STABLEDEBT')) return null;

  // Bridge / suffix normalization
  if (s.endsWith('.E')) s = s.slice(0, -2); // USDC.e -> USDC

  if (s === 'USDT0') s = 'USDT';
  if (s === 'USDC0') s = 'USDC';

  // Polygon wrappers
  if (s === 'WMATIC' || s === 'MATIC') s = 'POL';
  if (s === 'WPOL') s = 'POL';

  // Aave aTokens on Polygon (aPolWETH, aPolWBTC, etc.)
  if (s.startsWith('APOL')) {
    const underlying = s.slice(4);
    if (!underlying) return null;

    if (underlying === 'WMATIC' || underlying === 'MATIC') return 'POL';
    if (underlying === 'WPOL') return 'POL';

    if (underlying === 'WETH') return 'WETH';
    if (underlying === 'WBTC') return 'WBTC';
    if (underlying === 'USDC') return 'USDC';
    if (underlying === 'USDT') return 'USDT';
    if (underlying === 'DAI') return 'DAI';
    if (underlying === 'LINK') return 'LINK';
    if (underlying === 'AAVE') return 'AAVE';

    return underlying;
  }

  // Aave aTokens elsewhere (aETH, aWETH, aWBTC, etc.)
  if (s.startsWith('A') && s.length >= 3) {
    const underlying = s.slice(1);

    const allowed = new Set([
      'ETH',
      'WETH',
      'WBTC',
      'BTC',
      'USDC',
      'USDT',
      'DAI',
      'LINK',
      'AAVE',
      'ARB',
      'POL',
      'AVAX',
    ]);

    if (allowed.has(underlying)) return underlying;
  }

  // Final sanity
  if (s.length > 24) return null;
  if (s.includes(' ')) return null;

  return s;
};

/*
Sanity cases (expected):
"AAVE" -> "AAVE"
"AVAX" -> "AVAX"
"aPolWETH" -> "WETH"
"aETH" -> "ETH"
"variableDebtPolUSDT" -> null
"UNI-V2" -> null
"USDC.e" -> "USDC"
"USDT0" -> "USDT"
(native, chain=polygon) -> "POL"
"WPOL" -> "POL"
*/

const parseOnchainAmount = (value: string | null, decimals: number | null) => {
  if (!value) return null;

  const safeDecimals =
    typeof decimals === 'number' && Number.isFinite(decimals) && decimals >= 0 && decimals <= 36
      ? decimals
      : 18;

  const padded = value.padStart(safeDecimals + 1, '0');
  const whole = padded.slice(0, -safeDecimals) || '0';
  const fraction = padded.slice(-safeDecimals).replace(/0+$/, '');
  const n = Number(fraction ? `${whole}.${fraction}` : whole);
  return Number.isFinite(n) ? n : null;
};

const utcDay = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
};

const isSpamSymbol = (symbol: string) => {
  if (!symbol) return true;
  if (symbol.length > 24) return true;
  if (symbol.includes(' ')) return true;
  return false;
};

// Web domain endings seen on scam airdrop tokens (RARETRON.IO, TRON-USDC.COM, PLEXUS-DROP.TOP). Two
// letters or more, so a bridged token's one-letter suffix (BTC.b, WETH.e, USDC.e) never matches.
const WEB_DOMAIN_ENDINGS = new Set([
  'COM', 'IO', 'XYZ', 'TOP', 'ORG', 'NET', 'APP', 'SITE', 'LIVE', 'VIP', 'CC', 'ME', 'INFO', 'GIFT',
  'CO', 'US', 'AI', 'GG', 'TO', 'TV', 'WS', 'PW', 'BIZ', 'PRO', 'FUN', 'ONLINE', 'CLUB', 'STORE', 'SHOP',
  'LINK', 'CLICK', 'FINANCE', 'NETWORK', 'TECH', 'WORLD', 'SPACE', 'WIN', 'BET', 'CASH', 'MONEY',
  'CLAIM', 'CLAIMS', 'REWARDS', 'EVENTS', 'LOL', 'ICU', 'BOND', 'DEV', 'ZONE', 'GAMES', 'DIGITAL',
  'FOUNDATION', 'TODAY', 'BUZZ', 'WEBSITE', 'GLOBAL', 'EXCHANGE', 'MARKET', 'TOKEN', 'TOKENS',
]);

/** A symbol that is a web address (starts with www. or http, or ends in a web domain) is a scam airdrop. */
export const isWebAddressSymbol = (symbolRaw: string): boolean => {
  const s = String(symbolRaw ?? '').trim().toUpperCase();
  if (!s) return false;
  if (s.startsWith('WWW.') || s.startsWith('HTTP')) return true;
  const dot = s.lastIndexOf('.');
  if (dot <= 0) return false;
  return WEB_DOMAIN_ENDINGS.has(s.slice(dot + 1));
};

// ── Cool-down, remembered failures, and the per-tenant gate ─────────────────
// All live in memory and in the shared `cache` table, so every server instance sees them.

const COOLDOWN_KEY = 'pricing:coingecko:cooldown';
export const COOLDOWN_SEC = 15 * 60; // after a CoinGecko 429, no calls for 15 minutes
export const NO_ID_TTL_SEC = 24 * 60 * 60; // no CoinGecko ID for a symbol: 1 day (the coin list refreshes daily)
export const NO_PRICE_TTL_SEC = 7 * 24 * 60 * 60; // no price for a coin and day: 7 days
export const NO_PRICE_HISTORY_LIMIT_TTL_SEC = 90 * 24 * 60 * 60; // past the plan's history limit: 90 days
export const PASS_MIN_GAP_SEC = 10 * 60; // at most one pass every 10 minutes per tenant
// A day this recent may simply not have its price published yet: a miss is not remembered.
const RECENT_DAY_MS = 2 * 24 * 60 * 60 * 1000;

const noIdKey = (symbol: string) => `pricing:noid:${symbol}`;
const noPriceKey = (coinId: string, day: string) => `pricing:noprice:${coinId}:${day}`;
const passKey = (tenantId: string) => `pricing:pass:${tenantId}`;

let cooldownUntilMs = 0;
const rememberedUntil = new Map<string, number>();

async function readUntil(key: string): Promise<number> {
  try {
    const v = await getCache<{ until?: number }>(key);
    const until = Number(v?.until ?? 0);
    return Number.isFinite(until) ? until : 0;
  } catch (err) {
    console.warn('[pricing] cache read failed', { key, err });
    return 0;
  }
}

async function writeUntil(key: string, ttlSec: number): Promise<number> {
  const until = Date.now() + ttlSec * 1000;
  try {
    await setCache(key, { until }, ttlSec);
  } catch (err) {
    console.warn('[pricing] cache write failed', { key, err });
  }
  return until;
}

async function coingeckoCoolingDown(): Promise<boolean> {
  if (cooldownUntilMs > Date.now()) return true;
  const until = await readUntil(COOLDOWN_KEY);
  if (until > Date.now()) {
    cooldownUntilMs = until;
    return true;
  }
  return false;
}

async function startCoingeckoCooldown() {
  cooldownUntilMs = await writeUntil(COOLDOWN_KEY, COOLDOWN_SEC);
}

async function isRemembered(key: string): Promise<boolean> {
  const mem = rememberedUntil.get(key);
  if (mem && mem > Date.now()) return true;
  const until = await readUntil(key);
  if (until > Date.now()) {
    rememberedUntil.set(key, until);
    return true;
  }
  rememberedUntil.delete(key);
  return false;
}

async function remember(key: string, ttlSec: number) {
  rememberedUntil.set(key, await writeUntil(key, ttlSec));
}

const passRunning = new Set<string>();
const passLastStartedMs = new Map<string, number>();

/** Test hook: forget the in-memory cool-down, remembered failures and gate state. */
export function resetPricingPassMemoryForTests() {
  cooldownUntilMs = 0;
  rememberedUntil.clear();
  passRunning.clear();
  passLastStartedMs.clear();
}

/**
 * The background pricing pass a lifecycle rebuild starts. At most one runs at a time per tenant, and
 * at most one starts every PASS_MIN_GAP_SEC; a rebuild inside that window starts none (the next
 * rebuild after it picks up anything new).
 */
export async function startBackgroundPricingPass(
  tenantId: string,
  opts?: { limit?: number },
): Promise<'started' | 'running' | 'too_soon'> {
  // Checked and claimed synchronously, so two rebuilds in the same tick cannot both start one.
  if (passRunning.has(tenantId)) return 'running';
  const last = passLastStartedMs.get(tenantId) ?? 0;
  if (Date.now() - last < PASS_MIN_GAP_SEC * 1000) return 'too_soon';
  passRunning.add(tenantId);
  passLastStartedMs.set(tenantId, Date.now());

  try {
    // Another server instance may have started one.
    const until = await readUntil(passKey(tenantId));
    if (until > Date.now()) {
      passLastStartedMs.set(tenantId, until - PASS_MIN_GAP_SEC * 1000);
      return 'too_soon';
    }
    await writeUntil(passKey(tenantId), PASS_MIN_GAP_SEC);
    await priceMissingTransactionsForTenant(tenantId, { limit: opts?.limit });
    return 'started';
  } finally {
    passRunning.delete(tenantId);
  }
}

export async function priceMissingTransactionsForTenant(
  tenantId: string,
  opts?: { limit?: number; interval?: '1d' | '1h' },
) {
  const summary = createPricingRunSummary();
  const uniqueAssetSet = new Set<string>();
  const limit = Math.max(1, Math.min(opts?.limit ?? MAX_ROWS_PER_RUN, MAX_ROWS_PER_RUN));
  const interval = opts?.interval ?? '1h';
  const skipped = {
    noSymbol: 0,
    spamSymbol: 0,
    zeroValue: 0,
    badTimestamp: 0,
    noCoinId: 0,
    noPrice: 0,
    badAmount: 0,
    badUsdValue: 0,
    updateNoop: 0,
  };
  let scanned = 0;
  let priced = 0;
  let apiCalls = 0;
  let errors = 0;

  try {
    const res = await db.execute({
      sql: `SELECT id, chain, token_symbol, token_decimals, value, timestamp
            FROM transactions
            WHERE tenant_id = ?
              AND (
                usd_value IS NULL OR usd_value <= 0
                OR usd_unit_price IS NULL OR usd_unit_price <= 0
              )
              -- a row of value zero (the fee-only row of a transaction) has nothing to price
              AND COALESCE(value, '') <> '0'
            ORDER BY timestamp DESC
            LIMIT ?`,
      args: [tenantId, limit],
    });

    const rows = Array.isArray(res.rows) ? (res.rows as any[]) : [];
    scanned = rows.length;
    const groups = new Map<string, any[]>();

    for (const row of rows) {
      const chain = String(row.chain ?? '');
      const rawSymbol = String(row.token_symbol ?? '').trim();
      if (!rawSymbol) {
        skipped.noSymbol++;
        markRejected(summary, 'no_symbol');
        continue;
      }

      const symbol = normalizeSymbol(rawSymbol, chain);
      if (!symbol) {
        skipped.noSymbol++;
        markRejected(summary, 'no_symbol');
        continue;
      }
      if (isSpamSymbol(symbol)) {
        skipped.spamSymbol++;
        markRejected(summary, 'spam_unverified');
        continue;
      }
      if (isWebAddressSymbol(rawSymbol) || isWebAddressSymbol(symbol)) {
        skipped.spamSymbol++;
        markRejected(summary, 'spam_web_address');
        continue;
      }

      const day = utcDay(String(row.timestamp ?? ''));
      if (!day) {
        skipped.badTimestamp++;
        markRejected(summary, 'bad_timestamp');
        continue;
      }

      const rawValue = row.value ? String(row.value) : '';
      if (!rawValue || rawValue === '0') {
        skipped.zeroValue++;
        markRejected(summary, 'zero_value');
        continue;
      }

      const key = `${symbol}|${day}`;
      const bucket = groups.get(key);
      if (bucket) bucket.push(row);
      else groups.set(key, [row]);
    }

    const coinIdBySymbol = new Map<string, string | null>();
    const rememberedNoId = new Set<string>();
    // The first CoinGecko 429 ends the asking: the rest of the pass makes no calls, and neither does
    // any pass started during the cool-down.
    let rateLimited = groups.size > 0 && (await coingeckoCoolingDown());
    const noteRateLimit = async () => {
      if (rateLimited) return;
      rateLimited = true;
      console.warn('[pricing] CoinGecko rate limit: stopping this pass, cool-down', { seconds: COOLDOWN_SEC });
      await startCoingeckoCooldown();
    };

    for (const key of groups.keys()) {
      const symbol = key.split('|')[0]!;
      if (STABLECOINS.has(symbol)) continue;
      if (coinIdBySymbol.has(symbol)) continue;
      if (rateLimited) break;

      if (await isRemembered(noIdKey(symbol))) {
        rememberedNoId.add(symbol);
        coinIdBySymbol.set(symbol, null);
        continue;
      }

      try {
        countProviderCall(summary, 'coingecko', 'metadata');
        const coinId = await getCoingeckoIdBySymbol(symbol);
        coinIdBySymbol.set(symbol, coinId);
        if (!coinId) await remember(noIdKey(symbol), NO_ID_TTL_SEC);
      } catch (err) {
        if (isCoingeckoRateLimit(err)) {
          await noteRateLimit();
          break;
        }
        console.warn('[pricing] coin id lookup failed', { symbol, err });
        coinIdBySymbol.set(symbol, null);
        errors++;
      }
    }

    const markRows = (n: number, reason: Parameters<typeof markSkipped>[1]) => {
      for (let i = 0; i < n; i++) {
        markAttempted(summary);
        markSkipped(summary, reason);
      }
    };

    for (const [key, list] of groups.entries()) {
      const [symbol, day] = key.split('|') as [string, string];

      const eligibleRows: Array<{ row: any; amount: number }> = [];
      for (const row of list) {
        const amount = parseOnchainAmount(
          row.value ? String(row.value) : null,
          row.token_decimals == null ? null : Number(row.token_decimals),
        );
        if (amount == null || !Number.isFinite(amount) || amount <= 0) {
          skipped.badAmount++;
          markRejected(summary, 'bad_amount');
          continue;
        }
        eligibleRows.push({ row, amount });
      }
      if (!eligibleRows.length) continue;

      if (STABLECOINS.has(symbol)) {
        for (const { row, amount } of eligibleRows) {
          const unitPriceUsd = 1;
          const usdValue = amount * unitPriceUsd;

          if (!Number.isFinite(usdValue) || usdValue <= 0) {
            skipped.badUsdValue++;
            markRejected(summary, 'bad_usd_value');
            continue;
          }

          markAttempted(summary);
          try {
            const updateRes = await db.execute({
              sql: `UPDATE transactions
                    SET usd_unit_price = ?,
                        usd_value = ?,
                        usd_priced_at = ?,
                        usd_price_source = 'inferred:stablecoin-peg',
                        usd_price_confidence = 'inferred'
                    WHERE id = ? AND tenant_id = ?
                      AND (
                        usd_value IS NULL OR usd_value <= 0
                        OR usd_unit_price IS NULL OR usd_unit_price <= 0
                      )`,
              args: [
                unitPriceUsd,
                usdValue,
                String(row.timestamp || `${day}T12:00:00Z`),
                String(row.id),
                tenantId,
              ],
            });
            if (typeof (updateRes as any)?.rowsAffected === 'number' && (updateRes as any).rowsAffected === 0) {
              skipped.updateNoop++;
              markSkipped(summary, 'update_noop');
            } else {
              priced++;
              markPriced(summary);
            }
          } catch (err) {
            console.warn('[pricing] stablecoin update failed', { id: String(row.id), err });
            errors++;
            markSkipped(summary, 'db_error');
          }
        }
        continue;
      }

      if (!coinIdBySymbol.has(symbol)) {
        // Never looked up: the pass stopped at a rate limit first.
        markRows(eligibleRows.length, 'rate_limited');
        continue;
      }
      const coinId = coinIdBySymbol.get(symbol);
      if (!coinId) {
        skipped.noCoinId += eligibleRows.length;
        markRows(eligibleRows.length, rememberedNoId.has(symbol) ? 'remembered_no_id' : 'no_coingecko_id');
        continue;
      }
      if (rateLimited) {
        markRows(eligibleRows.length, 'rate_limited');
        continue;
      }
      if (await isRemembered(noPriceKey(coinId, day))) {
        skipped.noPrice += eligibleRows.length;
        markRows(eligibleRows.length, 'remembered_no_price');
        continue;
      }

      trackUniqueAssetRequest(summary, `cg:${coinId}@${day}`, uniqueAssetSet);

      let pricedResult: Awaited<ReturnType<typeof getUsdUnitPriceAtTimestampCoinGecko>> | null = null;
      const priceTimestampIso = (() => {
        const raw = eligibleRows[0]?.row?.timestamp ? String(eligibleRows[0].row.timestamp) : '';
        const d = new Date(raw);
        return Number.isNaN(d.getTime()) ? `${day}T12:00:00Z` : d.toISOString();
      })();

      let providerLimit = null as ProviderLimit | null;
      try {
        countProviderCall(summary, 'coingecko', 'historical');
        pricedResult = await getUsdUnitPriceAtTimestampCoinGecko({
          coinId,
          timestampUtcIso: priceTimestampIso,
          onProviderLimit: (kind) => {
            if (kind === 'rate_limited' || !providerLimit) providerLimit = kind;
          },
        });
        apiCalls++;
      } catch (err) {
        if (isCoingeckoRateLimit(err)) {
          await noteRateLimit();
          markRows(eligibleRows.length, 'rate_limited');
          continue;
        }
        console.warn('[pricing] price lookup failed', { symbol, day, err });
        skipped.noPrice += eligibleRows.length;
        errors++;
        for (const _ of eligibleRows) {
          markAttempted(summary);
          markSkipped(summary, 'provider_error');
        }
        continue;
      }

      if (providerLimit === 'rate_limited') {
        await noteRateLimit();
        markRows(eligibleRows.length, 'rate_limited');
        continue;
      }

      if (!pricedResult || !Number.isFinite(pricedResult.unitPriceUsd) || pricedResult.unitPriceUsd <= 0) {
        // Remembered so the next passes don't ask again, unless no request was made (the plan cannot
        // reach that date) or the day is too recent for its price to be final.
        const tsMs = Date.parse(priceTimestampIso);
        if (coingeckoReaches(priceTimestampIso) && Number.isFinite(tsMs) && Date.now() - tsMs > RECENT_DAY_MS) {
          await remember(
            noPriceKey(coinId, day),
            providerLimit === 'history_limit' ? NO_PRICE_HISTORY_LIMIT_TTL_SEC : NO_PRICE_TTL_SEC,
          );
        }
        skipped.noPrice += eligibleRows.length;
        for (const _ of eligibleRows) {
          markAttempted(summary);
          markSkipped(summary, 'no_price_for_date');
        }
        continue;
      }

      const unitPriceUsd = pricedResult.unitPriceUsd; // number
      const pricedAtIso = pricedResult.pricedAtIso;   // string
      const priceSource = pricedResult.source;

      for (const { row, amount } of eligibleRows) {
        const usdValue = amount * unitPriceUsd;
        if (!Number.isFinite(usdValue) || usdValue <= 0) {
          skipped.badUsdValue++;
          markRejected(summary, 'bad_usd_value');
          continue;
        }

        markAttempted(summary);
        try {
          const updateRes = await db.execute({
            sql: `UPDATE transactions
                  SET usd_unit_price = ?,
                      usd_value = ?,
                      usd_priced_at = ?,
                      usd_price_source = ?,
                      usd_price_confidence = 'historical'
                  WHERE id = ? AND tenant_id = ?
                    AND (
                      usd_value IS NULL OR usd_value <= 0
                      OR usd_unit_price IS NULL OR usd_unit_price <= 0
                    )`,
            args: [unitPriceUsd, usdValue, pricedAtIso, priceSource, String(row.id), tenantId],
          });
          if (typeof (updateRes as any)?.rowsAffected === 'number' && (updateRes as any).rowsAffected === 0) {
            skipped.updateNoop++;
            markSkipped(summary, 'update_noop');
          } else {
            priced++;
            markPriced(summary);
          }
        } catch (err) {
          console.warn('[pricing] update failed', { id: String(row.id), err });
          errors++;
          markSkipped(summary, 'db_error');
        }
      }
    }

    if (priced > 0) {
      try {
        // skipPricing: true breaks the mutual recursion:
        //   lifecycle → priceMissing → rebuild(skipPricing:true)
        await rebuildAssetLifecycles(tenantId, { skipPricing: true });
      } catch (err) {
        console.warn('[pricing] lifecycle rebuild failed', err);
        errors++;
      }
    }

    return { ok: true, scanned, priced, apiCalls, errors, skipped, interval, summary };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message, scanned, priced, apiCalls, errors, skipped, interval, summary };
  } finally {
    finalizePricingRunSummary(summary);
    console.log(formatPricingRunOneLiner(summary));
  }
}
