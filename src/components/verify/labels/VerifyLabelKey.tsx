import { VERIFY_LABELS } from '@/lib/verifyLabels';
import { verifyLabelsCopy, type VerifyLabelsLang } from '@/i18n/verifyLabels';
import { VerifyLabelBadge } from './VerifyLabelBadge';
import './verifyLabels.css';

/**
 * "What the labels mean": the one key, wherever a wallet label is shown (the wallet checker, the
 * public scanner, the Verify dashboard, Agentics and its guide). The words are
 * src/i18n/verifyLabels.ts. `owner` is the dashboard's version: Claimed speaks to the owner.
 * `folded` shows the title alone until it is opened, where the key sits above other results.
 * It has no state, so an Astro page can render it without loading any script.
 */
export function VerifyLabelKey({ lang = 'en', owner = false, folded = false }: {
  lang?: VerifyLabelsLang; owner?: boolean; folded?: boolean;
}) {
  const copy = verifyLabelsCopy[lang];
  const body = (
    <>
      <dl className="vl-key__list">
        {VERIFY_LABELS.map((label) => (
          <div className="vl-key__row" key={label}>
            <dt><VerifyLabelBadge label={label} lang={lang} /></dt>
            <dd>{owner && label === 'claimed' ? copy.claimedOwner : copy.meanings[label]}</dd>
          </div>
        ))}
      </dl>
      {copy.foot.map((line) => <p className="vl-key__foot" key={line}>{line}</p>)}
    </>
  );
  if (folded) {
    return (
      <details className="vl-key">
        <summary className="vl-key__title">{copy.keyTitle}</summary>
        {body}
      </details>
    );
  }
  return (
    <section className="vl-key" aria-label={copy.keyTitle}>
      <p className="vl-key__title">{copy.keyTitle}</p>
      {body}
    </section>
  );
}
