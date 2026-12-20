/**
 * What the site checker says next to a website's answer: how old the site is, and the link to the
 * regulators' shared warning list. Used by /wallet-checker (and /es, /fr) and <safety-check>.
 *
 * An older date clears nothing, and neither does a name missing from the regulators' list: the copy
 * says so. Never "safe". Tests: tests/walletChecker/siteFacts.test.ts.
 */
import { registeredAgo, registeredOn, type SiteAge } from '@/lib/siteAge/rules';

export type SiteFactsLang = 'en' | 'es' | 'fr';

export interface SiteFactsCopy {
  /** Slots: {domain}, {date}, {ago}. */
  registered: string;
  newSite: string;
  olderSite: string;
  ageUnknown: string;
  regulatorLink: string;
  /** Slot: {domain}. */
  regulatorNote: string;
  /** VirusTotal's one or two flags. Slots: {n}, {total}. */
  enginesWarning: string;
}

const COPY: Record<SiteFactsLang, SiteFactsCopy> = {
  en: {
    registered: '{domain} was registered on {date} ({ago}).',
    newSite: 'New sites deserve extra care: many scam sites are only months old.',
    olderSite: 'An older name clears nothing, because names get sold and reused.',
    ageUnknown: 'Website age: not available for this site.',
    regulatorLink: 'See if a regulator has warned about this site',
    regulatorNote: 'Financial regulators share their warnings in one public list, run by IOSCO. The link opens that list with {domain} filled in. If the site isn’t there, that clears nothing.',
    enginesWarning: '{n} of {total} security companies flagged this site. It could be a mistake, but treat it as a warning. Don’t connect a wallet or send money until you’ve checked it another way.',
  },
  es: {
    registered: '{domain} se registró el {date} ({ago}).',
    newSite: 'Un sitio nuevo merece más cuidado: muchos sitios de estafa tienen solo unos meses.',
    olderSite: 'Un nombre más antiguo no descarta nada, porque los nombres se venden y se reutilizan.',
    ageUnknown: 'Antigüedad del sitio: no disponible para este sitio.',
    regulatorLink: 'Mira si un regulador ha advertido sobre este sitio',
    regulatorNote: 'Los reguladores financieros comparten sus advertencias en una lista pública, gestionada por IOSCO. El enlace abre esa lista con {domain} ya escrito. Que el sitio no aparezca no descarta nada.',
    enginesWarning: 'Empresas de seguridad que señalaron este sitio: {n} de {total}. Puede ser un error, pero tómalo como una advertencia. No conectes una billetera ni envíes dinero hasta comprobarlo por otra vía.',
  },
  fr: {
    registered: '{domain} a été enregistré le {date} ({ago}).',
    newSite: 'Un site récent demande plus de prudence : beaucoup de sites d’arnaque n’ont que quelques mois.',
    olderSite: 'Un nom plus ancien n’écarte rien, car les noms se revendent et se réutilisent.',
    ageUnknown: 'Âge du site : non disponible pour ce site.',
    regulatorLink: 'Voir si un régulateur a émis une alerte sur ce site',
    regulatorNote: 'Les régulateurs financiers partagent leurs alertes dans une liste publique, gérée par l’OICV (IOSCO). Le lien ouvre cette liste avec {domain} déjà saisi. Si le site n’y figure pas, cela n’écarte rien.',
    enginesWarning: 'Sociétés de sécurité ayant signalé ce site : {n} sur {total}. C’est peut-être une erreur, mais prenez-le comme un avertissement. Ne connectez pas de portefeuille et n’envoyez pas d’argent avant de l’avoir vérifié autrement.',
  },
};

const isLang = (lang: string): lang is SiteFactsLang => lang === 'en' || lang === 'es' || lang === 'fr';
export const getSiteFacts = (lang: string): SiteFactsCopy => COPY[isLang(lang) ? lang : 'en'];

const fill = (template: string, values: Record<string, string>): string =>
  template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

/** The sentence about a site's age. */
export function siteAgeText(age: SiteAge, lang: string, now: number = Date.now()): string {
  const t = getSiteFacts(lang);
  if (age.status !== 'known') return t.ageUnknown;
  const said = fill(t.registered, {
    domain: age.domain, date: registeredOn(age.registered, lang), ago: registeredAgo(age.registered, lang, now),
  });
  return `${said} ${age.isNew ? t.newSite : t.olderSite}`;
}

export const regulatorNote = (domain: string, lang: string): string => fill(getSiteFacts(lang).regulatorNote, { domain });

/** IOSCO's public list (I-SCAN), opened with the site's name already searched. */
export const regulatorSearchUrl = (domain: string): string =>
  `https://www.iosco.org/i-scan/?keywords=${encodeURIComponent(domain)}`;

/** A source's own line. VirusTotal's count comes in the reader's language; the rest as the source gave it. */
export function sourceDetail(
  source: { detail?: unknown; engines?: { flagged?: unknown; total?: unknown } | null },
  lang: string,
): string {
  const n = Number(source.engines?.flagged);
  const total = Number(source.engines?.total);
  if (source.engines && Number.isInteger(n) && Number.isInteger(total)) {
    return fill(getSiteFacts(lang).enginesWarning, { n: String(n), total: String(total) });
  }
  return String(source.detail ?? '');
}
