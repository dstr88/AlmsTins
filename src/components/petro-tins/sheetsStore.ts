/**
 * The shared sheets (HousingCost and the like) on the page, loaded once and shared by what shows
 * them, as tinsStore.ts does for the tins. Anything that changes a sheet calls reloadSheets();
 * 'petro-tins-changed' reloads them too.
 */
import { useSyncExternalStore } from 'react';
import type { SplitsTin } from './types';

export interface SheetsState { loaded: boolean; sheets: SplitsTin[] }

const FIRST: SheetsState = { loaded: false, sheets: [] };
let state: SheetsState = FIRST;
const listeners = new Set<() => void>();
/** The newest load wins: an older one that answers late must not bring back a deleted row. */
let latest = 0;

export async function reloadSheets(): Promise<void> {
  const mine = ++latest;
  let sheets = state.sheets;
  try {
    const res = await fetch('/api/petro-tins/splits');
    // Signed out: 401, or 404 while PetroTins is owner-only. The grid says so (tinsStore.ts).
    if (res.status === 401 || res.status === 404) sheets = [];
    else if (res.ok) sheets = (await res.json()).splits ?? [];
  } catch {
    /* unreachable: keep showing what is on the page */
  }
  if (mine !== latest) return;
  state = { loaded: true, sheets };
  listeners.forEach((l) => l());
}

let started = false;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    window.addEventListener('petro-tins-changed', () => { void reloadSheets(); });
    void reloadSheets();
  }
  return () => { listeners.delete(listener); };
}

export function useSheets(): SheetsState {
  return useSyncExternalStore(subscribe, () => state, () => FIRST);
}
