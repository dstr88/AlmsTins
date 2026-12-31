import type { PetroTin, PetroTinEntry } from '@/components/petro-tins/types';

/** Invented PetroTins rows. Nothing here is anyone's real bill. */
let n = 0;

export const entry = (over: Partial<PetroTinEntry>): PetroTinEntry => ({
  id: `e${++n}`, tinId: 'home', entryDate: '2026-12-01', kind: 'expense', amount: 100,
  description: 'Bill', checked: false, isDefault: true, url: null, ...over,
});

export const tin = (over: Partial<PetroTin>): PetroTin => ({
  id: 'home', tenantId: 't', type: 'budget', name: 'Home Budget', sortOrder: 0,
  surplusMode: 'none', isSlush: false, entries: [], ...over,
});

/** A register on the 1st: two bills just copied in, neither paid. */
export const dueTin = () => tin({
  entries: [entry({ id: 'rent', description: 'Rent', amount: 1000 }), entry({ id: 'electric', description: 'Electric', amount: 120 })],
});

/** A card or loan. `months` is { '2026-12': 900 }, or [balance, charged, estimate]. */
export const debt = (id: string, over: Partial<PetroTin> = {}, months: Record<string, number | null | [number | null, number | null, number | null]> = {}): PetroTin => tin({
  id, type: 'debt', name: id, debtKind: 'card', createdAt: '2026-05-01 10:00:00',
  months: Object.entries(months).map(([month, m]) => {
    const [balance, interestCharged, interestEstimate] = Array.isArray(m) ? m : [m, null, null];
    return { month, balance, interestCharged, interestEstimate };
  }),
  ...over,
});
