/** How each part of Almstins words the email about its changed settings. A new area adds its line here. */
import { renderWatchChange, VERIFY_WATCH_CHANGE_TEMPLATE_VERSION, type WatchChange } from '@/i18n/emails/verifyWatch';
import { LOOKALIKE_CHANGE_TEMPLATE_VERSION, renderLookalikeChange } from '@/i18n/emails/lookalikeAlert';
import type { Lang } from '@/lib/i18n/locale';
import type { ChangeArea, LogLine } from './store';

export interface ChangeEmail {
	/** Every language the area's own emails have; an English-only area answers in English. */
	render: (a: { lines: readonly LogLine[]; by: string | null; when: string; appBase: string }, lang: Lang) => { subject: string; text: string };
	version: string;
}

export const CHANGE_EMAILS: Record<ChangeArea, ChangeEmail> = {
	verify_watch: { render: (a, lang) => renderWatchChange({ ...a, lines: a.lines as LogLine<WatchChange>[] }, lang), version: VERIFY_WATCH_CHANGE_TEMPLATE_VERSION },
	book_lookalikes: { render: (a, lang) => renderLookalikeChange('book', a, lang), version: LOOKALIKE_CHANGE_TEMPLATE_VERSION },
	agent_lookalikes: { render: (a, lang) => renderLookalikeChange('agents', a, lang), version: LOOKALIKE_CHANGE_TEMPLATE_VERSION },
};
