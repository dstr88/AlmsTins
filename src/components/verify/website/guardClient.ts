/** The browser's side of /api/verify/website-guard, shared by the components in this folder. */
import { fillCopy, type VerifyWebsiteCopy } from '@/i18n/verifyWebsite';
import type { VerifyDashboardLocale } from '@/i18n/dashboard/verify';
import { CHAINS, type ChainId } from '@/lib/chains';
import { formatDate } from '@/lib/format';
import type { WebsiteGuardView } from '@/lib/websiteGuard/server/views';

export interface GuardReply { ok: boolean; error?: string; view?: WebsiteGuardView; [extra: string]: any }
/** One action; the parent keeps the view that comes back with it. Throws only when offline. */
export type Act = (body: Record<string, unknown>) => Promise<GuardReply>;

/** What every component here gets. */
export interface GuardProps { t: VerifyWebsiteCopy; d: VerifyDashboardLocale; act: Act }

export async function readGuard(): Promise<WebsiteGuardView | null> {
  try {
    const data: GuardReply = await (await fetch('/api/verify/website-guard')).json();
    return data.ok && data.view ? data.view : null;
  } catch { return null; }
}

export async function postGuard(body: Record<string, unknown>): Promise<GuardReply> {
  const res = await fetch('/api/verify/website-guard', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return res.json().catch(() => ({ ok: false, error: 'failed' }));
}

export const errorText = (t: VerifyWebsiteCopy, code: string | undefined, website: string): string =>
  fillCopy(t.errors[code ?? ''] ?? t.errors.failed, { site: website });
export const chainName = (rail: string | null): string => CHAINS[rail as ChainId]?.name ?? rail ?? '';
export const dayOf = (iso: string | null, t: VerifyWebsiteCopy): string => (iso ? formatDate(iso, t.lang, { style: 'long', timeZone: 'UTC' }) : '');
