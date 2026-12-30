import { useRef, useState } from 'react';
import type { PetroTin } from './types';
import { billRows, cardPaymentRows, earlierBillRows, openTotal, type BillRow, type CardPaymentRow } from '@/lib/petro-tins/checkin';
import { localDay, momentOf, monthOf, nextMonth } from '@/lib/petro-tins/months';
import { readAmount, registerTins } from '@/lib/petro-tins/register';
import { formatDate, formatUsd } from '@/lib/format';
import { AddBill, BillEditor } from './BillEditor';
import { markPaid } from './markPaid';
import { writeToApi } from './saveResult';
import { changeEntry, reloadTins } from './tinsStore';
import './MonthlyCheckin.css';

const NO_NAME = '(no description)';
const BAD_AMOUNT = 'Enter the amount as a number, for example 84.50.';

const monthName = (day: string, style: 'monthLong' | 'monthYearLong') =>
  formatDate(`${day.slice(0, 7)}-01`, 'en', { style, timeZone: 'UTC' });

const send = (method: string, body: unknown) =>
  writeToApi('/api/petro-tins/entries', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** This month's bills with a box to mark each one paid, and the card payments made last month. */
export default function MonthlyCheckin({ tins }: { tins: PetroTin[] }) {
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);

  const month = monthOf();
  const name = monthName(month, 'monthLong');
  const bills = billRows(tins, month);
  const payments = cardPaymentRows(tins, month);
  const earlier = earlierBillRows(tins, month);
  const earlierOpen = earlier.filter((r) => !r.entry.checked).length;
  const registers = registerTins(tins);
  // Next month's bills are set up when this month's last one is paid, so they can be paid early.
  const next = nextMonth(month);
  const ahead = billRows(tins, next);

  const paid = bills.filter((b) => b.entry.checked).length;
  const allPaid = bills.length > 0 && paid === bills.length;
  const done = allPaid && payments.every((p) => p.logged);

  return (
    <section className="pt-pair__tile" aria-label={`${name} bills`}>
      <div className="pt-pair__head">
        <h2 className="pt-pair__title">{name} bills</h2>
        {bills.length > 0 && <span className="pt-bills__count">{allPaid ? `All ${bills.length} paid` : `${paid} of ${bills.length} paid`}</span>}
        {bills.length > 0 && !allPaid && <span className="pt-pair__figure">{formatUsd(openTotal(bills))} left</span>}
        {done && (
          <button type="button" className="pt-pair__btn pt-bills__fold" aria-expanded={shown} onClick={() => setShown((s) => !s)}>
            {shown ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {bills.length > 0 && <progress className="pt-bills__progress" value={paid} max={bills.length} aria-hidden="true" />}
      {error && <p className="pt-pair__error" role="alert">{error}</p>}

      <div className={`pt-bills__list${done && !shown ? ' done' : ''}`}>
        {bills.map((row) => <Bill key={row.entry.id} row={row} month={month} showRegister={registers.length > 1} onError={setError} />)}
        {!bills.length && <p className="pt-pair__empty">No bills this month yet. Add the first one below.</p>}
        {payments.length > 0 && <h3 className="pt-bills__group">Card payments</h3>}
        {payments.map((row) => <CardPayment key={row.key} row={row} onError={setError} />)}
      </div>

      {registers.length > 0 && <AddBill registers={registers} month={month} onError={setError} />}

      {ahead.length > 0 && (
        <details className="pt-bills__earlier">
          <summary>{`${monthName(`${next}-01`, 'monthLong')} bills are ready, if you want to pay ahead`}</summary>
          {ahead.map((row) => <Bill key={row.entry.id} row={row} month={month} showRegister={registers.length > 1} onError={setError} showMonth />)}
        </details>
      )}
      {earlier.length > 0 && (
        <details className="pt-bills__earlier">
          <summary>{earlierOpen ? `${earlierOpen} still open from earlier months` : 'Paid this month, from earlier months'}</summary>
          {earlier.map((row) => <Bill key={row.entry.id} row={row} month={month} showRegister={registers.length > 1} onError={setError} showMonth />)}
        </details>
      )}
    </section>
  );
}

interface BillProps {
  row: BillRow;
  month: string;
  showMonth?: boolean;
  /** Only worth saying when there is more than one. */
  showRegister: boolean;
  onError: (message: string | null) => void;
}

function Bill({ row: { tin, entry }, month, showMonth, showRegister, onError }: BillProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  // A save on its way: a second click on the same bill waits for the first.
  const saving = useRef(false);
  const name = entry.description || NO_NAME;
  const note = [showMonth && monthName(entry.entryDate, 'monthYearLong'), showRegister && tin.name].filter(Boolean).join(', ');

  async function setPaid(paid: boolean) {
    if (saving.current) return;
    saving.current = true;
    onError(null);
    const change = { checked: paid, paidOn: paid ? localDay() : null, paidAt: paid ? momentOf() : null };
    const result = await changeEntry(entry.id, change, () => markPaid(tin, entry.id, paid, month));
    saving.current = false;
    const message = result.ok ? result.warning : result.message;
    if (message) onError(message);
  }

  async function saveAmount() {
    if (typed === null || saving.current) return;
    const amount = readAmount(typed);
    if (amount === null) return onError(BAD_AMOUNT);
    setTyped(null);
    onError(null);
    if (amount === entry.amount) return;
    saving.current = true;
    const result = await changeEntry(entry.id, { amount }, () => send('PATCH', { entryId: entry.id, amount }));
    saving.current = false;
    if (!result.ok) {
      onError(result.message);
      setTyped(typed); // keep what was typed
    }
  }

  if (editing) return <BillEditor entry={entry} onClose={() => setEditing(false)} onError={onError} />;

  return (
    <div className={`pt-bills__row${entry.checked ? ' paid' : ''}`}>
      <label className="pt-bills__check">
        <input type="checkbox" checked={entry.checked} onChange={(e) => setPaid(e.target.checked)} />
        <span className="pt-bills__name">
          {name}
          {note && <small>{note}</small>}
        </span>
      </label>
      {entry.url && <a className="pt-bills__pay" href={entry.url} target="_blank" rel="noopener noreferrer" aria-label={`Pay ${name} online`}>Pay</a>}
      {typed === null ? (
        <button type="button" className="pt-bills__amount" title="Change the amount" aria-label={`${formatUsd(entry.amount)}, change the amount of ${name}`} onClick={() => setTyped(entry.amount.toFixed(2))}>
          {formatUsd(entry.amount)}
        </button>
      ) : (
        <input
          className="pt-pair__input pt-pair__input--amount pt-bills__input" inputMode="decimal" autoFocus aria-label={`Amount of ${name}`}
          value={typed} onChange={(e) => setTyped(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => void saveAmount()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void saveAmount();
            if (e.key === 'Escape') { setTyped(null); onError(null); }
          }}
        />
      )}
      <button type="button" className="pt-bills__plain" aria-label={`Edit or delete ${name}`} onClick={() => setEditing(true)}>Edit</button>
    </div>
  );
}

/** A payment made on a card, kept as a record. It does not change the card's balance, which is typed on its line. */
function CardPayment({ row, onError }: { row: CardPaymentRow; onError: (message: string | null) => void }) {
  const [typed, setTyped] = useState(row.amount.toFixed(2));
  const [saving, setSaving] = useState(false);
  const name = row.description || NO_NAME;

  async function log() {
    if (saving || row.logged) return;
    const amount = readAmount(typed);
    if (!amount) return onError('Enter the payment as a number above zero.');
    setSaving(true);
    const saved = await send('POST', {
      tinId: row.tin.id, kind: 'payment', amount, entryDate: new Date().toISOString().slice(0, 10), description: row.description || null,
    });
    onError(saved.ok ? null : saved.message);
    if (saved.ok) await reloadTins();
    setSaving(false);
  }

  return (
    <div className={`pt-bills__row${row.logged ? ' paid' : ''}`}>
      <div className="pt-bills__check pt-bills__check--card">
        <span className="pt-bills__name">{name}<small>{row.tin.name}</small></span>
      </div>
      {row.logged ? (
        <span className="pt-bills__logged">✓ Logged</span>
      ) : (
        <>
          <input
            className="pt-pair__input pt-pair__input--amount pt-bills__input" inputMode="decimal" aria-label={`Amount paid: ${name}, ${row.tin.name}`}
            value={typed} disabled={saving} onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void log(); }}
          />
          <button type="button" className="pt-pair__btn" disabled={saving} onClick={log}>{saving ? 'Saving…' : 'Log'}</button>
        </>
      )}
    </div>
  );
}
