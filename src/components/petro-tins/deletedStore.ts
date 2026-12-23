/**
 * What has been deleted on this page and can still be brought back: the Undo bar and the Deleted
 * list (Deleted.tsx) both read it. Every delete button goes through deleteThing().
 */
import { useSyncExternalStore } from 'react';
import type { DeletedItem, DeletedRef } from '@/lib/petro-tins/server/deleted';
import { writeToApi, type WriteOutcome } from './saveResult';

const URL_DELETED = '/api/petro-tins/deleted';

export interface DeletedState {
  items: DeletedItem[];
  /** The last thing deleted in this tab, until it is undone, closed or followed by another. */
  last: DeletedRef | null;
}

const FIRST: DeletedState = { items: [], last: null };
let state: DeletedState = FIRST;
const listeners = new Set<() => void>();
let latest = 0;

function set(change: Partial<DeletedState>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}

export async function reloadDeleted(): Promise<void> {
  const mine = ++latest;
  try {
    const res = await fetch(URL_DELETED);
    if (!res.ok) return;
    const items = (await res.json()).items ?? [];
    if (mine === latest) set({ items });
  } catch {
    /* unreachable: keep showing what is on the page */
  }
}

/** Deletes something and offers Undo. The server keeps a copy, or deletes nothing. */
export async function deleteThing(url: string, init: RequestInit): Promise<WriteOutcome> {
  const saved = await writeToApi(url, init);
  if (!saved.ok) return { ok: false, message: `Nothing was deleted. ${saved.message}` };
  if (saved.deleted) set({ last: saved.deleted });
  void reloadDeleted();
  return saved;
}

export const deleteEntry = (id: string) =>
  deleteThing(`/api/petro-tins/entries?id=${encodeURIComponent(id)}`, { method: 'DELETE' });

export const closeUndo = () => set({ last: null });

const post = (action: 'bring_back' | 'delete_forever', id: string) =>
  writeToApi(URL_DELETED, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, id }) });

/** Puts it back and reloads the page's figures. The message says why, when it can't. */
export async function bringBack(id: string): Promise<WriteOutcome> {
  const saved = await post('bring_back', id);
  if (saved.ok) {
    if (state.last?.id === id) closeUndo();
    window.dispatchEvent(new Event('petro-tins-changed'));
  } else {
    void reloadDeleted();
  }
  return saved;
}

/** The second step: the copy goes, for good. */
export async function deleteForever(id: string): Promise<WriteOutcome> {
  const saved = await post('delete_forever', id);
  if (saved.ok) {
    if (state.last?.id === id) closeUndo();
    await reloadDeleted();
  }
  return saved;
}

let started = false;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    // Something new, back or gone can change what a line on the list is waiting for.
    window.addEventListener('petro-tins-changed', () => { void reloadDeleted(); });
    void reloadDeleted();
  }
  return () => { listeners.delete(listener); };
}

export function useDeleted(): DeletedState {
  return useSyncExternalStore(subscribe, () => state, () => FIRST);
}
