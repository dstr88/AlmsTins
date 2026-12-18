import { useState } from 'react';
import type { PetroTin, PetroTinEntry } from './types';
import { readAmount } from '@/lib/petro-tins/register';
import { writeToApi } from './saveResult';
import { reloadTins } from './tinsStore';
import DeletePrompt from './DeletePrompt';

const URL_ENTRIES = '/api/petro-tins/entries';
const send = (method: string, body: unknown) =>
  writeToApi(URL_ENTRIES, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

type OnError = (message: string | null) => void;

/** A web address as typed, with https:// added; null when it is not one. '' stays empty. */
export function payLink(typed: string): string | null {
  const link = typed.trim();
  if (!link) return '';
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(link) ? link : `https://${link}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}

/** Changes one bill's name, amount or payment link, or deletes it after asking. */
export function BillEditor({ entry, onClose, onError }: { entry: PetroTinEntry; onClose: () => void; onError: OnError }) {
  const [name, setName] = useState(entry.description ?? '');
  const [amount, setAmount] = useState(entry.amount.toFixed(2));
  const [link, setLink] = useState(entry.url ?? '');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  async function finish(saved: Awaited<ReturnType<typeof writeToApi>>) {
    onError(saved.ok ? null : saved.message);
    if (saved.ok) await reloadTins();
    setBusy(false);
    if (saved.ok) onClose();
  }

  async function save(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (busy) return;
    const value = readAmount(amount);
    const url = payLink(link);
    if (!name.trim() || value === null) return onError('A bill needs a name and an amount, for example 84.50.');
    if (url === null) return onError('The payment link should be a web address, for example https://example.com/pay.');
    setBusy(true);
    await finish(await send('PATCH', { entryId: entry.id, description: name.trim(), amount: value, url }));
  }

  async function remove() {
    setAsking(false);
    setBusy(true);
    await finish(await writeToApi(`${URL_ENTRIES}?id=${encodeURIComponent(entry.id)}`, { method: 'DELETE' }));
  }

  return (
    <form className={`pt-bills__edit${asking ? ' pt-going pt-going--inside' : ''}`} onSubmit={save} aria-label={`Edit ${entry.description}`}>
      {asking && (
        <DeletePrompt name={entry.description || 'this bill'} onKeep={() => setAsking(false)} onDelete={() => void remove()}>
          Only this bill, inside the red border, will be deleted. It won't be copied into the months after this one.
          {entry.checked && ' It also comes out of the register.'} Your other bills stay as they are.
        </DeletePrompt>
      )}
      <input className="pt-pair__input pt-bills__edit-name" aria-label="Bill name" maxLength={120} autoFocus={!asking} value={name} onChange={(e) => setName(e.target.value)} />
      <input className="pt-pair__input pt-pair__input--amount pt-bills__edit-amount" aria-label="Amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <input className="pt-pair__input pt-bills__edit-link" aria-label="Payment link" placeholder="Payment link (optional)" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} />
      <div className="pt-bills__edit-buttons">
        <button type="submit" className="pt-pair__btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="pt-bills__plain" onClick={() => { onError(null); onClose(); }}>Cancel</button>
        <button type="button" className="pt-bills__plain pt-bills__plain--delete" disabled={busy} onClick={() => setAsking(true)}>Delete this bill</button>
      </div>
    </form>
  );
}

/** A new bill for this month, copied into each month after it. */
export function AddBill({ registers, month, onError }: { registers: PetroTin[]; month: string; onError: OnError }) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [tinId, setTinId] = useState(registers[0].id);
  const [busy, setBusy] = useState(false);
  const register = registers.find((r) => r.id === tinId) ?? registers[0];

  async function add(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (busy) return;
    const value = readAmount(amount);
    if (!name.trim() || value === null) return onError('A bill needs a name and an amount, for example 84.50.');
    setBusy(true);
    const saved = await send('POST', { tinId: register.id, kind: 'expense', amount: value, entryDate: `${month}-01`, description: name.trim() });
    onError(saved.ok ? null : saved.message);
    if (saved.ok) {
      await reloadTins();
      setName('');
      setAmount('');
    }
    setBusy(false);
  }

  return (
    <form className="pt-bills__add" onSubmit={add} aria-label="Add a bill">
      <input className="pt-pair__input" placeholder="Add a bill" aria-label="New bill's name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      {registers.length > 1 && (
        <select className="pt-pair__input" aria-label="Which register pays it" value={register.id} onChange={(e) => setTinId(e.target.value)}>
          {registers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      )}
      <input className="pt-pair__input pt-pair__input--amount pt-bills__add-amount" placeholder="Amount" aria-label="New bill's amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <button type="submit" className="pt-pair__btn" disabled={busy}>{busy ? 'Saving…' : 'Add'}</button>
    </form>
  );
}
