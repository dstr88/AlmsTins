/** Saves what is typed on a card's or loan's line. */
import { writeToApi, type WriteOutcome } from './saveResult';

const send = (url: string, method: string, body: unknown) =>
  writeToApi(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** A balance, or the interest charged: see src/pages/api/petro-tins/balances.ts. */
export const saveMonth = (tinId: string, what: Record<string, unknown>): Promise<WriteOutcome> =>
  send('/api/petro-tins/balances', 'POST', { tinId, ...what });

/** A setting: the max, or whether a card is paid off every month. */
export const saveSetting = (tinId: string, what: Record<string, unknown>): Promise<WriteOutcome> =>
  send(`/api/petro-tins/${encodeURIComponent(tinId)}`, 'PATCH', what);
