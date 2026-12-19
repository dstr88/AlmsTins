// Shared dashboard strings (Phase 0 i18n foundation).
//
// Common nav + UI strings used across the logged-in app. Per-page locales
// (vault.ts, portfolio.ts, …) get added in later phases following this same
// shape. NOTE: FR/ES below are first-pass and should be reviewed by a
// fluent/finance-literate speaker before any dashboard i18n ships
// (tax/financial terminology especially).

import type { Lang } from '@/lib/i18n/locale';

export interface DashboardCommon {
  nav: {
    vault: string;
    portfolio: string;
    networth: string;
    research: string;
    bookkeeping: string;
    transactions: string;
    alerts: string;
    wallets: string;
    addresses: string;
    summary: string;
    history: string;
    settings: string;
    tradfi: string;
    analytics: string;
    billing: string;
  };
  ui: {
    loading: string;
    save: string;
    cancel: string;
    delete: string;
    edit: string;
    add: string;
    close: string;
    confirm: string;
    retry: string;
    error: string;
    noData: string;
    signOut: string;
  };
  chrome: {
    /** breadcrumb labels not covered by nav.* */
    scamChecker: string;
    adminDashboard: string;
    admin: string;
    /** account menu */
    account: string;
    accountEmail: string;
    alertEmail: string;
    notSet: string;
    tenantId: string;
    lastLogin: string;
    memberSince: string;
    billingPlan: string;
    /** On a public page's Account menu: the link back into the account. */
    yourDashboard: string;
    deleteAccount: string;
    logOut: string;
    /** aria-labels */
    ariaEditAlertEmail: string;
    ariaCopyTenantId: string;
    /** Messages pill: the dialog listing the emails Almstins sent the account (src/i18n/dashboard/messages.ts) */
    messagesPill: string;
    messagesTitle: string;
    /** help pill / drawer static */
    helpPill: string;
    helpTitle: string;
    helpPlaceholder: string;
    helpSend: string;
    /** help drawer client-script strings */
    helpLoading: string;
    helpEmpty: string;
    helpSupportPrefix: string;
    helpYouPrefix: string;
    helpLoadError: string;
    helpSending: string;
    helpSendError: string;
    /** delete-account confirm dialogs (client script) */
    /** Asked first when the account still has websites in Verify; "{sites}" = their names. */
    deleteWebsites: string;
    deleteConfirm1: string;
    deleteConfirm2: string;
    deleteFailed: string;
    /** shown when the paid plan could not be canceled at Stripe, so nothing was deleted */
    deleteBillingFailed: string;
    /** char-count format — receives (len, limit) */
    helpCharCount: (len: number, limit: number) => string;
    /** promo banner */
    promoDays: (days: number) => string;
    promoKeep: string;
    promoViewPlans: string;
    /** demo nav */
    demoSignup: string;
    demoExit: string;
    /** The small tag beside the brand on a phone, where the demo banner is hidden. */
    demoTag: string;
    /** nav toggle */
    ariaOpenMenu: string;
  };
}

const en: DashboardCommon = {
  nav: {
    vault: 'Vault',
    portfolio: 'Portfolio',
    networth: 'Net Worth',
    research: 'Research',
    bookkeeping: 'Bookkeeping',
    transactions: 'Transactions',
    alerts: 'Alerts',
    wallets: 'Wallets',
    addresses: 'Addresses',
    summary: 'Summary',
    history: 'History',
    settings: 'Settings',
    tradfi: 'TradFi',
    analytics: 'Analytics',
    billing: 'Billing',
  },
  ui: {
    loading: 'Loading…',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    add: 'Add',
    close: 'Close',
    confirm: 'Confirm',
    retry: 'Retry',
    error: 'Error',
    noData: 'No data yet',
    signOut: 'Sign out',
  },
  chrome: {
    scamChecker: 'Scam Checker',
    adminDashboard: 'Admin Dashboard',
    admin: 'Admin',
    account: 'Account',
    accountEmail: 'Account email',
    alertEmail: 'Alert email',
    notSet: 'not set',
    tenantId: 'Tenant ID',
    lastLogin: 'Last login',
    memberSince: 'Member since',
    billingPlan: 'Billing & Plan',
    yourDashboard: 'Your dashboard',
    deleteAccount: 'Delete my account',
    logOut: 'Log out',
    ariaEditAlertEmail: 'Edit alert email',
    ariaCopyTenantId: 'Copy tenant ID',
    messagesPill: '✉️ Messages',
    messagesTitle: 'Messages: the emails Almstins sent you',
    helpPill: '💬 Help',
    helpTitle: 'Get Help',
    helpPlaceholder: 'Describe your issue…',
    helpSend: 'Send',
    helpLoading: 'Loading…',
    helpEmpty: 'No messages yet.\nDescribe your issue below and we\'ll get back to you.',
    helpSupportPrefix: 'Support · ',
    helpYouPrefix: 'You · ',
    helpLoadError: 'Could not load messages.',
    helpSending: 'Sending…',
    helpSendError: 'Could not send message. Please try again.',
    deleteWebsites: 'You have proven these websites in Almstins Verify: {sites}. If you delete your account now, each one stays locked until its control wallet releases it, and no other account can prove it until then. To release them first, choose Cancel, open “Your websites” on your Verify dashboard and let each one go (it takes 14 days). Continue without releasing them?',
    deleteConfirm1: 'Are you sure? This permanently deletes your account and its data, except financing-desk records other parties rely on (receivables, projects, claims, confirmations, attestations, and their documents). This cannot be undone.',
    deleteConfirm2: 'Last chance: all your tins, entries, and subscription data will be permanently and irreversibly deleted. Any paid plan is canceled right away, and you will not be charged again. If you use Verify, your public Verify results, your business name, and your agent API keys are removed too. People checking your addresses or payment links will no longer see your results, your keys will stop working, and your business name will be released for anyone to claim. Continue?',
    deleteFailed: 'Could not delete account. Please try again.',
    deleteBillingFailed: 'Your account was not deleted because we could not cancel your paid plan. Please try again in a few minutes, or contact support.',
    helpCharCount: (len, limit) => `${len} / ${limit}`,
    promoDays: (days) => `Your free year ends in ${days} day${days === 1 ? '' : 's'}`,
    promoKeep: 'Keep your access — upgrade before it expires.',
    promoViewPlans: 'View Plans →',
    demoSignup: 'Log in / Sign up free →',
    demoExit: 'Exit demo',
    demoTag: 'Demo',
    ariaOpenMenu: 'Open menu',
  },
};

const es: DashboardCommon = {
  nav: {
    vault: 'Bóveda',
    portfolio: 'Portafolio',
    networth: 'Patrimonio neto',
    research: 'Investigación',
    bookkeeping: 'Contabilidad',
    transactions: 'Transacciones',
    alerts: 'Alertas',
    wallets: 'Billeteras',
    addresses: 'Direcciones',
    summary: 'Resumen',
    history: 'Historial',
    settings: 'Configuración',
    tradfi: 'TradFi',
    analytics: 'Analíticas',
    billing: 'Facturación',
  },
  ui: {
    loading: 'Cargando…',
    save: 'Guardar',
    cancel: 'Cancelar',
    delete: 'Eliminar',
    edit: 'Editar',
    add: 'Añadir',
    close: 'Cerrar',
    confirm: 'Confirmar',
    retry: 'Reintentar',
    error: 'Error',
    noData: 'Sin datos aún',
    signOut: 'Cerrar sesión',
  },
  chrome: {
    scamChecker: 'Scam Checker',
    adminDashboard: 'Panel de administración',
    admin: 'Admin',
    account: 'Cuenta',
    accountEmail: "Correo de la cuenta",
    alertEmail: "Correo de alertas",
    notSet: "no definido",
    tenantId: "ID de inquilino",
    lastLogin: "Último acceso",
    memberSince: "Miembro desde",
    billingPlan: "Facturación y plan",
    yourDashboard: "Tu panel",
    deleteAccount: "Eliminar mi cuenta",
    logOut: "Cerrar sesión",
    ariaEditAlertEmail: "Editar correo de alertas",
    ariaCopyTenantId: "Copiar ID de inquilino",
    messagesPill: "✉️ Mensajes",
    messagesTitle: "Mensajes: los correos que Almstins te envió",
    helpPill: "💬 Ayuda",
    helpTitle: "Obtener ayuda",
    helpPlaceholder: "Describe tu problema…",
    helpSend: "Enviar",
    helpLoading: "Cargando…",
    helpEmpty: "Sin mensajes aún.\nDescribe tu problema abajo y te responderemos.",
    helpSupportPrefix: "Soporte · ",
    helpYouPrefix: "Tú · ",
    helpLoadError: "No se pudieron cargar los mensajes.",
    helpSending: "Enviando…",
    helpSendError: "No se pudo enviar el mensaje. Por favor, inténtalo de nuevo.",
    deleteWebsites: 'Demostraste estos sitios web en Almstins Verify: {sites}. Si eliminas tu cuenta ahora, cada uno queda bloqueado hasta que su billetera de control lo libere, y hasta entonces ninguna otra cuenta puede demostrarlo. Para liberarlos primero, elige Cancelar, abre «Tus sitios web» en tu panel de Verify y libera cada uno (tarda 14 días). ¿Continuar sin liberarlos?',
    deleteConfirm1: "¿Estás seguro? Esto elimina de forma permanente tu cuenta y sus datos, excepto los registros de las mesas de financiación de los que dependen otras partes (cuentas por cobrar, proyectos, reclamaciones, confirmaciones, atestaciones y sus documentos). No se puede deshacer.",
    deleteConfirm2: "Última oportunidad: todos tus tins, entradas y datos de suscripción se eliminarán de forma permanente e irreversible. Cualquier plan de pago se cancela de inmediato y no se te volverá a cobrar. Si usas Verify, también se eliminan tus resultados públicos de Verify, tu nombre de negocio y tus claves API de agente. Quienes comprueben tus direcciones o enlaces de pago ya no verán tus resultados, tus claves dejarán de funcionar y tu nombre de negocio quedará libre para que cualquiera lo reclame. ¿Continuar?",
    deleteFailed: "No se pudo eliminar la cuenta. Por favor, inténtalo de nuevo.",
    deleteBillingFailed: "Tu cuenta no se eliminó porque no pudimos cancelar tu plan de pago. Inténtalo de nuevo en unos minutos o contacta con soporte.",
    helpCharCount: (len, limit) => `${len} / ${limit}`,
    promoDays: (days) => `Tu año gratuito termina en ${days} día${days === 1 ? "" : "s"}`,
    promoKeep: "Mantén tu acceso — actualiza antes de que expire.",
    promoViewPlans: "Ver planes →",
    demoSignup: "Iniciar sesión / Registrarse gratis →",
    demoExit: "Salir del demo",
    demoTag: "Demo",
    ariaOpenMenu: "Abrir menú",
  },
};

const fr: DashboardCommon = {
  nav: {
    vault: 'Coffre',
    portfolio: 'Portefeuille',
    networth: 'Valeur nette',
    research: 'Recherche',
    bookkeeping: 'Comptabilité',
    transactions: 'Transactions',
    alerts: 'Alertes',
    wallets: 'Adresses',
    addresses: 'Adresses',
    summary: 'Récapitulatif',
    history: 'Historique',
    settings: 'Paramètres',
    tradfi: 'TradFi',
    analytics: 'Analyses',
    billing: 'Facturation',
  },
  ui: {
    loading: 'Chargement…',
    save: 'Enregistrer',
    cancel: 'Annuler',
    delete: 'Supprimer',
    edit: 'Modifier',
    add: 'Ajouter',
    close: 'Fermer',
    confirm: 'Confirmer',
    retry: 'Réessayer',
    error: 'Erreur',
    noData: 'Aucune donnée',
    signOut: 'Se déconnecter',
  },
  chrome: {
    scamChecker: 'Scam Checker',
    adminDashboard: "Tableau de bord admin",
    admin: 'Admin',
    account: 'Compte',
    accountEmail: "Adresse e-mail du compte",
    alertEmail: "E-mail d'alerte",
    notSet: "non défini",
    tenantId: "Identifiant locataire",
    lastLogin: "Dernière connexion",
    memberSince: "Membre depuis",
    billingPlan: "Facturation et plan",
    yourDashboard: "Votre tableau de bord",
    deleteAccount: "Supprimer mon compte",
    logOut: "Se déconnecter",
    ariaEditAlertEmail: "Modifier l'e-mail d'alerte",
    ariaCopyTenantId: "Copier l'identifiant locataire",
    messagesPill: "✉️ Messages",
    messagesTitle: "Messages : les courriels qu'Almstins vous a envoyés",
    helpPill: "💬 Aide",
    helpTitle: "Obtenir de l'aide",
    helpPlaceholder: "Décrivez votre problème…",
    helpSend: "Envoyer",
    helpLoading: "Chargement…",
    helpEmpty: "Aucun message pour l'instant.\nDécrivez votre problème ci-dessous et nous vous répondrons.",
    helpSupportPrefix: "Assistance · ",
    helpYouPrefix: "Vous · ",
    helpLoadError: "Impossible de charger les messages.",
    helpSending: "Envoi en cours…",
    helpSendError: "Impossible d'envoyer le message. Veuillez réessayer.",
    deleteWebsites: 'Vous avez prouvé ces sites web dans Almstins Verify : {sites}. Si vous supprimez votre compte maintenant, chacun reste verrouillé jusqu’à ce que son portefeuille de contrôle le libère, et aucun autre compte ne peut le prouver d’ici là. Pour les libérer d’abord, choisissez Annuler, ouvrez « Vos sites web » dans votre tableau de bord Verify et libérez chacun (cela prend 14 jours). Continuer sans les libérer ?',
    deleteConfirm1: "Êtes-vous sûr ? Cela supprime définitivement votre compte et ses données, à l'exception des enregistrements des bureaux de financement sur lesquels d'autres parties s'appuient (créances, projets, revendications, confirmations, attestations et leurs documents). Cette action est irréversible.",
    deleteConfirm2: "Dernière chance : tous vos tins, entrées et données d'abonnement seront supprimés de façon définitive et irréversible. Tout abonnement payant est annulé immédiatement et vous ne serez plus débité. Si vous utilisez Verify, vos résultats publics Verify, votre nom d'entreprise et vos clés API d'agent sont aussi supprimés. Les personnes qui vérifient vos adresses ou vos liens de paiement ne verront plus vos résultats, vos clés ne fonctionneront plus et votre nom d'entreprise pourra être revendiqué par n'importe qui. Continuer ?",
    deleteFailed: "Impossible de supprimer le compte. Veuillez réessayer.",
    deleteBillingFailed: "Votre compte n'a pas été supprimé, car nous n'avons pas pu annuler votre abonnement payant. Réessayez dans quelques minutes ou contactez le support.",
    helpCharCount: (len, limit) => `${len} / ${limit}`,
    promoDays: (days) => `Votre année gratuite se termine dans ${days} jour${days === 1 ? "" : "s"}`,
    promoKeep: "Conservez votre accès — passez à la version payante avant expiration.",
    promoViewPlans: "Voir les plans →",
    demoSignup: "Connexion / Inscription gratuite →",
    demoExit: "Quitter la démo",
    demoTag: "Démo",
    ariaOpenMenu: "Ouvrir le menu",
  },
};

const LOCALES: Record<Lang, DashboardCommon> = { en, es, fr };

export function getDashboardCommon(lang: Lang): DashboardCommon {
  return LOCALES[lang] ?? en;
}
