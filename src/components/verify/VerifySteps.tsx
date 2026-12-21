import type { VerifyDashboardLocale } from '../../i18n/dashboard/verify';
import { verifyStepHref, type VerifyStep, type VerifyStepPlace } from '../../lib/verifyStepLinks';
import './VerifySteps.css';

/**
 * The three steps of Almstins Verify: register, prove, share. One component, shown in three
 * places: the Verify dashboard (first run and the proving guide, through FirstRunSteps.tsx), and
 * the Verify business page above "How a business proves its addresses" and "What a payer sees".
 * Presentation only: the words are the dashboard locale's, the look is VerifySteps.css.
 *
 * Every step is a link (verifyStepLinks.ts). The step at `current` is highlighted. On the
 * dashboard the steps before it read as done, for the account's own progress; on the business
 * page nothing is marked done, because the visitor has not done anything yet, and the highlight
 * only says which section this is.
 */
export function VerifySteps({ t, current, place = 'dashboard' }: { t: VerifyDashboardLocale; current: VerifyStep; place?: VerifyStepPlace }) {
  const steps: { id: VerifyStep; title: string; body: string }[] = [
    { id: 'register', title: t.firstStepRegister, body: t.firstStepRegisterBody },
    { id: 'prove', title: t.firstStepProve, body: t.firstStepProveBody },
    { id: 'share', title: t.firstStepShare, body: t.firstStepShareBody },
  ];
  const at = steps.findIndex((s) => s.id === current);
  const progress = place === 'dashboard';
  return (
    <ol className={`vfr-steps vfr-steps--${place}`} aria-label={t.firstStepsAria}>
      {steps.map((s, i) => {
        const state = i === at ? 'current' : progress && i < at ? 'done' : 'ahead';
        const ariaCurrent = state !== 'current' ? undefined : progress ? 'step' : 'location';
        return (
          <li key={s.id} className={`vfr-steps__step vfr-steps__step--${state}`} aria-current={ariaCurrent}>
            <a className="vfr-steps__link" href={verifyStepHref(s.id, current, t.lang, place)}>
              <span className="vfr-steps__num" aria-hidden="true">{state === 'done' ? '✓' : i + 1}</span>
              <span className="vfr-steps__text">
                <span className="vfr-steps__title">
                  {s.title}
                  {state === 'done' && <span className="vfr-sr"> ({t.guideStepDone})</span>}
                </span>
                <span className="vfr-steps__body">{s.body}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ol>
  );
}

export default VerifySteps;
