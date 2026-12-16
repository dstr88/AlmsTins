import { VERIFY_LABEL_MARKS, type VerifyLabel } from '@/lib/verifyLabels';
import { verifyLabelsCopy, type VerifyLabelsLang } from '@/i18n/verifyLabels';
import './verifyLabels.css';

/**
 * One wallet label: its word and its mark. The word is enough on its own, so the mark is hidden
 * from a screen reader. `neutral` is the gray version with no mark, for a label shown after a
 * safety warning.
 */
export function VerifyLabelBadge({ label, lang = 'en', neutral = false, className = '' }: {
  label: VerifyLabel; lang?: VerifyLabelsLang; neutral?: boolean; className?: string;
}) {
  return (
    <span className={`vl-badge ${neutral ? 'vl-badge--neutral' : `vl-badge--${label}`}${className ? ` ${className}` : ''}`}>
      {verifyLabelsCopy[lang].names[label]}
      {!neutral && <span aria-hidden="true"> {VERIFY_LABEL_MARKS[label]}</span>}
    </span>
  );
}
