/**
 * The tins on the page, loaded once and shared by everything that shows them: the check-in, the
 * grid and (through the 'petro-tins-loaded' event) the banner's inline script. Each used to fetch
 * its own copy, so a change made in one place left the others showing the old figures.
 *
 * Anything that saves a change calls reloadTins(), or dispatches 'petro-tins-changed'.
 */
import { useSyncExternalStore } from 'react';
import type { PetroTin, PetroTinEntry } from './types';

export interface TinsState {
  /** 'signed-out': the API answered 401, or 404 while PetroTins is owner-only. */
  status: 'loading' | 'ready' | 'signed-out';
  tins: PetroTin[];
}

const FIRST: TinsState = { status: 'loading', tins: [] };
let state: TinsState = FIRST;
/** What the server last sent, before the changes still being saved are laid over it. */
let fromServer: PetroTin[] = [];
/** Changes shown before the server has confirmed them, by entry id. */
const pending = new Map<string, Partial<PetroTinEntry>>();
const listeners = new Set<() => void>();

const withPending = (tins: PetroTin[]) =>
  !pending.size ? tins : tins.map((tin) =>
    tin.entries?.some((e) => pending.has(e.id))
      ? { ...tin, entries: tin.entries.map((e) => ({ ...e, ...pending.get(e.id) })) }
      : tin,
  );

function publish(status: TinsState['status']) {
  state = { status, tins: withPending(fromServer) };
  listeners.forEach((l) => l());
  if (status === 'ready') window.dispatchEvent(new CustomEvent('petro-tins-loaded', { detail: state.tins }));
}

async function load() {
  try {
    const res = await fetch('/api/petro-tins');
    if (res.status === 401 || res.status === 404) {
      fromServer = [];
      return publish('signed-out');
    }
    if (res.ok) fromServer = (await res.json()).tins ?? [];
  } catch {
    /* unreachable: keep showing what is on the page */
  }
  publish('ready');
}

let running: Promise<void> | null = null;
let next: Promise<void> | null = null;

/**
 * Loads the tins again. A call made while a load is running waits for one more load after it,
 * because the running one may have read the database before the caller's change was saved.
 */
export function reloadTins(): Promise<void> {
  if (!running) {
    running = load().finally(() => { running = null; });
    return running;
  }
  next ??= running.then(() => { next = null; return reloadTins(); });
  return next;
}

/**
 * Shows a change to one entry at once and saves it with `save`. The change stays on screen through
 * any load that started before the save finished, so checking off several bills in a row never
 * shows one of them unchecked again. If the save is refused, the entry goes back to what it was.
 */
export async function changeEntry<T extends { ok: boolean }>(
  entryId: string,
  change: Partial<PetroTinEntry>,
  save: () => Promise<T>,
): Promise<T> {
  pending.set(entryId, change);
  publish(state.status);
  const settle = () => {
    if (pending.get(entryId) !== change) return; // a newer change to the same entry took over
    pending.delete(entryId);
    publish(state.status);
  };
  const result = await save();
  if (result.ok) void reloadTins().then(settle);
  else settle();
  return result;
}

let started = false;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    window.addEventListener('petro-tins-changed', () => { void reloadTins(); });
    void reloadTins();
  }
  return () => { listeners.delete(listener); };
}

export function useTins(): TinsState {
  return useSyncExternalStore(subscribe, () => state, () => FIRST);
}
