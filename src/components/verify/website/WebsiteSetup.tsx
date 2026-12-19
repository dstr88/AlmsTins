import { useState } from 'react';
import { fillCopy } from '@/i18n/verifyWebsite';
import type { SetupView } from '@/lib/websiteGuard/server/views';
import { ChangeSteps } from './ChangeSteps';
import { GuardStep } from './GuardStep';
import { SetupSteps } from './SetupSteps';
import { SiteCode } from './SiteCode';
import { errorText, type GuardProps } from './guardClient';

/** A website somebody else has: what that means, and the way to ask for it. */
export function WebsiteTaken({ t, act, website }: GuardProps & { website: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function ask() {
    setBusy(true); setError(null);
    const reply = await act({ action: 'change', website, kind: 'move' }).catch(() => null);
    setBusy(false);
    if (!reply?.ok) setError(errorText(t, reply?.error, website));
  }
  return (
    <>
      <p className="vwg__body">{t.takenBody}</p>
      <button type="button" className="vwg__btn" onClick={ask} disabled={busy}>{busy ? t.working : t.takenMove}</button>
      {error && <p className="vwg__failed" role="alert">{error}</p>}
    </>
  );
}

/** A website this account is setting up, or asking for. */
export function WebsiteSetup({ t, d, act, setup, mainEmail, onProven }: GuardProps & { setup: SetupView; mainEmail: string | null; onProven: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { website, change } = setup;
  const props = { t, d, act };
  const own = <SetupSteps {...props} setup={setup} mainEmail={mainEmail} />;
  const title = change ? t.changeTitle.move : setup.taken ? t.takenTitle : t.setupTitle;

  async function check() {
    setBusy(true); setError(null);
    const reply = await act({ action: 'check', website }).catch(() => null);
    setBusy(false);
    if (reply?.ok) onProven(); else setError(errorText(t, reply?.error, website));
  }
  return (
    <section className="vwg" id={`website-${website}`}>
      <h3 className="vwg__title">{fillCopy(title, { site: website })}</h3>
      {change ? (
        <ChangeSteps {...props} website={website} change={change} code={setup.code} first={own} />
      ) : setup.taken ? (
        <WebsiteTaken {...props} website={website} />
      ) : (
        <>
          <p className="vwg__body">{fillCopy(setup.shown ? t.setupBodyShown : t.setupBody, { site: website })}</p>
          <ol className="vwg__steps">
            {own}
            <GuardStep n={3} title={t.codeTitle} done={false}>
              {setup.code && <SiteCode t={t} website={website} code={setup.code} />}
              <button type="button" className="vwg__btn vwg__btn--main" onClick={check} disabled={busy || !setup.ready}>{busy ? t.working : t.checkSite}</button>
              {error && <p className="vwg__failed" role="alert">{error}</p>}
            </GuardStep>
          </ol>
        </>
      )}
      {!change && !setup.shown && <button type="button" className="vwg__link" onClick={() => void act({ action: 'forget', website }).catch(() => null)}>{t.forget}</button>}
    </section>
  );
}
