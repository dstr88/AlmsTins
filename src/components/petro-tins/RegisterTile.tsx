import { useLayoutEffect, useRef, useState } from 'react';
import type { PetroTin, PetroTinEntry } from './types';
import { buildRegister, readAmount } from '@/lib/petro-tins/register';
import { localDay, momentOf, monthOf } from '@/lib/petro-tins/months';
import { formatDate, formatUsd } from '@/lib/format';
import DeletePrompt from './DeletePrompt';
import { deleteEntry } from './deletedStore';
import { markPaid } from './markPaid';
import { writeToApi } from './saveResult';
import { changeEntry, reloadTins } from './tinsStore';
import './RegisterTile.css';

const CHOICE_KEY = 'petro_register';
const NO_NAME = '(no description)';

const dayLabel = (day: string, today: string) =>
  formatDate(day, 'en', { style: day.slice(0, 4) === today.slice(0, 4) ? 'dayMonth' : 'medium', timeZone: 'UTC' });

const leftLabel = (left: number) =>
  left < 0 ? `Short ${formatUsd(-left)} before this deposit` : `${formatUsd(left)} left before this deposit`;

/** The chosen register, remembered on this device. */
function useChosen(registers: PetroTin[]) {
  const [id, setId] = useState(() => {
    try { return localStorage.getItem(CHOICE_KEY); } catch { return null; }
  });
  const choose = (next: string) => {
    setId(next);
    try { localStorage.setItem(CHOICE_KEY, next); } catch { /* remembered for this visit only */ }
  };
  return [registers.find((r) => r.id === id) ?? registers[0], choose] as const;
}

/** A checkbook over a budget register's own entries. The rules are in lib/petro-tins/register.ts. */
export default function RegisterTile({ registers }: { registers: PetroTin[] }) {
  const [tin, choose] = useChosen(registers);
  const [error, setError] = useState<string | null>(null);
  const today = localDay();
  const { rows, balance, expected } = buildRegister(tin.entries ?? [], today);

  // Opens at the newest line, and goes back to it when one is added.
  const list = useRef<HTMLDivElement>(null);
  const seen = useRef({ tin: '', count: 0 });
  useLayoutEffect(() => {
    const added = seen.current.tin !== tin.id || rows.length > seen.current.count;
    seen.current = { tin: tin.id, count: rows.length };
    if (added && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [tin.id, rows.length]);

  async function arrived(entry: PetroTinEntry) {
    setError(null);
    const result = await changeEntry(entry.id, { checked: true, paidOn: today, paidAt: momentOf() }, () => markPaid(tin, entry.id, true, monthOf()));
    if (!result.ok) setError(result.message);
  }

  // One that repeats is asked about first, because the months after it lose it too.
  const [askingId, setAsking] = useState<string | null>(null);
  const asking = tin.entries?.find((e) => e.id === askingId);
  const going = (entry: PetroTinEntry) => (entry.id === askingId ? ' pt-going pt-going--inside' : '');
  const pressDelete = (entry: PetroTinEntry) => { if (entry.isDefault) setAsking(entry.id); else void remove(entry); };

  async function remove(entry: PetroTinEntry) {
    setAsking(null);
    const saved = await deleteEntry(entry.id);
    setError(saved.ok ? null : saved.message);
    if (saved.ok) await reloadTins();
  }

  return (
    <section className="pt-pair__tile" aria-label="Register">
      <div className="pt-pair__head">
        <h2 className="pt-pair__title">Register</h2>
        {registers.length > 1 && (
          <select className="pt-pair__input pt-reg5__picker" aria-label="Which register" value={tin.id} onChange={(e) => choose(e.target.value)}>
            {registers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        <span className="pt-pair__figure">
          Balance <span className={balance < 0 ? 'pt-reg5__short' : undefined}>{formatUsd(balance)}</span>
        </span>
      </div>
      {error && <p className="pt-pair__error" role="alert">{error}</p>}

      <div className="pt-reg5" ref={list} tabIndex={0} role="region" aria-label="Register entries, newest at the bottom">
        <table>
          <thead>
            <tr>
              <th scope="col" className="pt-reg5__date">Date</th>
              <th scope="col" className="pt-reg5__what">Description</th>
              <th scope="col" className="pt-reg5__num">Amount</th>
              <th scope="col" className="pt-reg5__num">Balance</th>
              <th scope="col" className="pt-reg5__del"><span className="pt-reg5__sr">Delete</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.entry.id} className={`${row.startsOver ? 'deposit' : ''}${going(row.entry)}`.trim() || undefined}>
                <td className="pt-reg5__date">{dayLabel(row.date, today)}</td>
                <td className="pt-reg5__what">
                  {row.leftBefore !== null && <span className="pt-reg5__left">{leftLabel(row.leftBefore)}</span>}
                  <span className="pt-reg5__desc">
                    {row.entry.description || NO_NAME}
                    {row.entry.kind === 'income' && row.entry.isDefault && <span className="pt-reg5__repeats" title="Repeats monthly"> ↻<span className="pt-reg5__sr"> repeats monthly</span></span>}
                  </span>
                  {/* On a phone the date column gives its room to the description, and the date sits here. */}
                  <small className="pt-reg5__day">{dayLabel(row.date, today)}</small>
                </td>
                <td className={`pt-reg5__num${row.change > 0 ? ' in' : ''}`}>{row.change > 0 ? '+' : '−'}{formatUsd(Math.abs(row.change))}</td>
                <td className={`pt-reg5__num pt-reg5__balance${row.balance < 0 ? ' pt-reg5__short' : ''}`}>{formatUsd(row.balance)}</td>
                <td className="pt-reg5__del">
                  {row.removable && (
                    <button type="button" aria-label={`Delete ${row.entry.description || NO_NAME}`} onClick={() => pressDelete(row.entry)}>✕</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="pt-pair__empty">Nothing here yet. Add your last deposit below, and each bill you check comes out of it.</p>}
      </div>

      {expected.map((entry) => (
        <div key={entry.id} className={`pt-reg5__expected${going(entry)}`}>
          <span>{entry.description || NO_NAME}, {formatUsd(entry.amount)}: not in yet</span>
          <span className="pt-reg5__expected-buttons">
            <button type="button" className="pt-pair__btn" onClick={() => void arrived(entry)}>It arrived</button>
            <button type="button" className="pt-bills__plain" aria-label={`Delete ${entry.description || NO_NAME}`} onClick={() => pressDelete(entry)}>Delete</button>
          </span>
        </div>
      ))}
      {asking && (
        <DeletePrompt name={asking.description || 'this deposit'} onKeep={() => setAsking(null)} onDelete={() => void remove(asking)}>
          Only {asking.description || 'this deposit'}, {formatUsd(asking.amount)}, inside the red border, will be deleted. It stops repeating, so it won't be copied into the months after this one.
        </DeletePrompt>
      )}
      <AddLine key={tin.id} tinId={tin.id} today={today} onError={setError} />
    </section>
  );
}

const BLANK = { description: '', out: '', in: '', repeats: false };

/** Money that has already moved, so it cannot be dated ahead. Only a deposit can repeat monthly. */
function AddLine({ tinId, today, onError }: { tinId: string; today: string; onError: (message: string | null) => void }) {
  const [date, setDate] = useState(today);
  const [line, setLine] = useState(BLANK);
  const [saving, setSaving] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  async function add(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (saving) return;
    const amount = readAmount(line.out || line.in);
    if (!line.description.trim() || !amount) return onError('A line needs a description and an amount in Out or In.');
    if (!date || date > today) return onError('The date must be today or earlier.');
    setSaving(true);
    const saved = await writeToApi('/api/petro-tins/entries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tinId, kind: line.out ? 'expense' : 'income', amount, entryDate: date, description: line.description.trim(),
        ...(line.in && line.repeats ? { isDefault: true } : { oneTime: true }),
      }),
    });
    onError(saved.ok ? null : saved.message);
    if (saved.ok) {
      await reloadTins();
      setLine(BLANK);
      setDate(today);
    }
    setSaving(false);
    if (saved.ok) first.current?.focus();
  }

  return (
    <form className="pt-reg5__add" onSubmit={add}>
      <input className="pt-pair__input pt-reg5__add-date" type="date" aria-label="Date" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
      <input ref={first} className="pt-pair__input pt-reg5__add-desc" placeholder="Description" aria-label="Description" maxLength={120} value={line.description} onChange={(e) => setLine({ ...line, description: e.target.value })} />
      <input className="pt-pair__input pt-pair__input--amount pt-reg5__add-out" placeholder="Out" aria-label="Money out" inputMode="decimal" value={line.out} onChange={(e) => setLine({ ...line, out: e.target.value, in: '' })} />
      <input className="pt-pair__input pt-pair__input--amount pt-reg5__add-in" placeholder="In" aria-label="Money in" inputMode="decimal" value={line.in} onChange={(e) => setLine({ ...line, in: e.target.value, out: '' })} />
      {line.in && (
        <label className="pt-reg5__add-repeats">
          <input type="checkbox" checked={line.repeats} onChange={(e) => setLine({ ...line, repeats: e.target.checked })} /> Repeats monthly
        </label>
      )}
      <button type="submit" className="pt-pair__btn pt-reg5__add-btn" disabled={saving}>{saving ? 'Saving…' : 'Add'}</button>
    </form>
  );
}
