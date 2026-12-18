/**
 * Who changed a setting that can quiet an alert, and when: the account's own record
 * (src/lib/settingChanges/), newest first. The caller words each line, with the same sentence the
 * email about it used.
 */
import { getChangeLog } from '@/i18n/components/changeLog';
import type { Lang } from '@/lib/i18n/locale';
import { utcTime } from './utcTime';
import './ChangeLog.css';

export interface ChangeLogLine { id: string; at: string; email: string | null; sentence: string }

export function ChangeLog({ title, lines, lang, heading: Heading = 'h3' }: { title: string; lines: readonly ChangeLogLine[]; lang: Lang; heading?: 'h2' | 'h3' }) {
  const t = getChangeLog(lang);
  return (
    <div className="chg-log">
      <Heading className="chg-log__title">{title}</Heading>
      {lines.length === 0 ? <p className="chg-log__by">{t.empty}</p> : (
        <ul className="chg-log__list">
          {lines.map((l) => (
            <li key={l.id}>
              <span className="chg-log__what">{l.sentence}</span>
              <span className="chg-log__by">{t.by(l.email, utcTime(l.at, lang))}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
