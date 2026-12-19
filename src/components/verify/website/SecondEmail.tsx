import { useState } from 'react';
import { fillCopy } from '@/i18n/verifyWebsite';
import type { EmailView } from '@/lib/websiteGuard/server/views';
import { errorText, type GuardProps } from './guardClient';

/** Names a website's second address, and shows what it answered. */
export function SecondEmail({ t, act, website, place, current }: GuardProps & {
  website: string; place: Record<string, unknown>; current: EmailView | null;
}) {
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function invite() {
    setBusy(true); setError(null);
    const reply = await act({ action: 'email', ...place, email, lang: t.lang }).catch(() => null);
    setBusy(false);
    if (!reply?.ok) { setError(errorText(t, reply?.error, website)); return; }
    setEditing(false); setEmail('');
  }

  return (
    <>
      {current && (
        <p className={`vwg__body${current.state === 'accepted' ? ' vwg__body--done' : ''}`} role="status">
          {fillCopy(t[current.state], { email: current.email })}
        </p>
      )}
      {current && current.state !== 'declined' && !editing ? (
        <button type="button" className="vwg__link" onClick={() => setEditing(true)}>{t.otherEmail}</button>
      ) : (
        <form className="vwg__form" onSubmit={(e) => { e.preventDefault(); void invite(); }}>
          <label className="vwg__label">
            {t.secondEmailLabel}
            <input className="vwg__input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
            <span className="vwg__hint">{t.secondEmailHint}</span>
          </label>
          <button type="submit" className="vwg__btn" disabled={busy || !email.trim()}>{busy ? t.working : t.invite}</button>
          {error && <p className="vwg__failed" role="alert">{error}</p>}
        </form>
      )}
    </>
  );
}
