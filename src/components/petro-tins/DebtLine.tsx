import { useId, useState } from 'react';
import type { PetroTin } from './types';
import { balanceIn, debtBar, debtKind, hasBalance, interestIn, owed, paysInFull } from '@/lib/petro-tins/debts';
import { barText, longMonth, plainPercent, yearText } from '@/lib/petro-tins/debtText';
import { formatUsd } from '@/lib/format';
import AmountBox from './AmountBox';
import DebtDetails from './DebtDetails';
import { saveMonth, saveSetting } from './saveDebt';

export interface DebtActions {
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onAddEntry: (id: string) => void;
  onRefresh: () => void;
}

type OnError = (message: string | null) => void;

/** One card or loan: what is owed, how far it is to the max, and what it costs. The name opens the rest. */
export default function DebtLine({ tin, month, ...actions }: { tin: PetroTin; month: string } & DebtActions) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const saved = balanceIn(tin, month);
  const year = yearText(tin, month.slice(0, 4));

  return (
    <div className={`pt-line${asking ? ' pt-going pt-going--inside' : ''}`} data-tin-id={tin.id}>
      <button type="button" className="pt-line__name" aria-expanded={open} aria-controls={id} onClick={() => { setOpen(!open); setAsking(false); }}>
        {tin.name}
        {tin.notes === '__sample__' && <small className="pt-line__sample">sample</small>}
      </button>
      <div className="pt-line__balance">
        <span className="pt-line__label">{longMonth(month)} balance</span>
        <AmountBox
          value={saved} placeholder={hasBalance(tin) ? formatUsd(owed(tin)) : 'Enter'} label={`${tin.name}: ${longMonth(month)} balance`}
          save={(balance) => saveMonth(tin.id, { month, balance })} onError={setError}
        />
        {saved === null && <small className="pt-line__todo">Enter balance</small>}
      </div>
      <Max tin={tin} onError={setError} />
      <Interest tin={tin} month={month} onError={setError} onEdit={actions.onEdit} />
      {year && <p className="pt-line__year">{year}</p>}
      {error && <p className="pt-pair__error pt-line__error" role="alert">{error}</p>}
      {open && (
        <div className="pt-line__more" id={id}>
          <DebtDetails tin={tin} month={month} asking={asking} setAsking={setAsking} onError={setError} {...actions} />
        </div>
      )}
    </div>
  );
}

/** The bar. Without a max there is nothing to measure against, so it asks for one. */
function Max({ tin, onError }: { tin: PetroTin; onError: OnError }) {
  const [adding, setAdding] = useState(false);
  const what = debtKind(tin) === 'loan' ? 'original amount' : 'credit limit';
  const bar = debtBar(tin);
  return (
    <div className="pt-line__max">
      <progress className={`pt-line__bar pt-line__bar--${bar?.tone ?? 'fine'}`} value={bar ? Math.min(100, bar.percent) : 0} max={100} aria-hidden="true" />
      {bar ? (
        <p className="pt-line__bar-text">
          <b>{bar.percent}% of {formatUsd(bar.max)}</b>
          <span>{barText(tin, bar)}</span>
        </p>
      ) : adding ? (
        <AmountBox
          value={null} placeholder={what[0].toUpperCase() + what.slice(1)} label={`${tin.name}: ${what}`} autoFocus onError={onError}
          save={async (creditLimit) => (creditLimit ? saveSetting(tin.id, { creditLimit }) : { ok: false, message: `The ${what} should be more than zero.` })}
        />
      ) : (
        <button type="button" className="pt-line__link" onClick={() => setAdding(true)}>Add the {what}</button>
      )}
    </div>
  );
}

/** What the company charged this month. An estimate stands in its place, and says so, until it is typed. */
function Interest({ tin, month, onError, onEdit }: { tin: PetroTin; month: string; onError: OnError; onEdit: (id: string) => void }) {
  const interest = interestIn(tin, month, month);
  if (paysInFull(tin) && interest.kind !== 'charged') {
    return <p className="pt-line__interest pt-line__free">No interest if you pay it all by the due date</p>;
  }
  const guess = interest.kind === 'estimate' ? `about ${formatUsd(interest.amount)}` : interest.kind === 'none' ? formatUsd(0) : 'Enter';
  return (
    <div className="pt-line__interest">
      <span className="pt-line__label">Interest charged</span>
      <AmountBox
        value={interest.kind === 'charged' ? interest.amount : null} placeholder={guess} clears onError={onError}
        label={`${tin.name}: interest charged in ${longMonth(month)}${interest.kind === 'estimate' ? `. Estimate: ${guess}` : ''}`}
        save={(interestCharged) => saveMonth(tin.id, { month, interestCharged })}
      />
      <small className="pt-line__rate">
        {interest.kind === 'estimate' && 'Estimate, '}
        {tin.apr == null
          ? <button type="button" className="pt-line__link" onClick={() => onEdit(tin.id)}>Add the interest rate</button>
          : `${plainPercent(tin.apr)} interest`}
      </small>
    </div>
  );
}
