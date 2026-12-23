// Almstins Verify: the notice that a plan has ended or shrunk. EN · ES · FR.
//
// Sent by the Verify cron (/api/cron/verify-monitor, the plan-end step in src/lib/verifyPlanEnd.ts)
// on day 0, day 7 and day 13 of the 14-day notice, and on day 0 straight after the owner moves an
// account down on /admin. It gives the day the destinations over the smaller plan's limits are
// paused, and links to the dashboard, where the merchant picks which stay, and to Verify's Billing &
// Plan page (version 2, Dec 14, 2026: it named an email address before). It never names an
// address, and it never says a payment is stopped, blocked or held: nothing here touches a payment.
//
// Same pattern as verifyAlert.ts: render(args) -> { subject, text }; the cron resolves the
// recipient's stored language.

import type { Lang } from '@/lib/i18n/locale';
import type { VerifyPlanLimits } from '@/lib/verifyPlans';
import { formatDate } from '@/lib/format';
import { PLAN_PAGES } from '@/lib/billing/planPages';

export interface RenderedEmail {
  subject: string;
  text: string;
}

export interface VerifyPlanNoticeArgs {
  /** The day of the notice this email is for: 0, 7 or 13. */
  day: number;
  /** The plan the account is on now (Free, Business). */
  planName: string;
  /** That plan's limits. */
  limits: VerifyPlanLimits;
  /** How many destinations the account holds. */
  held: number;
  /** The day the destinations over the limits are paused (YYYY-MM-DD). */
  pauseOn: string;
  /** e.g. "https://almstins.com" */
  appBase: string;
}

export interface VerifyPlanNoticeLocale {
  lang: Lang;
  render: (a: VerifyPlanNoticeArgs) => RenderedEmail;
}


const longDate = (day: string, lang: Lang): string => formatDate(`${day}T00:00:00Z`, lang, { style: 'long', timeZone: 'UTC' });

export const en: VerifyPlanNoticeLocale = {
  lang: 'en',
  render: ({ day, planName, limits, held, pauseOn, appBase }) => {
    const date = longDate(pauseOn, 'en');
    const limit = limits.total !== null
      ? `${limits.total} destinations`
      : `${limits.address} wallet ${limits.address === 1 ? 'address' : 'addresses'} and ${limits.qr} payment ${limits.qr === 1 ? 'QR' : 'QRs'}`;
    const subject = day === 0
      ? 'Your Almstins Verify plan has changed'
      : day === 13
        ? `Tomorrow, some of your Verify destinations will be paused`
        : `On ${date}, some of your Verify destinations will be paused`;
    return {
      subject,
      text: [
        `Your Verify account is now on the ${planName} plan, which holds ${limit}. It has ${held} destinations registered.`,
        ``,
        `On ${date}, the destinations over that limit will be paused. A paused destination stays in your account with its proof, but it is no longer shown as verified: a payer who checks it gets the same answer as for an address nobody has registered.`,
        ``,
        `Choose which destinations stay on your Verify dashboard. If you don't choose, the ones you registered first stay.`,
        ``,
        `A plan that holds them all restores every paused destination at once, without proving it again. To upgrade, open Billing & Plan: ${appBase}${PLAN_PAGES.verify}`,
        ``,
        `${appBase}/dashboard/verify`,
        ``,
        `Almstins Verify`,
      ].join('\n'),
    };
  },
};

export const es: VerifyPlanNoticeLocale = {
  lang: 'es',
  render: ({ day, planName, limits, held, pauseOn, appBase }) => {
    const date = longDate(pauseOn, 'es');
    const limit = limits.total !== null
      ? `${limits.total} destinos`
      : `${limits.address} ${limits.address === 1 ? 'dirección' : 'direcciones'} de billetera y ${limits.qr} QR de pago`;
    const subject = day === 0
      ? 'Tu plan de Almstins Verify ha cambiado'
      : day === 13
        ? 'Mañana se pausarán algunos de tus destinos de Verify'
        : `El ${date} se pausarán algunos de tus destinos de Verify`;
    return {
      subject,
      text: [
        `Tu cuenta de Verify está ahora en el plan ${planName}, que admite ${limit}. Tiene ${held} destinos registrados.`,
        ``,
        `El ${date} se pausarán los destinos que superen ese límite. Un destino pausado sigue en tu cuenta con su prueba, pero ya no se muestra como verificado: quien lo compruebe antes de pagar recibe la misma respuesta que para una dirección que nadie ha registrado.`,
        ``,
        `Elige en tu panel de Verify qué destinos se quedan. Si no eliges, se quedan los que registraste primero.`,
        ``,
        `Un plan que los admita todos restablece de inmediato todos los destinos pausados, sin volver a probarlos. Para cambiar de plan, abre Facturación y plan: ${appBase}${PLAN_PAGES.verify}`,
        ``,
        `${appBase}/dashboard/verify`,
        ``,
        `Almstins Verify`,
      ].join('\n'),
    };
  },
};

export const fr: VerifyPlanNoticeLocale = {
  lang: 'fr',
  render: ({ day, planName, limits, held, pauseOn, appBase }) => {
    const date = longDate(pauseOn, 'fr');
    const limit = limits.total !== null
      ? `${limits.total} destinations`
      : `${limits.address} ${limits.address === 1 ? 'adresse' : 'adresses'} de portefeuille et ${limits.qr} QR de paiement`;
    const subject = day === 0
      ? 'Votre forfait Almstins Verify a changé'
      : day === 13
        ? 'Demain, certaines de vos destinations Verify seront mises en pause'
        : `Le ${date}, certaines de vos destinations Verify seront mises en pause`;
    return {
      subject,
      text: [
        `Votre compte Verify est désormais au forfait ${planName}, qui comprend ${limit}. Il a ${held} destinations enregistrées.`,
        ``,
        `Le ${date}, les destinations au-delà de cette limite seront mises en pause. Une destination en pause reste dans votre compte avec sa preuve, mais elle n'est plus affichée comme vérifiée : un payeur qui la vérifie obtient la même réponse que pour une adresse que personne n'a enregistrée.`,
        ``,
        `Choisissez dans votre tableau de bord Verify les destinations qui restent. Sans choix de votre part, celles que vous avez enregistrées en premier restent.`,
        ``,
        `Un forfait qui les comprend toutes rétablit aussitôt toutes les destinations en pause, sans nouvelle preuve. Pour changer de forfait, ouvrez Facturation et plan : ${appBase}${PLAN_PAGES.verify}`,
        ``,
        `${appBase}/dashboard/verify`,
        ``,
        `Almstins Verify`,
      ].join('\n'),
    };
  },
};

const MAP: Record<Lang, VerifyPlanNoticeLocale> = { en, es, fr };

export function getVerifyPlanNotice(lang: Lang): VerifyPlanNoticeLocale {
  return MAP[lang] ?? en;
}

/** The version each sent notice is recorded under (account_messages); moves with the wording, pinned in tests/messages/emailTemplateVersions.test.ts. */
export const VERIFY_PLAN_NOTICE_TEMPLATE_VERSION = 'verify-plan-notice/2';
