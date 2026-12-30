import { Fragment, useState, useCallback, useMemo } from 'react';
import type { PetroTin, PetroTinEntry } from './types';
import DeletePrompt from './DeletePrompt';
import { deleteEntry as removeEntry } from './deletedStore';
import { STATEMENT_YEAR, debtKind } from '@/lib/petro-tins/debts';
import { plainPercent } from '@/lib/petro-tins/debtText';
import { formatUsd } from '@/lib/format';
import AmountBox from './AmountBox';
import PastMonths from './PastMonths';
import type { DebtActions } from './DebtLine';
import { saveMonth, saveSetting } from './saveDebt';
import { reloadTins } from './tinsStore';
import './DebtDetails.css';

function evalFormula(input: string): number {
  const s = input.trim().startsWith('=') ? input.trim().slice(1) : input.trim();
  if (!s) return NaN;
  if (!/^[\d\s+\-*/().]+$/.test(s)) return NaN;
  try { return Function('"use strict"; return (' + s + ')')(); }
  catch { return NaN; }
}
const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => new Date().toISOString().slice(0, 7);

interface Props extends DebtActions {
  tin: PetroTin;
  month: string;
  /** The question about deleting the whole card is open. The line draws the red border. */
  asking: boolean;
  setAsking: (asking: boolean) => void;
  onError: (message: string | null) => void;
}

/** What a card's or loan's name opens: its settings, its earlier figures, its charges and payments. */
export default function DebtDetails({ tin, month, asking, setAsking, onError, onEdit, onDelete, onAddEntry, onRefresh }: Props) {
  const curMonth = thisMonth();

  const [editingEntry, setEditingEntry] = useState<{ id: string; amount: string; desc: string } | null>(null);
  const [addForm, setAddForm]           = useState<{ desc: string; amount: string; recurring: boolean } | null>(null);
  const [showOneTime, setShowOneTime]   = useState(false);
  const [sortBy, setSortBy]             = useState<'date' | 'amount' | 'checked'>('date');
  const [sortDir, setSortDir]           = useState<'asc' | 'desc'>('desc');

  // Partition entries
  const { recurring, oneTime } = useMemo(() => {
    const all = (tin.entries ?? []).filter(e => e.entryDate.startsWith(curMonth));
    return {
      recurring: all.filter(e => e.isDefault && e.kind === 'charge'),
      oneTime:   all.filter(e => !e.isDefault || e.kind === 'payment'),
    };
  }, [tin.entries, curMonth]);

  const allRecurringChecked = recurring.length > 0 && recurring.every(e => e.checked);

  const toggleSort = useCallback((col: 'date' | 'amount' | 'checked') => {
    if (sortBy === col) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  }, [sortBy, sortDir]);

  const getSortArrow = (col: 'date' | 'amount' | 'checked') => {
    if (sortBy !== col) return '⇅';
    return sortDir === 'asc' ? '↑' : '↓';
  };

  const sortEntries = (entries: PetroTinEntry[]) => {
    const sorted = [...entries];
    if (sortBy === 'date') {
      sorted.sort((a, b) => a.entryDate.localeCompare(b.entryDate));
    } else if (sortBy === 'amount') {
      sorted.sort((a, b) => a.amount - b.amount);
    } else if (sortBy === 'checked') {
      sorted.sort((a, b) => (a.checked ? 1 : 0) - (b.checked ? 1 : 0));
    }
    return sortDir === 'desc' ? sorted.reverse() : sorted;
  };

  // ── Actions ──────────────────────────────────────────────────────────────────

  const toggleChecked = useCallback(async (entryId: string, current: boolean) => {
    await fetch('/api/petro-tins/entries', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entryId, checked: !current }),
    });
    // If all recurring just got checked, roll over to next month
    const willAllBeDone = recurring.every(e => e.id === entryId ? !current : e.checked);
    if (willAllBeDone && recurring.length > 0) {
      await fetch('/api/petro-tins/rollover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tinId: tin.id }),
      });
    }
    onRefresh();
  }, [recurring, tin.id, onRefresh]);

  /** The charge whose delete is being asked about. A payment or one-time charge goes at once. */
  const [askingCharge, setAskingCharge] = useState<string | null>(null);

  const deleteEntry = useCallback(async (entryId: string) => {
    setAskingCharge(null);
    const saved = await removeEntry(entryId);
    onError(saved.ok ? null : saved.message);
    onRefresh();
  }, [onRefresh, onError]);

  const saveEditEntry = useCallback(async () => {
    if (!editingEntry) return;
    const amount = evalFormula(editingEntry.amount);
    if (isNaN(amount) || amount < 0) return;
    await fetch('/api/petro-tins/entries', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entryId: editingEntry.id, amount, description: editingEntry.desc }),
    });
    setEditingEntry(null);
    onRefresh();
  }, [editingEntry, onRefresh]);

  const saveAddForm = useCallback(async () => {
    if (!addForm || !addForm.desc.trim()) return;
    const amount = evalFormula(addForm.amount);
    if (isNaN(amount) || amount <= 0) return;
    await fetch('/api/petro-tins/entries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tinId: tin.id,
        kind: 'charge',
        amount,
        entryDate: today(),
        description: addForm.desc.trim(),
        isDefault: addForm.recurring ? 1 : 0,
      }),
    });
    setAddForm(null);
    onRefresh();
  }, [addForm, tin.id, onRefresh]);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="pt-more">
      {asking && (
        <DeletePrompt name={tin.name} onKeep={() => setAsking(false)} onDelete={() => { setAsking(false); onDelete(tin.id); }}>
          Everything inside the red border will be deleted: {tin.name}, with every charge and payment on it and every month saved for it. Your other cards and loans and your register stay as they are.
        </DeletePrompt>
      )}

      {debtKind(tin) === 'card' && <PaysInFull tin={tin} onError={onError} />}

      <div className="pt-more__facts">
        <dl>
          <div><dt>Interest rate (APR)</dt><dd>{tin.apr == null ? 'Not entered' : plainPercent(tin.apr)}</dd></div>
          <div><dt>Minimum payment</dt><dd>{tin.minPayment == null ? 'Not entered' : formatUsd(tin.minPayment)}</dd></div>
        </dl>
        <label className="pt-more__field">
          Total interest charged in {STATEMENT_YEAR}
          <AmountBox
            value={tin.yearInterest?.[STATEMENT_YEAR] ?? null} placeholder="From your statements" clears
            label={`${tin.name}: total interest charged in ${STATEMENT_YEAR}`} onError={onError}
            save={(interestCharged) => saveMonth(tin.id, { year: STATEMENT_YEAR, interestCharged })}
          />
        </label>
        <div className="pt-more__buttons">
          <button type="button" className="pt-bills__plain" aria-label={`Edit ${tin.name}`} onClick={() => onEdit(tin.id)}>Edit</button>
          <button type="button" className="pt-bills__plain pt-more__delete" aria-label={`Delete ${tin.name}`} onClick={() => setAsking(true)}>Delete</button>
        </div>
      </div>

      {debtKind(tin) === 'loan' && <PastMonths tin={tin} month={month} onError={onError} />}

      {/* ── Recurring charges register ── */}
      <div className="pt-debt-register">
        <div className="pt-debt-register__header">
          <span className="pt-debt-register__title">Recurring charges</span>
          {allRecurringChecked && recurring.length > 0 && (
            <span className="pt-debt-register__allchecked">✓ All posted</span>
          )}
        </div>

        {recurring.length === 0 && !addForm && (
          <p className="pt-debt-register__empty">No recurring charges yet — add one below.</p>
        )}

        <div className="pt-debt-register__sort-header">
          <button onClick={() => toggleSort('checked')} title="Sort by completion">
            Done {getSortArrow('checked')}
          </button>
          <button onClick={() => toggleSort('date')} title="Sort by date">
            Date {getSortArrow('date')}
          </button>
          <button onClick={() => toggleSort('amount')} className="pt-debt-register__sort-last" title="Sort by amount">
            Amount {getSortArrow('amount')}
          </button>
        </div>

        {sortEntries(recurring).map(e => {
          const isEditing = editingEntry?.id === e.id;
          return (
            <Fragment key={e.id}>
            <div className={`pt-debt-register__row${e.checked ? ' checked' : ''}${askingCharge === e.id ? ' pt-going pt-going--inside' : ''}`}>
              <input type="checkbox" className="pt-debt-register__chk"
                checked={e.checked} onChange={() => toggleChecked(e.id, e.checked)}
                title="Mark as posted to card this month" />
              {isEditing ? (
                <>
                  <input className="pt-debt-register__edit-input" value={editingEntry!.desc}
                    onChange={ev => setEditingEntry(ed => ed ? { ...ed, desc: ev.target.value } : ed)}
                    onKeyDown={ev => { if (ev.key === 'Enter') saveEditEntry(); if (ev.key === 'Escape') setEditingEntry(null); }} />
                  <input className="pt-debt-register__edit-input pt-debt-register__edit-amt" value={editingEntry!.amount}
                    onChange={ev => setEditingEntry(ed => ed ? { ...ed, amount: ev.target.value } : ed)}
                    onKeyDown={ev => { if (ev.key === 'Enter') saveEditEntry(); if (ev.key === 'Escape') setEditingEntry(null); }}
                    onBlur={saveEditEntry} autoFocus />
                  <button className="pt-debt-register__save-btn" onClick={saveEditEntry}>✓</button>
                  <button className="pt-debt-register__del-btn" onClick={() => setEditingEntry(null)}>✕</button>
                </>
              ) : (
                <>
                  <span className="pt-debt-register__desc pt-debt-register__editable"
                    onClick={() => setEditingEntry({ id: e.id, amount: String(e.amount), desc: e.description ?? '' })}>
                    {e.description}
                  </span>
                  <span className="pt-debt-register__amt pt-debt-register__editable loss"
                    onClick={() => setEditingEntry({ id: e.id, amount: String(e.amount), desc: e.description ?? '' })}>
                    {formatUsd(e.amount)}
                  </span>
                  <button className="pt-debt-register__del-btn" onClick={() => setAskingCharge(e.id)} title="Delete">✕</button>
                </>
              )}
            </div>
            {askingCharge === e.id && (
              <DeletePrompt name={e.description || 'this charge'} onKeep={() => setAskingCharge(null)} onDelete={() => void deleteEntry(e.id)}>
                Only this charge, inside the red border, will be deleted. It stops repeating. The balance on {tin.name} stays as it is.
              </DeletePrompt>
            )}
            </Fragment>
          );
        })}

        {/* Add charge form */}
        {addForm ? (
          <div className="pt-debt-register__add-form">
            <input className="pt-debt-register__add-input" placeholder="Description (e.g. Netflix)"
              value={addForm.desc} autoFocus
              onChange={e => setAddForm(f => f ? { ...f, desc: e.target.value } : f)}
              onKeyDown={e => { if (e.key === 'Escape') setAddForm(null); }} />
            <input className="pt-debt-register__add-input pt-debt-register__add-amt" placeholder="$ or =formula"
              value={addForm.amount}
              onChange={e => setAddForm(f => f ? { ...f, amount: e.target.value } : f)}
              onKeyDown={e => { if (e.key === 'Enter') saveAddForm(); if (e.key === 'Escape') setAddForm(null); }} />
            <label className="pt-debt-register__recurring-label">
              <input type="checkbox" checked={addForm.recurring}
                onChange={e => setAddForm(f => f ? { ...f, recurring: e.target.checked } : f)} />
              &nbsp;Recurring
            </label>
            <div className="pt-debt-register__add-actions">
              <button className="pt-debt-register__save-btn pt-debt-register__save-btn--full"
                onClick={saveAddForm}
                disabled={!addForm.desc.trim() || isNaN(evalFormula(addForm.amount))}>
                Add
              </button>
              <button className="pt-debt-register__cancel-btn" onClick={() => setAddForm(null)}>✕</button>
            </div>
          </div>
        ) : (
          <button className="pt-debt-register__add-btn"
            onClick={() => setAddForm({ desc: '', amount: '', recurring: true })}>
            + Add charge
          </button>
        )}
      </div>

      {/* ── One-time entries / payments ── */}
      {oneTime.length > 0 && (
        <div className="pt-debt-tin__accordion">
          <details open={showOneTime} onToggle={e => setShowOneTime((e.target as HTMLDetailsElement).open)}>
            <summary className="pt-debt-tin__summary">
              Payments &amp; one-time charges ({oneTime.length})
            </summary>
            <div className="pt-debt-tin__entries">
              {sortEntries(oneTime).map(e => (
                <div className="pt-debt-tin__entry" key={e.id}>
                  <div className="pt-debt-tin__entry-left">
                    <span className={`pt-debt-tin__entry-kind ${e.kind}`}>{e.kind}</span>
                    <span className="pt-debt-tin__entry-desc">{e.description}</span>
                    <span className="pt-debt-tin__entry-date">{e.entryDate}</span>
                  </div>
                  <div className="pt-debt-tin__entry-right">
                    <span className={`pt-debt-tin__entry-amount ${e.kind}`}>{formatUsd(e.amount)}</span>
                    <button className="pt-debt-register__del-btn" onClick={() => deleteEntry(e.id)} title="Delete">✕</button>
                  </div>
                </div>
              ))}
            </div>
          </details>
        </div>
      )}

      <div className="pt-debt-tin__footer">
        <button className="pt-debt-tin__add-btn" onClick={() => onAddEntry(tin.id)}>
          ＋ Log payment / one-time charge
        </button>
      </div>
    </div>
  );
}

/** Whether this card costs interest at all. Every card starts on carrying a balance. */
function PaysInFull({ tin, onError }: { tin: PetroTin; onError: (message: string | null) => void }) {
  const [saving, setSaving] = useState<boolean | null>(null);
  const paid = saving ?? tin.paysInFull === true;

  async function choose(paysInFull: boolean) {
    setSaving(paysInFull);
    const saved = await saveSetting(tin.id, { paysInFull });
    onError(saved.ok ? null : saved.message);
    if (saved.ok) await reloadTins();
    setSaving(null);
  }

  return (
    <fieldset className="pt-more__choice" disabled={saving !== null}>
      <legend>How do you pay this card?</legend>
      <label><input type="radio" name={`pays-${tin.id}`} checked={!paid} onChange={() => void choose(false)} /> I'm carrying a balance</label>
      <label><input type="radio" name={`pays-${tin.id}`} checked={paid} onChange={() => void choose(true)} /> I pay this off every month</label>
      <p className="pt-more__hint">{paid ? 'No interest if you pay it all by the due date.' : 'Interest is charged on the whole balance, new purchases included.'}</p>
    </fieldset>
  );
}
