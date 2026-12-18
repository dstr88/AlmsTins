/**
 * Page watching for the whole account: every mark in one copy, the three emails, and the record of
 * who changed what. Turning off "The address was changed" asks first.
 */
import { useState } from 'react';
import { CopyButton } from '@/components/ui/CopyButton';
import { getVerifyPageWatch } from '@/i18n/dashboard/verifyPageWatch';
import { changeSentence, switchNames } from '@/i18n/emails/verifyWatch';
import type { Lang } from '@/lib/i18n/locale';
import { WATCH_SWITCHES, type WatchSwitch } from '@/lib/pageWatching/rules';
import { markOf, type Markable } from './markOf';
import type { OpenWatchView, PageWatch } from './usePageWatch';
import { utcTime } from './WatchPanel';
import './PageWatch.css';

/** For a given state: no requests and no state of its own. */
export function WatchSettingsView({ view, items, lang, busy, failed, asking, onToggle, onAnswer }: {
  view: OpenWatchView; items: readonly Markable[]; lang: Lang; busy: boolean; failed: boolean;
  /** The question before "The address was changed" is turned off is showing. */
  asking: boolean;
  onToggle: (which: WatchSwitch, on: boolean) => void;
  onAnswer: (turnOff: boolean) => void;
}) {
  const t = getVerifyPageWatch(lang);
  const names = switchNames(lang);
  const marks = items.map(markOf).filter((m): m is string => m !== null);
  return (
    <section className="vpw-set" aria-labelledby="vpw-set-title">
      <h2 id="vpw-set-title" className="vpw-set__title">{t.title}</h2>
      <p className="vpw-set__text">{t.intro}</p>
      {marks.length > 1 && (
        <div className="vpw__actions">
          <CopyButton className="vd-row__prove" value={marks.join('\n')} kind="value" label={t.copyAll} lang={lang}
            words={{ idle: t.copyAll, copied: t.copied, failed: t.copyFailed }} />
          <span className="vpw__note">{t.copyAllHint}</span>
        </div>
      )}

      <h3 className="vpw-set__subtitle">{t.emailsTitle}</h3>
      <ul className="vpw-set__switches">
        {WATCH_SWITCHES.map((s) => (
          <li key={s}>
            <label className="vpw-set__switch">
              <input type="checkbox" role="switch" checked={view.switches[s]} disabled={busy} onChange={(e) => onToggle(s, e.target.checked)} />
              <span><strong>{names[s]}</strong><span className="vpw__note">{t.switchHelp[s]}</span></span>
            </label>
            {s === 'changed' && asking && (
              <div className="vpw__ask" role="alert">
                <p>{t.offAsk}</p>
                <div className="vpw__actions">
                  <button type="button" className="vd-row__prove" disabled={busy} onClick={() => onAnswer(false)}>{t.offNo}</button>
                  <button type="button" className="vpw__off" disabled={busy} onClick={() => onAnswer(true)}>{t.offYes}</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {failed && <p className="vpw__status vpw__status--problem" role="alert">{t.error.failed}</p>}
      <p className="vpw__note">{t.emailsNote}</p>

      <h3 className="vpw-set__subtitle">{t.logTitle}</h3>
      {view.log.length === 0 ? <p className="vpw__note">{t.logEmpty}</p> : (
        <ul className="vpw-set__log">
          {view.log.map((l) => (
            <li key={l.id}>
              <span className="vpw-set__what">{changeSentence(l, lang)}</span>
              <span className="vpw__note">{t.logBy(l.email, utcTime(l.at, lang))}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function WatchSettings({ watch, items, lang }: { watch: PageWatch; items: readonly Markable[]; lang: Lang }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  if (!watch.view) return null;

  async function set(which: WatchSwitch, on: boolean) {
    setBusy(true);
    const answer = await watch.setSwitches({ [which]: on });
    setFailed(!answer.ok);
    setAsking(false);
    setBusy(false);
  }
  return (
    <WatchSettingsView view={watch.view} items={items} lang={lang} busy={busy} failed={failed} asking={asking}
      onToggle={(which, on) => (which === 'changed' && !on ? setAsking(true) : void set(which, on))}
      onAnswer={(off) => (off ? void set('changed', false) : setAsking(false))} />
  );
}
