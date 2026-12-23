import type { VerifyDashboardLocale } from '../../i18n/dashboard/verify';
import { VerifySteps } from './VerifySteps';
import './VerifyFirstRun.css';

/**
 * The three Verify steps on the dashboard, above the first-run card and above the proving guide.
 * The steps themselves are VerifySteps.tsx, shared with the Verify business page.
 */
export type FirstRunStep = 'register' | 'prove' | 'share';

export function FirstRunSteps({ t, current }: { t: VerifyDashboardLocale; current: FirstRunStep }) {
  return <VerifySteps t={t} current={current} place="dashboard" />;
}
