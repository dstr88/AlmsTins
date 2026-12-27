import React from 'react';
import { VERIFY_KEY_NOTE_RAILS } from '@/lib/chains';
import type { VerifyDashboardLocale } from '@/i18n/dashboard/verify';

/** Before a Bitcoin or Litecoin satoshi test: the send makes the address's public key visible. */
export function KeyVisibleNote({ rail, t }: { rail: string; t: Pick<VerifyDashboardLocale, 'ssKeyNote'> }) {
  return VERIFY_KEY_NOTE_RAILS.has(rail) ? <p className="vd-prove__hint">{t.ssKeyNote}</p> : null;
}
