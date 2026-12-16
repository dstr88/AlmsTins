import { publisherText } from '@/lib/verifyPublicCard';
import type { WalletLabelView } from '@/lib/verifyLabels';
import { verifyLabelsCopy, type VerifyLabelsLang } from '@/i18n/verifyLabels';
import { VerifyLabelBadge } from './VerifyLabelBadge';
import { WalletDates } from './WalletDates';
import './verifyLabels.css';

/**
 * The Verify answer for one checked wallet address: the label, who listed it, what the label means,
 * what to do with it, and its dates. The wallet checker, the public scanner and the public Verify
 * page show this same card. walletLabelView (src/lib/verifyLabels.ts) decides what it may say:
 * never a name an account typed, and no name at all on Claimed, Disputed or No record.
 *
 * When the safety check flagged the address the caller puts the warning first, and this card is
 * gray with no mark.
 */
export function WalletLabelCard({ view, lang = 'en' }: { view: WalletLabelView; lang?: VerifyLabelsLang }) {
  const t = verifyLabelsCopy[lang];
  const { label, afterSafety } = view;
  const publisher = publisherText(view.publisher, t);
  return (
    <div className={`vl-card ${afterSafety ? 'vl-card--neutral' : `vl-card--${label}`}`}>
      <VerifyLabelBadge label={label} lang={lang} neutral={afterSafety} />
      {publisher && <p className="vl-card__who">{publisher}</p>}
      <p className="vl-card__text">{t.meanings[label]}</p>
      {afterSafety && <p className="vl-card__note">{t.flaggedNote}</p>}
      <p className="vl-card__text">{t.advice[label]}</p>
      <WalletDates
        label={label} claimedSince={view.claimedSince} lastTestedAt={view.lastTestedAt} website={view.website} lang={lang}
      />
    </div>
  );
}
