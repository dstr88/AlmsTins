// Messages: the dialog on every signed-in page that lists the emails Almstins sent the account
// (EN · ES · FR). The pill in the chrome is in common.ts (chrome.messagesPill); this file holds
// the dialog's own strings, which src/layouts/Layout.astro hands to the client renderer
// (src/lib/messagesInboxRender.ts) through define:vars, so every value is a plain string.
// `{address}` and `{date}` are filled in by the renderer. Kind labels are keyed by the `kind`
// column of account_messages, one label per kind in MESSAGE_KINDS (src/lib/accountMessages.ts;
// tests/messages/messagesCopy.test.ts keeps the two lists equal); an unknown kind shows
// `kindFallback`. The monthly digest is not an email (it writes the monthly_digests table for the
// in-app check-up), so it has no row here and no label.
//
// The word is "sent", never "delivered": a row says the mail server took the email, not that
// it reached the inbox (tests/messages/messagesCopy.test.ts pins this). No em dashes.

import type { Lang } from '@/lib/i18n/locale';

export interface MessagesLocale {
  lang: Lang;
  title: string;
  intro: string;
  markAllRead: string;
  loading: string;
  empty: string;
  loadError: string;
  newer: string;
  older: string;
  page: string;
  close: string;
  back: string;
  unread: string;
  /** "Sent to {address} on {date}" */
  sentLine: string;
  /** "Could not be sent to {address}; shown here instead" */
  notSentLine: string;
  /** The window's meta line when the row has no date it can show. */
  openFailed: string;
  kindFallback: string;
  kinds: Record<string, string>;
}

export const en: MessagesLocale = {
  lang: 'en',
  title: 'Messages',
  intro: 'A copy of every email Almstins sent you, as it was sent. Open one to read it.',
  markAllRead: 'Mark all read',
  loading: 'Loading…',
  empty: 'Almstins has not emailed you yet. Alerts and notices appear here when they are sent.',
  loadError: 'Could not load your messages. Try again in a moment.',
  newer: 'Newer',
  older: 'Older',
  page: 'Page {page}',
  close: 'Close',
  back: 'Back to the list',
  unread: 'Unread',
  sentLine: 'Sent to {address} on {date}',
  notSentLine: 'Could not be sent to {address}; shown here instead',
  openFailed: 'Could not open this message. Try again in a moment.',
  kindFallback: 'Email from Almstins',
  kinds: {
    aave_liquidation: 'Aave liquidation notice',
    aave_health: 'Aave health factor warning',
    wallet_risk: 'Wallet security warning',
    price_alert: 'Price alert',
    promo_expiry: 'Promo ending',
    verify_alert: 'Verify alert',
    verify_watch_alert: 'Verify page alert',
    verify_website: 'Verify website notice',
    lookalike_alert: 'Look-alike address',
    setting_change: 'A setting was changed',
    verify_plan_notice: 'Verify plan notice',
    campaign_drip: 'Getting started',
    agent_digest: 'Agent Vault digest',
    agent_alert: 'Agent Vault alert',
    agentics_welcome: 'Agentics welcome',
    agentics_opening: 'Agent Vault opening',
    subscription_welcome: 'Plan welcome',
  },
};

export const es: MessagesLocale = {
  lang: 'es',
  title: 'Mensajes',
  intro: 'Una copia de cada correo que Almstins te envió, tal como se envió. Abre uno para leerlo.',
  markAllRead: 'Marcar todo como leído',
  loading: 'Cargando…',
  empty: 'Almstins aún no te ha enviado ningún correo. Las alertas y los avisos aparecen aquí cuando se envían.',
  loadError: 'No se pudieron cargar tus mensajes. Inténtalo de nuevo en un momento.',
  newer: 'Más recientes',
  older: 'Más antiguos',
  page: 'Página {page}',
  close: 'Cerrar',
  back: 'Volver a la lista',
  unread: 'Sin leer',
  sentLine: 'Enviado a {address} el {date}',
  notSentLine: 'No se pudo enviar a {address}; se muestra aquí en su lugar',
  openFailed: 'No se pudo abrir este mensaje. Inténtalo de nuevo en un momento.',
  kindFallback: 'Correo de Almstins',
  kinds: {
    aave_liquidation: 'Aviso de liquidación de Aave',
    aave_health: 'Advertencia de health factor de Aave',
    wallet_risk: 'Aviso de seguridad de una wallet',
    price_alert: 'Alerta de precio',
    promo_expiry: 'Fin de la promoción',
    verify_alert: 'Alerta de Verify',
    verify_watch_alert: 'Aviso de página de Verify',
    verify_website: 'Aviso de sitio web de Verify',
    lookalike_alert: 'Dirección parecida',
    setting_change: 'Cambio de ajustes',
    verify_plan_notice: 'Aviso de plan de Verify',
    campaign_drip: 'Primeros pasos',
    agent_digest: 'Resumen del Agent Vault',
    agent_alert: 'Alerta del Agent Vault',
    agentics_welcome: 'Bienvenida a Agentics',
    agentics_opening: 'Apertura del Agent Vault',
    subscription_welcome: 'Bienvenida al plan',
  },
};

export const fr: MessagesLocale = {
  lang: 'fr',
  title: 'Messages',
  intro: 'Une copie de chaque courriel qu’Almstins vous a envoyé, tel qu’il a été envoyé. Ouvrez-en un pour le lire.',
  markAllRead: 'Tout marquer comme lu',
  loading: 'Chargement…',
  empty: 'Almstins ne vous a encore envoyé aucun courriel. Les alertes et les avis apparaissent ici quand ils sont envoyés.',
  loadError: 'Impossible de charger vos messages. Réessayez dans un instant.',
  newer: 'Plus récents',
  older: 'Plus anciens',
  page: 'Page {page}',
  close: 'Fermer',
  back: 'Retour à la liste',
  unread: 'Non lu',
  sentLine: 'Envoyé à {address} le {date}',
  notSentLine: 'N’a pas pu être envoyé à {address} ; affiché ici à la place',
  openFailed: 'Impossible d’ouvrir ce message. Réessayez dans un instant.',
  kindFallback: 'Courriel d’Almstins',
  kinds: {
    aave_liquidation: 'Avis de liquidation Aave',
    aave_health: 'Avertissement de health factor Aave',
    wallet_risk: 'Avertissement de sécurité sur un portefeuille',
    price_alert: 'Alerte de prix',
    promo_expiry: 'Fin de la promotion',
    verify_alert: 'Alerte Verify',
    verify_watch_alert: 'Alerte de page Verify',
    verify_website: 'Avis de site web Verify',
    lookalike_alert: 'Adresse ressemblante',
    setting_change: 'Réglage modifié',
    verify_plan_notice: 'Avis de forfait Verify',
    campaign_drip: 'Premiers pas',
    agent_digest: 'Résumé de l’Agent Vault',
    agent_alert: 'Alerte de l’Agent Vault',
    agentics_welcome: 'Bienvenue sur Agentics',
    agentics_opening: 'Ouverture de l’Agent Vault',
    subscription_welcome: 'Bienvenue dans le plan',
  },
};

const MAP: Record<Lang, MessagesLocale> = { en, es, fr };

/** Select the Messages dialog locale for a language, falling back to English. */
export function getMessages(lang: Lang): MessagesLocale {
  return MAP[lang] ?? en;
}
