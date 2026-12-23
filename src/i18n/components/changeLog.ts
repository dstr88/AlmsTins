// The list of changed settings under a switch (EN · ES · FR). Component: src/components/settingChanges/ChangeLog.tsx.
import type { Lang } from '@/lib/i18n/locale';

export interface ChangeLogLocale {
	empty: string;
	by: (email: string | null, time: string) => string;
}

const MAP: Record<Lang, ChangeLogLocale> = {
	en: { empty: 'No changes yet.', by: (by, time) => `${time}, by ${by ?? 'a sign-in we could not name'}` },
	es: { empty: 'Todavía no hay cambios.', by: (by, time) => `${time}, por ${by ?? 'una cuenta que no pudimos identificar'}` },
	fr: { empty: 'Aucune modification pour le moment.', by: (by, time) => `${time}, par ${by ?? 'un compte que nous n’avons pas pu nommer'}` },
};
export const getChangeLog = (lang: Lang): ChangeLogLocale => MAP[lang] ?? MAP.en;
