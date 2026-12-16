import type { VerifyDashboardLocale } from '../../i18n/dashboard/verify';
import { fillTemplate } from '@/lib/verifyPublicCard';
import { verifyLabelsCopy } from '../../i18n/verifyLabels';
import type { ProveGuide as Guide, ProveStepState } from '@/lib/verifyFirstRun';
import './ProveGuide.css';

/**
 * What the dashboard shows right after an account registers its first destination (Verify first
 * run, Part C). src/lib/verifyFirstRun.ts (proveGuideFor) decides what there is to say.
 *
 * A wallet address: the two proving steps, numbered, each with one line on what it costs and what
 * it earns. Step 1, the satoshi test, earns Claimed on its own; step 2, a file on the owner's
 * website, earns Listed on its own; whichever comes second earns Verified. A note says so while
 * neither is done. Each button opens that proof on the address's own row (`onStart`); the guide
 * runs no proof of its own.
 *
 * A payment link or QR: it has no proving step of its own. The guide says what the account can do
 * with it now and what a payer sees until the account has proven a domain.
 *
 * Presentation only: the words are the dashboard locale's (the labels are verifyLabels.ts's), the look is ProveGuide.css, the buttons are the dashboard's (VerifyDashboard.css).
 */
export type ProveMethod = 'selfsend' | 'domain';

function Step({ n, state, title, body, cost, earns, button, doneWord, onStart }: {
  n: number; state: ProveStepState; title: string; body: string; cost: string; earns: string;
  button: string; doneWord: string; onStart: () => void;
}) {
  return (
    <li className={`vpg__step vpg__step--${state}`}>
      <div className="vpg__head">
        <span className="vpg__num" aria-hidden="true">{state === 'done' ? '✓' : n}</span>
        <h2 className="vpg__name">{title}</h2>
        {state === 'done' && <span className="vpg__done">{doneWord}</span>}
      </div>
      <p className="vpg__body">{body}</p>
      <p className="vpg__terms">
        <span className="vpg__cost">{cost}</span>
        <span className="vpg__earns">{earns}</span>
      </p>
      {state !== 'done' && (
        <button
          type="button"
          className={state === 'next' ? 'vd-prove__verify vpg__btn' : 'vd-prove__get vpg__btn'}
          onClick={onStart}
        >
          {button}
        </button>
      )}
    </li>
  );
}

export function ProveGuide({ t, guide, rail, onStart }: {
  t: VerifyDashboardLocale;
  guide: Guide;
  /** The registered destination's rail: 'url' is a payment link, any other QR rail a code. */
  rail: string;
  onStart: (method: ProveMethod) => void;
}) {
  if (guide.kind === 'qr') {
    return (
      <section className="vpg vpg--qr" aria-labelledby="vpg-title">
        <h1 id="vpg-title" className="vpg__title">{rail === 'url' ? t.guideQrTitleLink : t.guideQrTitleCode}</h1>
        <p className="vpg__body">{fillTemplate(t.guideQrNow, { tool: t.verifyTitle })}</p>
        <p className="vpg__body">{fillTemplate(t.guideQrPayer, { prove: t.proveBtn, domain: t.proveMethodDomain })}</p>
      </section>
    );
  }
  const labels = verifyLabelsCopy[t.lang].names;
  return (
    <section className="vpg" aria-labelledby="vpg-title">
      <h1 id="vpg-title" className="vpg__title">{t.guideAddressTitle}</h1>
      <ol className="vpg__steps">
        <Step
          n={1} state={guide.claim} title={t.guideClaimTitle} body={t.guideClaimBody}
          cost={t.guideClaimCost} earns={fillTemplate(t.guideClaimEarns, { status: guide.list === 'done' ? labels.verified : labels.claimed })}
          button={t.guideClaimBtn} doneWord={t.guideStepDone} onStart={() => onStart('selfsend')}
        />
        <Step
          n={2} state={guide.list} title={t.guideListTitle} body={t.guideListBody}
          cost={t.guideListCost} earns={fillTemplate(t.guideListEarns, { status: guide.claim === 'done' ? labels.verified : labels.listed })}
          button={t.guideListBtn} doneWord={t.guideStepDone} onStart={() => onStart('domain')}
        />
      </ol>
      {guide.claim !== 'done' && guide.list !== 'done' && (
        <p className="vpg__note">
          {fillTemplate(t.guideOrderNote, { claimed: labels.claimed, listed: labels.listed, verified: labels.verified })}
        </p>
      )}
    </section>
  );
}
