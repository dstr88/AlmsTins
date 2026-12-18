/**
 * The Verify dashboard's page-watching state: one view from the server, and every change answered
 * with the new one. `view` is null until it has loaded and stays `open: false` for an account page
 * watching isn't open to, which is what the dashboard shows as "coming soon".
 */
import { useEffect, useState } from 'react';
import type { WatchView } from '@/lib/pageWatching/server/view';
import type { WatchSwitches } from '@/lib/pageWatching/rules';
import type { WatchError } from '@/i18n/dashboard/verifyPageWatch';

export type OpenWatchView = Extract<WatchView, { open: true }>;
export type WatchAnswer = { ok: true } | { ok: false; error: WatchError; found: string[] };

export interface PageWatch {
  view: OpenWatchView | null;
  save: (id: string, url: string, every: number) => Promise<WatchAnswer>;
  checkNow: (id: string) => Promise<WatchAnswer>;
  stop: (id: string) => Promise<WatchAnswer>;
  setSwitches: (next: Partial<WatchSwitches>) => Promise<WatchAnswer>;
}

const KNOWN: ReadonlySet<string> = new Set<WatchError>([
  'invalid_url', 'unreachable', 'redirects', 'too_large', 'no_mark', 'not_this_one', 'foreign', 'too_many', 'paid_plan', 'not_proven', 'not_open',
]);

export function usePageWatch(enabled: boolean, reloadKey: unknown): PageWatch {
  const [view, setView] = useState<OpenWatchView | null>(null);

  async function ask(path: string, method: string, body?: unknown): Promise<WatchAnswer> {
    try {
      const res = await fetch(path, body === undefined ? { method } : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data?.ok) {
        setView(data.open ? (data as OpenWatchView) : null);
        return { ok: true };
      }
      const found = Array.isArray(data?.found) ? data.found.filter((v: unknown): v is string => typeof v === 'string') : [];
      return { ok: false, error: KNOWN.has(data?.error) ? (data.error as WatchError) : 'failed', found };
    } catch {
      return { ok: false, error: 'failed', found: [] };
    }
  }

  // Again whenever the list changes: a destination added or removed changes what can be watched.
  useEffect(() => { if (enabled) void ask('/api/verify/watch', 'GET'); }, [enabled, reloadKey]);

  const of = (id: string) => `/api/verify/destinations/${encodeURIComponent(id)}/watch`;
  return {
    view,
    save: (id, url, every) => ask(of(id), 'PUT', { url, every }),
    checkNow: (id) => ask(of(id), 'POST'),
    stop: (id) => ask(of(id), 'DELETE'),
    setSwitches: (next) => ask('/api/verify/watch', 'PUT', next),
  };
}
