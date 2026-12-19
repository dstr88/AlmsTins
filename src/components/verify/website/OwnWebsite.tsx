import { useState } from 'react';
import { fillCopy } from '@/i18n/verifyWebsite';
import type { OwnWebsiteView } from '@/lib/websiteGuard/server/views';
import { ChangeSteps, CurrentWallets } from './ChangeSteps';
import { chainName, dayOf, errorText, type GuardProps } from './guardClient';

/** A website this account has: what controls it, who asks for it, and the ways to change it. */
export function OwnWebsite({ t, d, act, site }: GuardProps & { site: OwnWebsiteView }) {
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { website, incoming, change } = site;
  const props = { t, d, act };
  const second = site.wallets.find((w) => w.slot === 2);

  async function start(kind: 'release' | 'wallet' | 'email', slot: 1 | 2 = 1) {
    setBusy(true); setError(null);
    const reply = await act({ action: 'change', website, kind, slot }).catch(() => null);
    setBusy(false);
    if (!reply?.ok) setError(errorText(t, reply?.error, website));
  }
  return (
    <section className={`vwg${incoming ? ' vwg--alert' : ''}`} id={`website-${website}`}>
      <h3 className="vwg__title">{website}</h3>
      {incoming && (
        <div role="alert">
          <p className="vwg__body vwg__body--strong">
            {fillCopy(incoming.endsAt ? t.incomingTitle : t.incomingTitleSoon, { site: website, date: dayOf(incoming.endsAt, t) })}
          </p>
          <p className="vwg__body">{t.incomingBody}</p>
          {stopping || incoming.tests.length > 0 ? (
            <>
              <p className="vwg__body">{t.stopBody}</p>
              <CurrentWallets {...props} website={website} changeId={incoming.id} purpose="cancel" tests={incoming.tests} needed={incoming.needed} />
            </>
          ) : <button type="button" className="vwg__btn vwg__btn--main" onClick={() => setStopping(true)}>{t.stop}</button>}
        </div>
      )}
      <ul className="vwg__facts">
        <li>{fillCopy(t.since, { date: dayOf(site.since, t) })}</li>
        {site.wallets.map((w) => (
          <li key={w.slot}>{fillCopy(w.slot === 2 ? t.secondControlWallet : t.controlWallet, { wallet: w.address ?? '', chain: chainName(w.rail) })}</li>
        ))}
        {site.secondEmail && <li>{fillCopy(t.secondEmail, { email: site.secondEmail })}</li>}
      </ul>
      {!site.secondEmail && <p className="vwg__body vwg__body--strong">{t.noSecondEmail}</p>}
      {!site.codeSeen && <p className="vwg__body vwg__body--strong">{t.codeGone}</p>}
      {change ? (
        <div className="vwg__change">
          <h4 className="vwg__step-title">{fillCopy(t.changeTitle[change.kind], { site: website })}</h4>
          <ChangeSteps {...props} website={website} change={change} />
        </div>
      ) : !incoming && (
        <div className="vwg__actions">
          <button type="button" className="vwg__btn" disabled={busy} onClick={() => start('wallet', 1)}>{t.changeWallet}</button>
          <button type="button" className="vwg__btn" disabled={busy} onClick={() => start('wallet', 2)}>{second ? t.changeSecondWallet : t.addWallet}</button>
          <button type="button" className="vwg__btn" disabled={busy} onClick={() => start('email')}>{t.changeEmail}</button>
          <button type="button" className="vwg__btn" disabled={busy} onClick={() => start('release')}>{t.release}</button>
        </div>
      )}
      {error && <p className="vwg__failed" role="alert">{error}</p>}
    </section>
  );
}
