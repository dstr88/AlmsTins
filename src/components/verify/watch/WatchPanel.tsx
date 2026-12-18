/**
 * One destination's page: which page is watched, how often, and what the last read found. A new page
 * is read by the server before it is saved, and the reason it was refused is shown here.
 */
import { useId, useState, type FormEvent } from 'react';
import { getVerifyPageWatch, type VerifyPageWatchLocale } from '@/i18n/dashboard/verifyPageWatch';
import type { Lang } from '@/lib/i18n/locale';
import { formatDateTime } from '@/lib/format';
import { needsPaidPlan, WATCH_EVERY_DEFAULT, WATCH_EVERY_MINUTES } from '@/lib/pageWatching/rules';
import type { WatchPageView } from '@/lib/pageWatching/server/view';
import type { PageWatch, WatchAnswer } from './usePageWatch';
import './PageWatch.css';

/** A stored UTC time ("2026-12-18 14:05:00" or ISO) as the reader's language writes it, in UTC. */
export function utcTime(value: string | null, lang: Lang): string {
  if (!value) return '';
  const iso = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  return `${formatDateTime(iso, lang, { timeZone: 'UTC' })} UTC`;
}

/** What the last read found, in words. Text taken from the page is shown as text and never linked. */
export function WatchStatus({ page, t, lang }: { page: WatchPageView; t: VerifyPageWatchLocale; lang: Lang }) {
  if (!page.problem) return page.checkedAt ? <p className="vpw__status vpw__status--right">{t.right(utcTime(page.checkedAt, lang))}</p> : null;
  return (
    <div className="vpw__status vpw__status--problem" role="status">
      <p>{t.problem[page.problem](utcTime(page.problemSince, lang))}</p>
      {!page.confirmed && <p>{t.reading2}</p>}
      {page.problem === 'changed' && page.found.length > 0 && <Found title={t.foundTitle} values={page.found} />}
    </div>
  );
}

function Found({ title, values }: { title: string; values: readonly string[] }) {
  return (
    <>
      {title && <p>{title}</p>}
      <ul className="vpw__found">{values.map((v) => <li key={v}><code>{v}</code></li>)}</ul>
    </>
  );
}

export function WatchPanel({ id, kind, lang, watch }: { id: string; kind: 'address' | 'qr'; lang: Lang; watch: PageWatch }) {
  const t = getVerifyPageWatch(lang);
  const ids = useId();
  const page = watch.view?.pages.find((p) => p.destinationId === id) ?? null;
  const [url, setUrl] = useState(page?.url ?? '');
  const [every, setEvery] = useState(page?.everyMinutes ?? WATCH_EVERY_DEFAULT);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState<Extract<WatchAnswer, { ok: false }> | null>(null);
  const paid = watch.view?.paid ?? false;
  const unchanged = page !== null && page.url === url.trim() && page.everyMinutes === every;

  async function run(action: () => Promise<WatchAnswer>) {
    setBusy(true);
    setRefused(null);
    const answer = await action();
    if (!answer.ok) setRefused(answer);
    setAsking(false);
    setBusy(false);
    return answer.ok;
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void run(() => watch.save(id, url.trim(), every)); };
  const stop = async () => { if (await run(() => watch.stop(id))) { setUrl(''); setEvery(WATCH_EVERY_DEFAULT); } };

  return (
    <form className="vpw" onSubmit={submit}>
      {page ? <WatchStatus page={page} t={t} lang={lang} /> : (
        <ol className="vpw__steps"><li>{t.stepMark}</li><li>{t.stepPage}</li></ol>
      )}
      <div className="vpw__fields">
        <label className="vpw__field vpw__field--wide" htmlFor={`${ids}-url`}>{t.urlLabel}
          <input id={`${ids}-url`} className="vpw__input" type="url" inputMode="url" value={url} disabled={busy} maxLength={512}
            placeholder={t.urlPlaceholder} spellCheck={false} autoComplete="off" onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label className="vpw__field" htmlFor={`${ids}-every`}>{t.everyLabel}
          <select id={`${ids}-every`} className="vpw__input" value={every} disabled={busy} onChange={(e) => setEvery(Number(e.target.value))}>
            {WATCH_EVERY_MINUTES.map((m) => (
              <option key={m} value={m} disabled={needsPaidPlan(m) && !paid && m !== page?.everyMinutes}>{t.every[String(m) as keyof typeof t.every]}</option>
            ))}
          </select>
        </label>
      </div>
      {!paid && <p className="vpw__note">{t.paidOnly}</p>}
      <div className="vpw__actions">
        <button className="vd-add__btn" type="submit" disabled={busy || !url.trim() || unchanged}>{busy ? t.reading : page ? t.save : t.start}</button>
        {page && <button className="vd-row__prove" type="button" disabled={busy} onClick={() => void run(() => watch.checkNow(id))}>{t.checkNow}</button>}
        {page && !asking && <button className="vd-row__prove" type="button" disabled={busy} onClick={() => setAsking(true)}>{t.stop}</button>}
      </div>
      {page && asking && (
        <div className="vpw__ask" role="alert">
          <p>{t.stopAsk}</p>
          <div className="vpw__actions">
            <button className="vd-row__prove" type="button" disabled={busy} onClick={() => setAsking(false)}>{t.keep}</button>
            <button className="vpw__off" type="button" disabled={busy} onClick={() => void stop()}>{t.stopYes}</button>
          </div>
        </div>
      )}
      {refused && (
        <div className="vpw__status vpw__status--problem" role="alert">
          <p>{t.error[refused.error]}</p>
          {refused.found.length > 0 && <Found title="" values={refused.found} />}
        </div>
      )}
      <details className="vpw__limits">
        <summary>{t.limitsTitle}</summary>
        <ul>{t.limits.map((l) => <li key={l}>{l}</li>)}</ul>
      </details>
      {kind === 'qr' && <p className="vpw__note">{t.linkNote}</p>}
    </form>
  );
}
