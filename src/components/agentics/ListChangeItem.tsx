/**
 * One change to an agent's approved list, as a row of its ledger: an address added, removed or
 * changed, or one a check flagged, with the sign-in behind it, how the new address was confirmed, the
 * reason, and what the checks said. An address listed or removed before the record began shows its
 * date and says that the rest was not recorded.
 *
 * The label, the reason and the email are the account's own words, rendered as text by React.
 */
import type { ListChangeRow } from '@/lib/agentVault/ledgerView';
import { formatUtc } from '@/lib/agentVault/reportFormat';
import { copy } from './copy';

const words = copy.ledger.list;

const CHANGE_CLASS: Record<ListChangeRow['change'], string> = {
  added: 'ag-pill ag-pill--accent',
  removed: 'ag-pill ag-pill--muted',
  changed: 'ag-pill ag-pill--warn',
  flagged: 'ag-pill ag-pill--bad',
};

const foundWords = (hits: readonly string[]): string =>
  hits.length ? hits.map((h) => copy.readout.hits[h] ?? copy.readout.state.hit).join('; ') : copy.readout.state.hit;

/** Who is behind the line: a sign-in, the agent's own check, or nobody on record. */
function behind(row: ListChangeRow): string {
  if (row.source === 'agent_check') return words.foundByAgent;
  if (!row.by) return words.byUnknown;
  return row.change === 'flagged' ? words.foundBy(row.by) : words.by(row.by);
}

/** The lines under the address, in reading order. `warn` is one a person should not read past. */
export function listChangeLines(row: ListChangeRow): Array<{ text: string; warn?: boolean }> {
  const lines: Array<{ text: string; warn?: boolean }> = [];
  const place = [row.chain ? copy.registry.chains[row.chain] : '', row.label ? words.label(row.label) : ''].filter(Boolean).join('  ·  ');
  if (place) lines.push({ text: place });
  if (!row.recorded) return [...lines, { text: words.before }];
  if (row.source === 'agent_removed') lines.push({ text: words.withAgent });
  lines.push({ text: behind(row) });
  if (row.confirmedBy === 'not_confirmed') lines.push({ text: words.notConfirmed, warn: true });
  else if (row.confirmedBy) lines.push({ text: words.confirmed(copy.registry.change.confirmedBy[row.confirmedBy]) });
  if (row.reason) lines.push({ text: words.reason(row.reason) });
  if (row.checks && row.change === 'flagged') lines.push({ text: words.flaggedFor(foundWords(row.checks.hits)), warn: true });
  else if (row.checks?.result === 'fail') lines.push({ text: words.checks.fail(foundWords(row.checks.hits)), warn: true });
  else if (row.checks) lines.push({ text: words.checks[row.checks.result !== 'pass' ? 'limited' : row.checks.notRun ? 'passFewer' : 'pass'], warn: row.checks.result !== 'pass' });
  return lines;
}

export default function ListChangeItem({ row }: { row: ListChangeRow }) {
  return (
    <li className="ag-event ag-event--list">
      <div className="ag-event__top">
        <time className="ag-event__time" dateTime={row.at}>
          {formatUtc(row.at)}
        </time>
        <span className="ag-pill ag-pill--kind">{words.kind}</span>
        <span className={CHANGE_CLASS[row.change]}>{words.change[row.change]}</span>
      </div>
      {row.change === 'changed' ? (
        <>
          <p className="ag-event__addr">
            {words.old} <span className="ag-mono">{row.oldAddress}</span>
          </p>
          <p className="ag-event__addr">
            {words.new} <span className="ag-mono">{row.newAddress}</span>
          </p>
        </>
      ) : (
        <p className="ag-event__addr ag-mono">{row.newAddress ?? row.oldAddress}</p>
      )}
      {listChangeLines(row).map((line) => (
        <p key={line.text} className={line.warn ? 'ag-event__line ag-event__line--warn' : 'ag-event__line'}>
          {line.text}
        </p>
      ))}
    </li>
  );
}
