/** The switch for the address book's look-alike email, on the Alerts page, with the record of who changed it. On unless it is turned off. */
import { useEffect, useState } from 'react';
import { getLookalikeAlerts, type LookalikeAlertsLocale } from '@/i18n/dashboard/lookalikeAlerts';
import { lookalikeChangeSentence } from '@/i18n/emails/lookalikeAlert';
import { ChangeLog } from '@/components/settingChanges/ChangeLog';
import { getClientLang } from '@/lib/i18n/clientLang';
import type { Lang } from '@/lib/i18n/locale';
import type { LogLine } from '@/lib/settingChanges/server/store';
import './LookalikeAlertSwitch.css';

const URL = '/api/account/lookalike-alerts';
export interface SwitchState { enabled: boolean; log: LogLine[] }

export function LookalikeAlertSwitchView({ t, lang, state, busy, failed, onChange }: {
  t: LookalikeAlertsLocale; lang: Lang; state: SwitchState | null; busy: boolean; failed: boolean; onChange: (on: boolean) => void;
}) {
  return (
    <section className="lka" id="lookalike-emails" aria-labelledby="lookalike-emails-title">
      <h2 id="lookalike-emails-title" className="alerts__section-heading">{t.heading}</h2>
      <p className="lka__text">{t.text}</p>
      <label className="lka__switch">
        <input type="checkbox" role="switch" checked={state?.enabled ?? false} disabled={state === null || busy} onChange={(e) => onChange(e.target.checked)} />
        <span>{t.label}</span>
      </label>
      {failed && <p role="alert" className="lka__failed">{t.failed}</p>}
      {state !== null && state.log.length > 0 && (
        <ChangeLog title={t.logTitle} lang={lang} lines={state.log.map((l) => ({ ...l, sentence: lookalikeChangeSentence(l, lang) }))} />
      )}
    </section>
  );
}

export default function LookalikeAlertSwitch() {
  const lang = getClientLang();
  const [state, setState] = useState<SwitchState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function ask(init?: RequestInit): Promise<boolean> {
    try {
      const res = await fetch(URL, init);
      const data = await res.json();
      if (!res.ok || !data?.ok) return false;
      setState({ enabled: data.enabled === true, log: data.log });
      return true;
    } catch {
      return false;
    }
  }
  useEffect(() => { void ask(); }, []);

  async function change(enabled: boolean) {
    setBusy(true);
    setFailed(!(await ask({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }) })));
    setBusy(false);
  }
  return <LookalikeAlertSwitchView t={getLookalikeAlerts(lang)} lang={lang} state={state} busy={busy} failed={failed} onChange={(on) => void change(on)} />;
}
