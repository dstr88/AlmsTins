import { useState } from 'react';
import { fillCopy } from '@/i18n/verifyWebsite';
import type { SetupView } from '@/lib/websiteGuard/server/views';
import { ControlWalletTest } from './ControlWalletTest';
import { GuardStep } from './GuardStep';
import { SecondEmail } from './SecondEmail';
import { chainName, type GuardProps } from './guardClient';

/** The control wallet and the two addresses this account names for a website: steps 1 and 2. */
export function SetupSteps({ t, d, act, setup, mainEmail }: GuardProps & { setup: SetupView; mainEmail: string | null }) {
  const [again, setAgain] = useState<1 | 2 | null>(null);
  const [second, setSecond] = useState(false);
  const { website } = setup;
  const props = { t, d, act };

  const wallet = (slot: 1 | 2) => {
    const saved = setup.wallets.find((w) => w.slot === slot);
    const test = setup.tests.find((x) => x.slot === slot);
    // While another wallet is being named the saved one stays, until the new one passes.
    const other = test && !test.passed;
    if (saved && again !== slot && !other) {
      return (
        <p className="vwg__body vwg__body--done">
          {fillCopy(t.walletShown, { wallet: saved.address ?? '', chain: chainName(saved.rail) })}{' '}
          <button type="button" className="vwg__link" onClick={() => setAgain(slot)}>{t.otherWallet}</button>
        </p>
      );
    }
    return (
      <ControlWalletTest {...props} website={website} place={{ website, purpose: 'setup', slot }} intro={t.testIntro}
        test={again === slot && !other ? undefined : test} wrong={test?.passed && !saved ? t.errors.same_wallet : null} onPassed={() => setAgain(null)} />
    );
  };
  const first = setup.wallets.some((w) => w.slot === 1);
  const two = second || setup.wallets.some((w) => w.slot === 2) || setup.tests.some((x) => x.slot === 2);

  return (
    <>
      <GuardStep n={1} title={t.walletTitle} done={first}>
        {!first && <p className="vwg__body">{t.walletBody}</p>}
        {wallet(1)}
        <p className="vwg__body vwg__body--strong">{t.phrase}</p>
        {first && (two ? wallet(2) : (
          <p className="vwg__body">
            <button type="button" className="vwg__link" onClick={() => setSecond(true)}>{t.secondWallet}</button>{' '}
            <span className="vwg__hint">{t.secondWalletHint}</span>
          </p>
        ))}
      </GuardStep>
      <GuardStep n={2} title={t.emailTitle} done={setup.mainEmailOk && setup.secondEmail?.state === 'accepted'}>
        <p className="vwg__body">{fillCopy(t.emailBody, { site: website })}</p>
        <p className={`vwg__body${setup.mainEmailOk ? '' : ' vwg__body--strong'}`}>
          {mainEmail ? fillCopy(setup.mainEmailOk ? t.firstEmail : t.firstEmailAtSite, { email: mainEmail, site: website }) : t.noFirstEmail}
        </p>
        {setup.mainEmailOk && <SecondEmail {...props} website={website} place={{ website }} current={setup.secondEmail} />}
      </GuardStep>
    </>
  );
}
