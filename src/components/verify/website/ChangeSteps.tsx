import { useState, type ReactNode } from 'react';
import { fillCopy } from '@/i18n/verifyWebsite';
import type { ChangeView } from '@/lib/websiteGuard/server/views';
import { ControlWalletTest } from './ControlWalletTest';
import { GuardStep } from './GuardStep';
import { SecondEmail } from './SecondEmail';
import { SiteCode } from './SiteCode';
import { dayOf, errorText, type GuardProps } from './guardClient';

/** Showing the wallets that control a website now: for a request, or to stop one. */
export function CurrentWallets({ t, d, act, website, changeId, purpose, tests, needed }: GuardProps & {
  website: string; changeId: string; purpose: 'current' | 'cancel'; tests: ChangeView['tests']; needed: number | null;
}) {
  // How many there are is told once one was shown.
  const slots: (1 | 2)[] = needed === 2 ? [1, 2] : [1];
  return (
    <>
      <p className="vwg__body vwg__body--strong">{t.onlyHere}</p>
      {slots.map((slot) => {
        const test = tests.find((x) => x.purpose === purpose && x.slot === slot);
        if (test?.matches) return null;
        return (
          <ControlWalletTest key={slot} t={t} d={d} act={act} website={website} place={{ changeId, purpose, slot }} test={test}
            intro={t.testIntroCurrent} wrong={test?.passed ? errorText(t, 'not_control_wallet', website) : null} />
        );
      })}
    </>
  );
}

/** The steps of one open request, and what happens once they are done. `first`: steps that come before. */
export function ChangeSteps({ t, d, act, website, change, code = null, first = null }: GuardProps & {
  website: string; change: ChangeView; code?: string | null; first?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const props = { t, d, act };
  const missing = (s: ChangeView['missing'][number]) => change.missing.includes(s);
  const leaves = change.kind === 'move' || change.kind === 'release';
  const base = first ? 2 : 0;

  async function press(body: Record<string, unknown>) {
    setBusy(true); setError(null);
    const reply = await act(body).catch(() => null);
    setBusy(false);
    if (!reply?.ok) setError(errorText(t, reply?.error, website));
  }
  const failed = error && <p className="vwg__failed" role="alert">{error}</p>;

  if (change.state === 'waiting') {
    return (
      <>
        <p className="vwg__body vwg__body--done" role="status">{change.endsAt ? fillCopy(t.waitsUntil, { date: dayOf(change.endsAt, t) }) : t.waitsForEmail}</p>
        {change.kind === 'move' ? (
          <button type="button" className="vwg__btn" disabled={busy} onClick={() => press({ action: 'drop', changeId: change.id })}>{busy ? t.working : t.drop}</button>
        ) : stopping || change.tests.some((x) => x.purpose === 'cancel') ? (
          <>
            <p className="vwg__body">{t.stopBody}</p>
            <CurrentWallets {...props} website={website} changeId={change.id} purpose="cancel" tests={change.tests} needed={change.needed} />
          </>
        ) : (
          <button type="button" className="vwg__btn" onClick={() => setStopping(true)}>{t.stop}</button>
        )}
        {failed}
      </>
    );
  }
  return (
    <>
      <p className="vwg__body">{t.changeBody}</p>
      <ol className="vwg__steps">
        {first}
        <GuardStep n={base + 1} title={t.showWalletTitle} done={!missing('wallets')}>
          {missing('wallets') ? (
            <>
              <p className="vwg__body">{fillCopy(t.showWalletBody, { site: website })}</p>
              {change.needed !== null && <p className="vwg__body">{fillCopy(t.walletsShown, { shown: String(change.shown), needed: String(change.needed) })}</p>}
              <CurrentWallets {...props} website={website} changeId={change.id} purpose="current" tests={change.tests} needed={change.needed} />
            </>
          ) : <p className="vwg__body vwg__body--done">{t.walletsDone}</p>}
        </GuardStep>
        {change.kind === 'wallet' && (
          <GuardStep n={base + 2} title={t.newWalletTitle} done={!missing('new_value')}>
            {missing('new_value') ? (
              <ControlWalletTest {...props} website={website} place={{ changeId: change.id, purpose: 'new', slot: change.slot }} intro={t.testIntro}
                test={change.tests.find((x) => x.purpose === 'new')}
                wrong={change.tests.some((x) => x.purpose === 'new' && x.passed) ? t.errors.same_wallet : null} />
            ) : <p className="vwg__body vwg__body--done">✓ {change.newWallet?.address}</p>}
            <p className="vwg__body vwg__body--strong">{t.phrase}</p>
          </GuardStep>
        )}
        {change.kind === 'email' && (
          <GuardStep n={base + 2} title={t.newEmailTitle} done={!missing('new_value')}>
            <SecondEmail {...props} website={website} place={{ changeId: change.id }} current={change.newEmail} />
          </GuardStep>
        )}
        {leaves && (
          <GuardStep n={base + 2} title={t.confirmTitle} done={!missing('confirm')}>
            {!missing('confirm') ? <p className="vwg__body vwg__body--done">{t.confirmed}</p> : (
              <>
                <p className="vwg__body">{change.canEmail ? t.confirmBody : t.confirmBodySite}</p>
                {change.emailedAt && <p className="vwg__body" role="status">{t.emailedBoth}</p>}
                {code && <SiteCode t={t} website={website} code={code} />}
                <div className="vwg__actions">
                  {change.canEmail && (
                    <button type="button" className="vwg__btn" disabled={busy || missing('wallets')}
                      onClick={() => press({ action: 'confirmEmail', changeId: change.id })}>{t.emailBoth}</button>
                  )}
                  <button type="button" className="vwg__btn" disabled={busy} onClick={() => press({ action: 'confirmSite', changeId: change.id })}>{t.codeIsThere}</button>
                </div>
              </>
            )}
          </GuardStep>
        )}
      </ol>
      {!change.missing.length && <p className="vwg__body" role="status">{fillCopy(t.allDone, { site: website })}</p>}
      {failed}
      <button type="button" className="vwg__link" disabled={busy} onClick={() => press({ action: 'drop', changeId: change.id })}>{t.drop}</button>
    </>
  );
}
