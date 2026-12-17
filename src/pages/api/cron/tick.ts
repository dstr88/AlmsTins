/**
 * GET /api/cron/tick: the Render clock.
 *
 * One Render cron service calls this every minute with the cron secret. It starts the jobs in
 * src/lib/cron/clockSchedule.ts whose time has come, each in the background through its own
 * endpoint handler, and answers at once with counts only. The jobs' log lines go to this service's
 * log ("[clock] <job> HTTP <status> {counts}"). Logic: src/lib/cron/server/clock.ts.
 *
 * Protected by CRON_SECRET, compared in constant time and closed when it is not set. Header only:
 * the secret never goes in the address.
 */
import type { APIContext, APIRoute } from 'astro';
import { cronSecretMatches } from '@/lib/agentVault/cronAuth';
import { acquireLock, releaseLock } from '@/lib/cacheLock';
import { getCache, setCache } from '@/lib/tursoCache';
import { runClockTick } from '@/lib/cron/server/clock';
import type { ClockJob } from '@/lib/cron/clockSchedule';
import { json } from '@/lib/http';

export const prerender = false;

type CronModule = { GET: APIRoute };

// Each job's own endpoint, loaded only when it runs. tests/cron/clockSchedule.test.ts checks that
// this list and CLOCK_JOBS name the same jobs.
const HANDLERS: Record<string, () => Promise<CronModule>> = {
  'price-alerts': () => import('./price-alerts'),
  'health-alerts': () => import('./health-alerts'),
  'upgrade-anchors': () => import('./upgrade-anchors'),
  'signature-checkpoint': () => import('./signature-checkpoint'),
  'onboarding-drip': () => import('./onboarding-drip'),
  'purge-documents': () => import('./purge-documents'),
  'sync-due-wallets': () => import('./sync-due-wallets'),
  'check-wallet-risks': () => import('./check-wallet-risks'),
  'refresh-threat-lists': () => import('./refresh-threat-lists'),
  'verify-monitor': () => import('./verify-monitor'),
  'aave-liquidations': () => import('./aave-liquidations'),
  'chase-requests': () => import('./chase-requests'),
  'receivables-notices': () => import('./receivables-notices'),
  'promo-expiry': () => import('./promo-expiry'),
};

const LAST_START_KEY = (id: string) => `cron:clock:last:${id}`;
const RUN_LOCK_KEY = (id: string) => `cron:clock:run:${id}`;
const LAST_START_TTL_SECONDS = 90 * 24 * 60 * 60;

export const GET: APIRoute = async ({ request }) => {
  const secret = process.env.CRON_SECRET;
  if (!cronSecretMatches(secret, request.headers.get('x-cron-secret'))) {
    return json({ ok: false, error: 'unauthorized' }, 401, { noStore: true });
  }

  const call = async (job: ClockJob) => {
    const load = HANDLERS[job.id];
    if (!load) throw new Error(`no handler for ${job.id}`);
    const { GET: handler } = await load();
    const req = new Request(new URL(job.path, request.url), { headers: { 'x-cron-secret': secret as string } });
    const res = await handler({ request: req } as unknown as APIContext);
    let body: unknown = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
  };

  const tick = await runClockTick({
    now: () => Date.now(),
    readLastStart: async (id) => {
      const v = await getCache<{ at?: unknown }>(LAST_START_KEY(id));
      return v && typeof v.at === 'number' ? v.at : null;
    },
    writeLastStart: (id, at) => setCache(LAST_START_KEY(id), { at }, LAST_START_TTL_SECONDS),
    acquire: async (id, ttl) => {
      const handle = await acquireLock(RUN_LOCK_KEY(id), ttl);
      return handle ? () => releaseLock(handle) : null;
    },
    call,
    log: (line) => console.log(line),
  });

  return json(
    { ok: true, started: tick.started.length, noted: tick.noted.length, busy: tick.busy.length },
    200,
    { noStore: true },
  );
};
