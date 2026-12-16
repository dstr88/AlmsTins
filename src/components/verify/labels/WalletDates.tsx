import { fillTemplate } from '@/lib/verifyPublicCard';
import { verifyLabelsCopy, type VerifyLabelsLang } from '@/i18n/verifyLabels';
import type { VerifyLabel } from '@/lib/verifyLabels';
import './verifyLabels.css';

/** The day of a stored 'YYYY-MM-DD HH:MM:SS' stamp. */
const day = (stamp: string): string => stamp.slice(0, 10);

/**
 * The dates behind a wallet's label, for a payer's card and for the owner's row: since when it has
 * been claimed, when it was last tested, and since when the website has listed it. A date nobody
 * holds is left out, never guessed; on a Listed wallet the test date's place says it was not tested.
 */
export function WalletDates({ label, claimedSince, lastTestedAt, website, lang = 'en', className = '' }: {
  label: VerifyLabel;
  claimedSince: string | null;
  lastTestedAt: string | null;
  website: { domain: string; since: string | null } | null;
  lang?: VerifyLabelsLang;
  className?: string;
}) {
  const t = verifyLabelsCopy[lang];
  const dated = (key: string, template: string, stamp: string | null | undefined, slots: Record<string, string> = {}) =>
    (stamp ? [{ key, template: fillTemplate(template, slots), date: day(stamp) }] : []);
  const lines = [
    ...dated('claimed', t.claimedSince, claimedSince),
    ...(label === 'listed' ? [{ key: 'tested', template: t.notTested, date: '' }] : dated('tested', t.lastTested, lastTestedAt)),
    ...dated('website', t.onWebsiteSince, website?.since, { domain: website?.domain ?? '' }),
  ];
  if (!lines.length) return null;
  return (
    <ul className={`vl-dates${className ? ` ${className}` : ''}`}>
      {lines.map(({ key, template, date }) => {
        const [before, after] = template.split('{date}');
        return <li key={key}>{before}{date && <span className="vl-dates__day">{date}</span>}{after}</li>;
      })}
    </ul>
  );
}
