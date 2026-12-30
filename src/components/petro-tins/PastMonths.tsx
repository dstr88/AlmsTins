import { useState } from 'react';
import type { PetroTin } from './types';
import { balanceIn, pastMonths } from '@/lib/petro-tins/debts';
import { longMonth } from '@/lib/petro-tins/debtText';
import AmountBox from './AmountBox';
import { saveMonth } from './saveDebt';

/** A loan's balances from before this month, for its chart. Open until the first one is in. */
export default function PastMonths({ tin, month, onError }: { tin: PetroTin; month: string; onError: (message: string | null) => void }) {
  const months = pastMonths(month);
  const [none] = useState(() => !months.some((m) => balanceIn(tin, m) !== null)); // so it stays open while they are typed
  return (
    <details className="pt-past" open={none}>
      <summary>Balances from past months</summary>
      <p className="pt-more__hint">Fill in the ones you know. A month left empty stays blank on the chart.</p>
      <div className="pt-past__months">
        {months.map((m) => (
          <label key={m} className="pt-more__field">
            {longMonth(m)} {m.slice(0, 4)}
            <AmountBox value={balanceIn(tin, m)} placeholder="Balance" label={`${tin.name}: ${longMonth(m)} ${m.slice(0, 4)} balance`} clears
              save={(balance) => saveMonth(tin.id, { months: { [m]: balance } })} onError={onError} />
          </label>
        ))}
      </div>
    </details>
  );
}
