/**
 * Report email settings: how often to be sent a digest, and whether to be told at once when a check
 * comes back established; both are off until the owner turns them on. And whether to be told when a
 * look-alike address turns up in an agent's wallet, which is on until it is turned off; who changed that
 * one is listed below the form. A check that is neither proven
 * nor established is always emailed, so it has no switch here (src/lib/agentVault/alerts.ts). One
 * form for the account, not one per agent: there is one inbox and one digest.
 *
 * Rendered on the server with the saved settings and hydrated, so the form is in the page before
 * any script runs. The only text that is not this file's own copy is the API's error code, and
 * that goes through errorText, which only ever answers with the copy.
 */
import { useState } from 'react';
import { ChangeLog } from '@/components/settingChanges/ChangeLog';
import { lookalikeChangeSentence } from '@/i18n/emails/lookalikeAlert';
import type { ReportSettings, SettingsView } from '@/lib/agentVault/delivery';
import { copy } from './copy';
import { errorText } from './errors';

const CADENCES = ['off', 'daily', 'weekly', 'issues'] as const;

export type DeliveryProps = SettingsView;

export default function DeliverySettings({ settings, recipientAvailable, lookalikeChanges }: DeliveryProps) {
  const [cadence, setCadence] = useState<ReportSettings['cadence']>(settings.cadence);
  const [established, setEstablished] = useState(settings.establishedAlerts);
  const [lookalike, setLookalike] = useState(settings.lookalikeAlerts);
  const [changes, setChanges] = useState(lookalikeChanges);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch('/api/agentics/report-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cadence, establishedAlerts: established, ...(lookalike === null ? {} : { lookalikeAlerts: lookalike }) }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: unknown; lookalikeChanges?: SettingsView['lookalikeChanges'] } | null;
      if (Array.isArray(body?.lookalikeChanges)) setChanges(body.lookalikeChanges);
      setStatus(res.ok && body?.ok ? { kind: 'ok', text: copy.delivery.saved } : { kind: 'bad', text: errorText(body?.error) });
    } catch {
      setStatus({ kind: 'bad', text: errorText(null) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ag-card" aria-label={copy.delivery.title}>
      <div className="ag-card__head">
        <h2 className="ag-card__title">{copy.delivery.title}</h2>
      </div>
      <p className="ag-hint">{copy.delivery.lede}</p>
      {recipientAvailable ? null : <p className="ag-notice ag-notice--warn">{copy.delivery.noRecipient}</p>}
      <form
        className="ag-form"
        onSubmit={(e) => {
          e.preventDefault();
          // aria-disabled keeps focus on the button, and a press on it still submits.
          if (busy) return;
          void save();
        }}
      >
        <label className="ag-field">
          {copy.delivery.cadenceLabel}
          <select className="ag-select" value={cadence} onChange={(e) => setCadence(e.target.value as ReportSettings['cadence'])}>
            {CADENCES.map((c) => (
              <option key={c} value={c}>
                {copy.delivery.cadence[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="ag-check">
          <input type="checkbox" checked={established} onChange={(e) => setEstablished(e.target.checked)} />
          <span>{copy.delivery.establishedLabel}</span>
        </label>
        <label className="ag-check">
          <input type="checkbox" checked={lookalike ?? false} aria-disabled={lookalike === null || undefined} onChange={(e) => lookalike !== null && setLookalike(e.target.checked)} />
          <span>{copy.delivery.lookalikeLabel}</span>
        </label>
        <button className="ag-btn ag-btn--primary" type="submit" aria-disabled={busy || undefined}>
          {busy ? copy.delivery.saving : copy.delivery.save}
        </button>
        {status ? (
          <span className={`ag-status ${status.kind === 'ok' ? 'ag-status--ok' : 'ag-status--bad'}`} role={status.kind === 'ok' ? 'status' : 'alert'}>
            {status.text}
          </span>
        ) : null}
      </form>
      <p className="ag-note">{copy.delivery.countsOnly}</p>
      {changes.length > 0 ? (
        <ChangeLog title={copy.delivery.changesTitle} lang="en" lines={changes.map((l) => ({ ...l, sentence: lookalikeChangeSentence(l, 'en') }))} />
      ) : null}
    </section>
  );
}
