import { useRef, useState } from 'react';
import type { PetroTin } from './types';
import { billRows, cardPaymentRows, type BillRow, type CardPaymentRow } from '@/lib/petro-tins/checkin';
import { monthOf } from '@/lib/petro-tins/months';
import { formatUsd } from '@/lib/format';
import { markPaid } from './markPaid';
import { writeToApi } from './saveResult';
import { changeEntry, reloadTins, useTins } from './tinsStore';
import './MonthlyCheckin.css';

const NO_NAME = '(no description)';

/** This month's bills with a box to mark each one paid, and the card payments made last month. */
export default function MonthlyCheckin() {
  const { tins } = useTins();
  const [open, setOpen] = useState(() => new Date().getDate() === 1);
  const [error, setError] = useState<string | null>(null);

  // Bills whose save is on its way: a second click on one waits for the first.
  const saving = useRef(new Set<string>());

  const month = monthOf();
  const bills = billRows(tins, month);
  const payments = cardPaymentRows(tins, month);
  if (!bills.length && !payments.length) return null;

  async function setPaid({ tin, entry }: BillRow, paid: boolean) {
    if (saving.current.has(entry.id)) return;
    saving.current.add(entry.id);
    setError(null);
    const result = await changeEntry(entry.id, { checked: paid }, () => markPaid(tin, entry.id, paid, month));
    saving.current.delete(entry.id);
    const message = result.ok ? result.warning : result.message;
    if (message) setError(message);
  }

  return (
    <div className="dt-monthly-panel">
      <button type="button" className="dt-monthly-header" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>📋 Monthly Bills Check-In</span>
        <span className="dt-monthly-meta">
          {bills.length > 0 && `${bills.filter((b) => b.entry.checked).length} of ${bills.length} paid`}
        </span>
        <span className={`dt-monthly-chevron${open ? ' open' : ''}`} aria-hidden="true">▸</span>
      </button>
      {error && <p className="dt-monthly-error" role="alert">{error}</p>}
      {open && (
        <div className="dt-monthly-body">
          {bills.map((row) => (
            <label key={row.entry.id} className={`dt-monthly-row dt-monthly-row--bill${row.entry.checked ? ' paid' : ''}`}>
              <span className="dt-monthly-check">
                <input type="checkbox" checked={row.entry.checked} onChange={(e) => setPaid(row, e.target.checked)} />
                <span className="dt-monthly-desc">{row.entry.description || NO_NAME}</span>
              </span>
              <span className="dt-monthly-tin-name">{row.tin.name}</span>
              <span className="dt-monthly-amount">{formatUsd(row.entry.amount)}</span>
              <span className="dt-monthly-paid-badge">{row.entry.checked ? '✓ Paid' : ''}</span>
            </label>
          ))}
          {payments.map((row) => (
            <CardPayment key={row.key} row={row} onError={setError} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Logging a card payment lowers the card's balance, so it is a button with an amount, not a box. */
function CardPayment({ row, onError }: { row: CardPaymentRow; onError: (message: string | null) => void }) {
  const [amount, setAmount] = useState(row.amount.toFixed(2));
  const [saving, setSaving] = useState(false);
  const tin: PetroTin = row.tin;
  const name = row.description || NO_NAME;

  async function log() {
    const value = Number(amount);
    if (saving || row.logged) return;
    if (!(value > 0)) return onError('Enter the payment as a number above zero.');
    setSaving(true);
    const saved = await writeToApi('/api/petro-tins/entries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tinId: tin.id, kind: 'payment', amount: value,
        entryDate: new Date().toISOString().slice(0, 10), description: row.description || null,
      }),
    });
    onError(saved.ok ? null : saved.message);
    if (saved.ok) await reloadTins();
    setSaving(false);
  }

  return (
    <div className={`dt-monthly-row${row.logged ? ' paid' : ''}`}>
      <span className="dt-monthly-check dt-monthly-check--card">
        <span className="dt-monthly-desc">{name}</span>
      </span>
      <span className="dt-monthly-tin-name">{tin.name}</span>
      <input
        type="number" step="0.01" min="0.01" className="dt-monthly-amount-input" aria-label={`Amount paid: ${name}, ${tin.name}`}
        value={amount} disabled={row.logged || saving}
        onChange={(e) => setAmount(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') void log(); }}
      />
      {row.logged
        ? <span className="dt-monthly-paid-badge">✓ Logged</span>
        : <button type="button" className="dt-monthly-log-btn" disabled={saving} onClick={log}>{saving ? 'Saving…' : 'Log'}</button>}
    </div>
  );
}
