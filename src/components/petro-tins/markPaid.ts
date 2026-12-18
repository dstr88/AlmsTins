import type { PetroTin } from './types';
import { finishesMonth, monthSurplus } from '@/lib/petro-tins/checkin';
import { localDay } from '@/lib/petro-tins/months';
import { writeToApi } from './saveResult';

/** `warning`: the bill is marked, but a step that follows the month's last bill did not finish. */
export type MarkPaidOutcome = { ok: false; message: string } | { ok: true; finished: boolean; warning: string | null };

const send = (url: string, method: string, body: unknown) =>
  writeToApi(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/**
 * Marks one entry paid or not paid, from the check-in or the register. Paying a register's last
 * open bill of the month also sets up next month, and sweeps the surplus to the slush fund when
 * the register is set to.
 */
export async function markPaid(tin: PetroTin, entryId: string, paid: boolean, month: string): Promise<MarkPaidOutcome> {
  const saved = await send('/api/petro-tins/entries', 'PATCH', { entryId, checked: paid, paidOn: paid ? localDay() : null });
  if (!saved.ok) return saved;
  if (!paid || !finishesMonth(tin, entryId, month)) return { ok: true, finished: false, warning: null };

  const next = await send('/api/petro-tins/rollover', 'POST', { tinId: tin.id });
  const swept = tin.surplusMode === 'slush' && monthSurplus(tin, month) > 0
    ? await send('/api/petro-tins/sweep', 'POST', { tinId: tin.id })
    : null;

  const missed = [
    next.ok ? null : "set up next month's bills",
    swept && !swept.ok ? 'move the surplus to your slush fund' : null,
  ].filter(Boolean);
  return {
    ok: true,
    finished: true,
    warning: missed.length
      ? `The bill is marked paid, but PetroTins could not ${missed.join(' or ')}. Uncheck the bill and check it again to retry.`
      : null,
  };
}
