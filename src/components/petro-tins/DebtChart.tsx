import type { PetroTin } from './types';
import { sixMonths, type ChartColumn, type ChartLine } from '@/lib/petro-tins/sixMonths';
import { goingUpText, laterText, lineChangeText, longMonth, plainUsd, shortMonth, sixMonthsText } from '@/lib/petro-tins/debtText';
import { formatUsd } from '@/lib/format';
import './DebtChart.css';

const whole = (n: number) => formatUsd(n, { cents: false });
const upOrDown = (change: number | null) => (!change ? '' : change < 0 ? ' down' : ' up');

/** The last six months of the cards, or of the loans: the total each month, then a line for each. */
export default function DebtChart({ title, debts, month }: { title: string; debts: PetroTin[]; month: string }) {
  const chart = sixMonths(debts, month);
  const top = Math.max(1, ...chart.columns.map((c) => c.total ?? 0));
  const goingUp = goingUpText(chart.goingUp, chart.lines.length);
  return (
    <section className="pt-pair__tile pt-six" aria-label={`${title}, last six months`}>
      <h2 className="pt-pair__title">{title}, last six months</h2>
      <p className="pt-six__sum">
        <strong className={`pt-six__change${upOrDown(chart.change?.amount ?? null)}`}>{sixMonthsText(chart)}</strong>
        {goingUp && ` ${goingUp}`}
      </p>
      <div className="pt-six__columns">
        {chart.columns.map((c) => <Column key={c.month} column={c} top={top} current={c.month === month} />)}
      </div>
      {chart.added.length > 0 && (
        <p className="pt-six__note">{laterText(chart)}</p>
      )}
      {chart.lines.map((line) => <Line key={line.id} line={line} months={chart.months} />)}
    </section>
  );
}

const WIDTH = 56;
const HEIGHT = 130;

/** A column from zero. The part owed on debts that started later stands on top, lighter. */
function Column({ column: { month, total, added, missing }, top, current }: { column: ChartColumn; top: number; current: boolean }) {
  const tall = (n: number) => (n / top) * HEIGHT;
  const all = tall(total ?? 0);
  const later = Math.max(0, tall(added) - (added > 0 && added < (total ?? 0) ? 2 : 0));
  const same = tall((total ?? 0) - added);
  return (
    <div className="pt-six__column">
      {total === null
        ? <span className="pt-six__blank">{missing > 0 && `${missing} ${current ? 'left' : 'missing'}`}</span>
        : <span><span className="pt-six__full">{whole(total)}</span><span className="pt-six__short">{formatUsd(total, { compact: true })}</span></span>}
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        {total !== null && <title>{`${longMonth(month)}: ${formatUsd(total)}`}</title>}
        {same > 0 && <Bar y={HEIGHT - same} height={same} round={added === 0} />}
        {later > 0 && <Bar y={HEIGHT - all} height={later} round later />}
      </svg>
      <small>{shortMonth(month)}</small>
    </div>
  );
}

function Bar({ y, height, round, later = false }: { y: number; height: number; round: boolean; later?: boolean }) {
  const r = round ? Math.min(4, height) : 0;
  return (
    <path className={later ? 'pt-six__bar pt-six__bar--later' : 'pt-six__bar'}
      d={`M0 ${y + height}V${y + r}Q0 ${y} ${r} ${y}H${WIDTH - r}Q${WIDTH} ${y} ${WIDTH} ${y + r}V${y + height}Z`} />
  );
}

function Line({ line: { name, balances, first, last, change }, months }: { line: ChartLine; months: string[] }) {
  return (
    <div className="pt-six__line">
      <b>{name}</b>
      <Trend name={name} balances={balances} months={months} />
      <span className="pt-six__value">{first && first !== last && <><small>{shortMonth(first.month)}</small>{plainUsd(first.balance)}</>}</span>
      <span className="pt-six__value">{last ? <><small>{shortMonth(last.month)}</small>{plainUsd(last.balance)}</> : 'No balance yet'}</span>
      <strong className={`pt-six__change${upOrDown(change)}`}>{lineChangeText(change)}</strong>
    </div>
  );
}

/** One debt's balances on their own scale. The line breaks at a month with no balance. */
function Trend({ name, balances, months }: { name: string; balances: (number | null)[]; months: string[] }) {
  const known = balances.filter((b): b is number => b !== null);
  const [low, high] = [Math.min(...known), Math.max(...known)];
  const at = (balance: number, i: number) =>
    [6 + (i * 148) / (balances.length - 1), high === low ? 19 : 30 - ((balance - low) / (high - low)) * 22] as const;
  const points = balances.flatMap((b, i) => (b === null ? [] : [{ i, b, xy: at(b, i) }]));
  const path = points.map(({ i, xy }) => `${i > 0 && balances[i - 1] !== null ? 'L' : 'M'}${xy[0].toFixed(1)} ${xy[1].toFixed(1)}`).join('');
  return (
    <svg className="pt-six__trend" viewBox="0 0 160 38" role="img" aria-label={`${name}: ${points.map(({ i, b }) => `${longMonth(months[i])} ${formatUsd(b)}`).join(', ') || 'no balances yet'}`}>
      <path d={path} />
      {points.map(({ i, b, xy }, n) => (
        <circle key={months[i]} cx={xy[0]} cy={xy[1]} r={n === points.length - 1 ? 4.5 : 2.5}><title>{`${longMonth(months[i])}: ${formatUsd(b)}`}</title></circle>
      ))}
    </svg>
  );
}
