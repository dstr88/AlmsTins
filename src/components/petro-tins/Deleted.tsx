import { useState } from 'react';
import type { DeletedItem } from '@/lib/petro-tins/server/deleted';
import { formatDateTime } from '@/lib/format';
import DeletePrompt from './DeletePrompt';
import { bringBack, closeUndo, deleteForever, useDeleted } from './deletedStore';
import './Deleted.css';

/**
 * Deleting takes two steps. The first one puts the thing here, with Undo at the bottom of the screen
 * and a line on the Deleted list. Only "Delete forever" on that line removes it for good.
 */
export default function Deleted() {
  const { items, last } = useDeleted();
  return (
    <>
      {items.length > 0 && (
        <details className="pt-deleted" id="deleted">
          <summary>Deleted ({items.length})</summary>
          <p className="pt-deleted__about">Everything you delete waits here until you bring it back or delete it forever.</p>
          <ul className="pt-deleted__list">{items.map((item) => <Line key={item.id} item={item} />)}</ul>
        </details>
      )}
      {last && <UndoBar key={last.id} id={last.id} name={last.name} />}
    </>
  );
}

function UndoBar({ id, name }: { id: string; name: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function undo() {
    setBusy(true);
    const saved = await bringBack(id);
    if (!saved.ok) { setError(saved.message); setBusy(false); }
  }

  return (
    <div className="pt-undo" role="status">
      <span className="pt-undo__what">{error ?? <>Deleted <strong>{name}</strong></>}</span>
      <button type="button" className="pt-undo__btn" disabled={busy} onClick={() => void undo()}>{busy ? 'Bringing it back…' : 'Undo'}</button>
      <button type="button" className="pt-undo__close" aria-label="Close" onClick={closeUndo}>✕</button>
    </div>
  );
}

function Line({ item }: { item: DeletedItem }) {
  const [asking, setAsking] = useState<'forever' | 'second' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: typeof bringBack) {
    setAsking(null);
    setError(null);
    setBusy(true);
    const saved = await action(item.id);
    if (!saved.ok) setError(saved.message);
    setBusy(false);
  }

  return (
    <li className={`pt-deleted__line${asking === 'forever' ? ' pt-going pt-going--inside' : ''}`}>
      <div className="pt-deleted__row">
        <div className="pt-deleted__what">
          <span className="pt-deleted__name">{item.name}</span>
          <span className="pt-deleted__detail">{item.detail}</span>
          <span className="pt-deleted__detail">Deleted {formatDateTime(item.deletedAt, 'en')}</span>
          {item.needs && <span className="pt-deleted__needs">Bring back {item.needs} first.</span>}
        </div>
        <div className="pt-deleted__buttons">
          {!item.needs && (
            <button type="button" className="pt-deleted__back" disabled={busy} aria-label={`Bring back ${item.name}`}
              onClick={() => (item.already ? setAsking('second') : void run(bringBack))}>Bring back</button>
          )}
          <button type="button" className="pt-deleted__forever" disabled={busy} aria-label={`Delete ${item.name} forever`}
            onClick={() => setAsking('forever')}>Delete forever</button>
        </div>
      </div>
      {error && <p className="pt-deleted__error" role="alert">{error}</p>}
      {asking === 'forever' && (
        <DeletePrompt confirm="Delete forever" after="There is no way back after this." onKeep={() => setAsking(null)} onDelete={() => void run(deleteForever)}>
          {item.name} will be gone for good.
        </DeletePrompt>
      )}
      {asking === 'second' && (
        <DeletePrompt plain question="Bring it back anyway?" keep="Not now" confirm="Bring it back" after="" onKeep={() => setAsking(null)} onDelete={() => void run(bringBack)}>
          You already have a register, {item.already}. Bringing {item.name} back gives you two.
        </DeletePrompt>
      )}
    </li>
  );
}
