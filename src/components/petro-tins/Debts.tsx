import type { PetroTin } from './types';
import { debtKind, dollars, interestTotal, owed } from '@/lib/petro-tins/debts';
import { allYearsText, longMonth } from '@/lib/petro-tins/debtText';
import { monthOf } from '@/lib/petro-tins/months';
import { formatUsd } from '@/lib/format';
import DebtChart from './DebtChart';
import DebtLine, { type DebtActions } from './DebtLine';
import './BillsAndRegister.css';
import './Debts.css';

const GROUPS = [['card', 'Cards'], ['loan', 'Loans']] as const;

/** Every card and loan on one line each, and under them the last six months of each group. */
export default function Debts({ tins, ...actions }: { tins: PetroTin[] } & DebtActions) {
  const month = monthOf();
  const groups = GROUPS.map(([kind, title]) => ({ title, debts: tins.filter((t) => debtKind(t) === kind) })).filter((g) => g.debts.length > 0);
  return (
    <>
      <section className="pt-pair__tile pt-lines" aria-label="Cards and loans">
        {groups.map(({ title, debts }) => <Group key={title} title={title} debts={debts} month={month} actions={actions} />)}
        <p className="pt-lines__all">{allYearsText(tins, month.slice(0, 4))}</p>
      </section>
      <div className="pt-sixes">
        {groups.map(({ title, debts }) => <DebtChart key={title} title={title} debts={debts} month={month} />)}
      </div>
    </>
  );
}

function Group({ title, debts, month, actions }: { title: string; debts: PetroTin[]; month: string; actions: DebtActions }) {
  const interest = interestTotal(debts, month, month);
  return (
    <div className="pt-lines__group">
      <div className="pt-pair__head">
        <h2 className="pt-pair__title">{title}</h2>
        <span className="pt-lines__sum">
          {formatUsd(dollars(debts.map(owed)))} owed, {interest.estimated > 0 && 'about '}{formatUsd(interest.amount)} a month in interest
        </span>
      </div>
      <div className="pt-lines__columns" aria-hidden="true">
        <span>Name</span><span>{longMonth(month)} balance</span><span /><span>Interest charged</span>
      </div>
      {debts.map((tin) => <DebtLine key={tin.id} tin={tin} month={month} {...actions} />)}
    </div>
  );
}
