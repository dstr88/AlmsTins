import { formatDateTime } from '@/lib/format';
import type { Lang } from '@/lib/i18n/locale';

/** A stored UTC time ("2026-12-18 14:05:00" or ISO) as the reader's language writes it, in UTC. */
export function utcTime(value: string | null, lang: Lang): string {
  if (!value) return '';
  const iso = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  return `${formatDateTime(iso, lang, { timeZone: 'UTC' })} UTC`;
}
