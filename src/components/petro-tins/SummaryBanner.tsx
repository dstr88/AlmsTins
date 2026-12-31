import { banner, type BannerTile } from '@/lib/petro-tins/banner';
import { addedText, changeText, interestNote, leftText, shortMonth } from '@/lib/petro-tins/debtText';
import { monthOf } from '@/lib/petro-tins/months';
import { formatUsd } from '@/lib/format';
import { useTins } from './tinsStore';
import './SummaryBanner.css';

/** The four totals at the top of the page, each with the last three months under it. */
export default function SummaryBanner() {
  const { status, tins } = useTins();
  const month = monthOf();
  const b = status === 'ready' ? banner(tins, month) : null;
  const interest = b && interestNote(b.interestNow);
  const notes = b ? [...(b.left ? [leftText(b.left, month)] : []), ...addedText(b.added, b.debt.change !== null)] : [];
  return (
    <div className="pt-banner">
      <Total label="Total Debt" tile={b?.debt} month={month} notes={notes} />
      <Total label="Monthly Interest" tile={b?.interest} month={month} notes={interest ? [interest] : []} />
      <Total label="Est. Annual Interest" tile={b?.annual} month={month} notes={[]} />
      <Total label="Net Cash Flow" tile={b?.cash} month={month} notes={[]} cash />
    </div>
  );
}

function Total({ label, tile, month, notes, cash = false }: { label: string; tile?: BannerTile; month: string; notes: string[]; cash?: boolean }) {
  const tone = !cash ? ' loss' : !tile ? '' : tile.value < 0 ? ' loss' : ' gain';
  const change = tile?.change;
  // Owing less is good news; so is having more left over.
  const better = change && change.amount !== 0 ? (change.amount > 0) === cash : null;
  return (
    <div className="pt-banner__item">
      <span className="pt-banner__label">{label}</span>
      <span className={`pt-banner__value${tone}`}>{tile ? formatUsd(tile.value) : '—'}</span>
      {change && <span className={`pt-banner__change${better === null ? '' : better ? ' better' : ' worse'}`}>{changeText(change)}</span>}
      {notes.map((note) => <span key={note} className="pt-banner__note">{note}</span>)}
      {tile && tile.rows.length > 0 && (
        <dl className="pt-banner__months">
          {tile.rows.map((row) => (
            <div key={row.month}>
              <dt>{shortMonth(row.month)}</dt>
              <dd>{row.value === null ? `${row.missing} ${row.month === month ? 'left' : 'missing'}` : `${row.about ? 'about ' : ''}${formatUsd(row.value)}`}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
