import type { ReactNode } from 'react';
import type { VerifyDashboardLocale } from '../../i18n/dashboard/verify';
import { fitsLimits } from '@/lib/verifyPlanEndRules';
import { formatDate } from '@/lib/format';
import './PlanNotice.css';

/** The plan-end notice as the destinations API returns it (src/lib/verifyPlanEnd.ts). */
export interface PlanNoticeView {
  startedOn: string;
  pauseOn: string;
  inForce: boolean;
}

type Limits = { address: number | null; qr: number | null; total: number | null };
type Item = { id: string; kind: 'address' | 'qr'; keepAt?: string | null; pausedAt?: string | null };

/** What the plan holds, in words: "10 destinations", or Free's per-kind numbers. */
export function limitWords(t: VerifyDashboardLocale, limits: Limits): string {
  return limits.total !== null
    ? t.planLimitTotal.replace('{n}', String(limits.total))
    : t.planLimitFree.replace('{a}', String(limits.address ?? 0)).replace('{q}', String(limits.qr ?? 0));
}

/** The banner above the lists while a notice runs or a pause is in force. */
export function PlanNotice({ t, notice, planName, limits, held, upgradeHref = null }: {
  t: VerifyDashboardLocale; notice: PlanNoticeView; planName: string; limits: Limits; held: number;
  /** Verify's Billing & Plan page, when a larger plan can be bought. */
  upgradeHref?: string | null;
}) {
  const fill = (s: string) => s
    .replace('{plan}', planName)
    .replace('{limit}', limitWords(t, limits))
    .replace('{held}', String(held))
    .replace('{date}', formatDate(`${notice.pauseOn}T00:00:00Z`, t.lang, { style: 'long', timeZone: 'UTC' }));
  return (
    <div className={`vd-pe ${notice.inForce ? 'vd-pe--paused' : ''}`} role="status">
      <h2 className="vd-pe__title">{notice.inForce ? t.planPausedTitle : t.planNoticeTitle}</h2>
      <p className="vd-pe__body">{fill(notice.inForce ? t.planPausedBody : t.planNoticeBody)}</p>
      <p className="vd-pe__body">{t.planNoticeRestore}{upgradeHref && <> <a className="vd-pe__upgrade" href={upgradeHref}>{t.upgradeLink}</a></>}</p>
    </div>
  );
}

/**
 * One destination's row while a notice runs: the Keep box and, once paused, the paused line, around
 * the row itself. A box that would take the picks past the plan's limits is off, the same rule the
 * server applies (fitsLimits).
 */
export function KeepRow({ t, item, all, limits, busy, onKeep, children }: {
  t: VerifyDashboardLocale; item: Item; all: readonly Item[]; limits: Limits; busy: boolean;
  onKeep: (ids: string[]) => void; children: ReactNode;
}) {
  const picked = all.filter((d) => d.keepAt);
  const checked = !!item.keepAt;
  const canAdd = fitsLimits([...picked, item], limits);
  const toggle = () => {
    const ids = picked.map((d) => d.id).filter((id) => id !== item.id);
    onKeep(checked ? ids : [...ids, item.id]);
  };
  return (
    <div className={`vd-pe-row ${item.pausedAt ? 'vd-pe-row--paused' : ''}`}>
      <div className="vd-pe-row__bar">
        <label className="vd-pe-row__keep" title={!checked && !canAdd ? t.keepFull : undefined}>
          <input type="checkbox" checked={checked} disabled={busy || (!checked && !canAdd)} onChange={toggle} />
          <span>{t.keepLabel}</span>
        </label>
        {item.pausedAt && <span className="vd-pe-row__paused">{t.pausedLabel}</span>}
      </div>
      {children}
    </div>
  );
}
