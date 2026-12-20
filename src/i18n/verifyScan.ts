/**
 * Result-card copy for the public /verify/scan page (src/components/verify/VerifyScan.tsx).
 * The page renders in English today; es/fr are kept complete so it can be localized by
 * passing `lang`. Sentences that name the scanned value come per noun (address / payment
 * link / payment code) because es/fr agree in gender with it. What Verify says about a wallet
 * address is its label, in src/i18n/verifyLabels.ts; the Verify card's words here are for a
 * payment link or a payment code.
 *
 * Rules for this copy: a freeform label is never shown; Claimed shows no name, and says the link
 * was registered, never that control was proven; Verify verifies, warns and flags, and never
 * tells a payer a payment is blocked. Glyphs (✓ ◑ ⚠) are added by the component.
 */
export type ScanLang = 'en' | 'es' | 'fr';
export type ScanNoun = 'address' | 'link' | 'code';
type ByNoun = Record<ScanNoun, string>;
/** A payment link or a payment code: a wallet address has labels of its own (verifyLabels.ts). */
export type ScanLinkNoun = Exclude<ScanNoun, 'address'>;
type ByLink = Record<ScanLinkNoun, string>;

export interface VerifyScanCopy {
  /** A wallet address, when the Verify lookup gave no answer. Never "No record": nobody looked. */
  addressNotChecked: string;
  verifiedTitle: string;
  /** Publisher line when the domain publishes the value, with a domain-derived name. {name}, {domain}. */
  listedBy: ByLink;
  /** Same, without a name. {domain}. */
  listedOn: ByLink;
  /** Publisher line when the domain is one the account proved (merchant hits), with a name. */
  viaBy: ByLink;
  /** Same, without a name. {domain}. */
  viaOn: ByLink;
  /** Verified with no domain to show (defensive; the lookup always sends one). */
  verifiedNoPublisher: string;
  verifiedSwap: ByLink;
  verifiedSince: string;
  claimedTitle: ByLink;
  /** Claimed body. Contains one [[term]] explained by accountableDomainTip. */
  claimedBody: ByLink;
  claimedSince: string;
  /** Disputed: two accounts stand behind the value; the card names neither. */
  disputedTitle: ByLink;
  disputedBody: ByLink;
  accountableDomainTip: string;
  /** On the Verify card when the safety screen flagged the value (the warning leads). */
  flaggedNote: ByLink;
  notVerifiedTitle: string;
  notVerifiedBody: ByLink;
  safetyTitle: string;
  safetyChecking: string;
  safetyClean: { address: string; link: string };
  /** Under a clean safety screen: no flags is not the same as safe (same caution as the checker). */
  safetyCleanNote: { address: string; link: string };
  safetyCaution: ByNoun;
  safetyDanger: ByNoun;
  safetyUnclear: ByNoun;
  /** A payment link whose website is under six months old. */
  safetyNew: string;
  safetyError: string;
  /** GoPlus API License Agreement s.3 credit, shown under the safety screen when GoPlus answered.
   *  A brand credit that mirrors the license wording: the same English phrase in every language. */
  poweredByGoPlus: string;
}

const en: VerifyScanCopy = {
  addressNotChecked: 'We couldn’t check this address with Almstins Verify just now. That says nothing about the address. Try again in a moment.',
  verifiedTitle: 'Verified destination',
  listedBy: {
    link: 'Registered by {name}, the verified owner of {domain}.',
    code: 'Registered by {name}, the verified owner of {domain}.',
  },
  listedOn: {
    link: 'Registered by the verified owner of {domain}.',
    code: 'Registered by the verified owner of {domain}.',
  },
  viaBy: {
    link: 'Registered by {name}, the verified owner of {domain}.',
    code: 'Registered by {name}, the verified owner of {domain}.',
  },
  viaOn: {
    link: 'Registered by the verified owner of {domain}.',
    code: 'Registered by the verified owner of {domain}.',
  },
  verifiedNoPublisher: 'Anchored to a proven domain.',
  verifiedSwap: {
    link: 'A swapped link on a spoofed page would fail this check.',
    code: 'A swapped payment code on a spoofed page would fail this check.',
  },
  verifiedSince: 'Verified since {date}.',
  claimedTitle: {
    link: 'Registered with Almstins',
    code: 'Registered with Almstins',
  },
  claimedBody: {
    link: 'An Almstins account registered this link. No website vouches for it right now: no [[accountable domain]] has confirmed it recently. Registering a link isn’t proof of who owns it, and a scammer can register their own. Confirm the recipient another way before you send.',
    code: 'An Almstins account registered this payment code. No website vouches for it right now: no [[accountable domain]] has confirmed it recently. Registering a code isn’t proof of who owns it, and a scammer can register their own. Confirm the recipient another way before you send.',
  },
  claimedSince: 'Claimed since {date}.',
  disputedTitle: {
    link: 'Registered by two parties',
    code: 'Registered by two parties',
  },
  disputedBody: {
    link: 'Two Almstins accounts stand behind this link. Until one of them withdraws, Almstins shows neither and vouches for nothing. Confirm the recipient another way before you pay.',
    code: 'Two Almstins accounts stand behind this payment code. Until one of them withdraws, Almstins shows neither and vouches for nothing. Confirm the recipient another way before you pay.',
  },
  accountableDomainTip: 'A website whose owner listed this address in a file on that site, or in an encrypted list the site points to. It ties the address to a public, accountable website, so a swapped address on a fake page would fail the check. A claimed address has no recent confirmation from such a domain.',
  flaggedNote: {
    link: 'The safety screen flagged this link, and Almstins Verify doesn’t cancel that warning. Read it before you decide to pay.',
    code: 'The safety screen flagged this payment code, and Almstins Verify doesn’t cancel that warning. Read it before you decide to pay.',
  },
  notVerifiedTitle: 'Not a verified destination',
  notVerifiedBody: {
    link: 'No account has proven control of this link with Almstins. That doesn’t mean it’s unsafe — only that it isn’t verified here.',
    code: 'No account has proven control of this payment code with Almstins. That doesn’t mean it’s unsafe — only that it isn’t verified here.',
  },
  safetyTitle: 'Safety screen',
  safetyChecking: 'Checking…',
  safetyClean: {
    address: 'No scam, sanctions, or honeypot flags.',
    link: 'No phishing or scam-site flags.',
  },
  safetyCleanNote: {
    address: 'A clean result means no source we checked has flagged this address yet, not that it is safe. Lists are incomplete and can lag. The decision to pay is yours.',
    link: 'A clean result means no source we checked has flagged this link yet, not that it is safe. Lists are incomplete and can lag. The decision to pay is yours.',
  },
  safetyCaution: {
    address: 'Caution — this address has risk flags. Double-check before paying.',
    link: 'Caution — this link has risk flags. Double-check before paying.',
    code: 'Caution — this payment code has risk flags. Double-check before paying.',
  },
  safetyDanger: {
    address: 'Danger — this address is flagged. Hold off and confirm the recipient another way before you pay.',
    link: 'Danger — this link is flagged. Hold off and confirm the recipient another way before you pay.',
    code: 'Danger — this payment code is flagged. Hold off and confirm the recipient another way before you pay.',
  },
  safetyUnclear: {
    address: 'Not enough data to clear this address. Proceed carefully.',
    link: 'Not enough data to clear this link. Proceed carefully.',
    code: 'Not enough data to clear this payment code. Proceed carefully.',
  },
  safetyNew: 'Nothing flagged this link, but its website is less than six months old. Make sure you know who runs it before you pay.',
  safetyError: 'Couldn’t run the safety check — try again.',
  poweredByGoPlus: 'Powered by GoPlus Security',
};

const es: VerifyScanCopy = {
  addressNotChecked: 'Ahora mismo no pudimos consultar esta dirección en Almstins Verify. Eso no dice nada sobre la dirección. Inténtalo de nuevo en un momento.',
  verifiedTitle: 'Destino verificado',
  listedBy: {
    link: 'Registrado por {name}, propietario verificado de {domain}.',
    code: 'Registrado por {name}, propietario verificado de {domain}.',
  },
  listedOn: {
    link: 'Registrado por el propietario verificado de {domain}.',
    code: 'Registrado por el propietario verificado de {domain}.',
  },
  viaBy: {
    link: 'Registrado por {name}, propietario verificado de {domain}.',
    code: 'Registrado por {name}, propietario verificado de {domain}.',
  },
  viaOn: {
    link: 'Registrado por el propietario verificado de {domain}.',
    code: 'Registrado por el propietario verificado de {domain}.',
  },
  verifiedNoPublisher: 'Vinculado a un dominio comprobado.',
  verifiedSwap: {
    link: 'Un enlace sustituido en una página falsa no pasaría esta comprobación.',
    code: 'Un código de pago sustituido en una página falsa no pasaría esta comprobación.',
  },
  verifiedSince: 'Verificado desde el {date}.',
  claimedTitle: {
    link: 'Registrado en Almstins',
    code: 'Registrado en Almstins',
  },
  claimedBody: {
    link: 'Una cuenta de Almstins registró este enlace. Ahora mismo ningún sitio web lo respalda: ningún [[dominio responsable]] lo ha confirmado recientemente. Registrar un enlace no prueba quién es su dueño, y un estafador puede registrar el suyo. Confirma al destinatario por otra vía antes de enviar.',
    code: 'Una cuenta de Almstins registró este código de pago. Ahora mismo ningún sitio web lo respalda: ningún [[dominio responsable]] lo ha confirmado recientemente. Registrar un código no prueba quién es su dueño, y un estafador puede registrar el suyo. Confirma al destinatario por otra vía antes de enviar.',
  },
  claimedSince: 'Reclamado desde el {date}.',
  disputedTitle: {
    link: 'Registrado por dos partes',
    code: 'Registrado por dos partes',
  },
  disputedBody: {
    link: 'Dos cuentas de Almstins respaldan este enlace. Hasta que una de ellas lo retire, Almstins no muestra ninguna y no responde por nada. Confirma al destinatario por otra vía antes de pagar.',
    code: 'Dos cuentas de Almstins respaldan este código de pago. Hasta que una de ellas lo retire, Almstins no muestra ninguna y no responde por nada. Confirma al destinatario por otra vía antes de pagar.',
  },
  accountableDomainTip: 'Un sitio web cuyo propietario incluyó esta dirección en un archivo de ese sitio, o en una lista cifrada a la que el sitio apunta. Vincula la dirección a un sitio web público y responsable, de modo que una dirección sustituida en una página falsa no pasaría la comprobación. Una dirección reclamada no tiene una confirmación reciente de un dominio así.',
  flaggedNote: {
    link: 'La revisión de seguridad marcó este enlace, y Almstins Verify no anula esa advertencia. Léela antes de decidir si pagas.',
    code: 'La revisión de seguridad marcó este código de pago, y Almstins Verify no anula esa advertencia. Léela antes de decidir si pagas.',
  },
  notVerifiedTitle: 'No es un destino verificado',
  notVerifiedBody: {
    link: 'Ninguna cuenta ha demostrado el control de este enlace con Almstins. Eso no significa que no sea seguro, solo que no está verificado aquí.',
    code: 'Ninguna cuenta ha demostrado el control de este código de pago con Almstins. Eso no significa que no sea seguro, solo que no está verificado aquí.',
  },
  safetyTitle: 'Revisión de seguridad',
  safetyChecking: 'Comprobando…',
  safetyClean: {
    address: 'Sin alertas de estafa, sanciones ni honeypot.',
    link: 'Sin alertas de phishing ni de sitios fraudulentos.',
  },
  safetyCleanNote: {
    address: 'Un resultado limpio significa que ninguna fuente consultada ha señalado esta dirección todavía, no que sea segura. Las listas son incompletas y pueden ir con retraso. La decisión de pagar es tuya.',
    link: 'Un resultado limpio significa que ninguna fuente consultada ha señalado este enlace todavía, no que sea seguro. Las listas son incompletas y pueden ir con retraso. La decisión de pagar es tuya.',
  },
  safetyCaution: {
    address: 'Precaución: esta dirección tiene indicadores de riesgo. Compruébala bien antes de pagar.',
    link: 'Precaución: este enlace tiene indicadores de riesgo. Compruébalo bien antes de pagar.',
    code: 'Precaución: este código de pago tiene indicadores de riesgo. Compruébalo bien antes de pagar.',
  },
  safetyDanger: {
    address: 'Peligro: esta dirección está señalada. Espera y confirma al destinatario por otra vía antes de pagar.',
    link: 'Peligro: este enlace está señalado. Espera y confirma al destinatario por otra vía antes de pagar.',
    code: 'Peligro: este código de pago está señalado. Espera y confirma al destinatario por otra vía antes de pagar.',
  },
  safetyUnclear: {
    address: 'No hay datos suficientes para dar por buena esta dirección. Procede con cuidado.',
    link: 'No hay datos suficientes para dar por bueno este enlace. Procede con cuidado.',
    code: 'No hay datos suficientes para dar por bueno este código de pago. Procede con cuidado.',
  },
  safetyNew: 'Nada ha señalado este enlace, pero su sitio web tiene menos de seis meses. Asegúrate de saber quién lo gestiona antes de pagar.',
  safetyError: 'No se pudo hacer la revisión de seguridad. Inténtalo de nuevo.',
  poweredByGoPlus: 'Powered by GoPlus Security',
};

const fr: VerifyScanCopy = {
  addressNotChecked: 'Nous n’avons pas pu consulter cette adresse dans Almstins Verify pour l’instant. Cela ne dit rien sur l’adresse. Réessayez dans un moment.',
  verifiedTitle: 'Destination vérifiée',
  listedBy: {
    link: 'Enregistré par {name}, propriétaire vérifié de {domain}.',
    code: 'Enregistré par {name}, propriétaire vérifié de {domain}.',
  },
  listedOn: {
    link: 'Enregistré par le propriétaire vérifié de {domain}.',
    code: 'Enregistré par le propriétaire vérifié de {domain}.',
  },
  viaBy: {
    link: 'Enregistré par {name}, propriétaire vérifié de {domain}.',
    code: 'Enregistré par {name}, propriétaire vérifié de {domain}.',
  },
  viaOn: {
    link: 'Enregistré par le propriétaire vérifié de {domain}.',
    code: 'Enregistré par le propriétaire vérifié de {domain}.',
  },
  verifiedNoPublisher: 'Rattachée à un domaine prouvé.',
  verifiedSwap: {
    link: 'Un lien substitué sur une page usurpée échouerait à cette vérification.',
    code: 'Un code de paiement substitué sur une page usurpée échouerait à cette vérification.',
  },
  verifiedSince: 'Vérifié depuis le {date}.',
  claimedTitle: {
    link: 'Enregistré sur Almstins',
    code: 'Enregistré sur Almstins',
  },
  claimedBody: {
    link: 'Un compte Almstins a enregistré ce lien. Pour l’instant, aucun site web ne s’en porte garant : aucun [[domaine responsable]] ne l’a confirmé récemment. Enregistrer un lien ne prouve pas à qui il appartient, et un escroc peut enregistrer le sien. Confirmez le destinataire autrement avant d’envoyer.',
    code: 'Un compte Almstins a enregistré ce code de paiement. Pour l’instant, aucun site web ne s’en porte garant : aucun [[domaine responsable]] ne l’a confirmé récemment. Enregistrer un code ne prouve pas à qui il appartient, et un escroc peut enregistrer le sien. Confirmez le destinataire autrement avant d’envoyer.',
  },
  claimedSince: 'Revendiqué depuis le {date}.',
  disputedTitle: {
    link: 'Enregistré par deux parties',
    code: 'Enregistré par deux parties',
  },
  disputedBody: {
    link: 'Deux comptes Almstins se portent garants de ce lien. Tant que l’un d’eux ne se retire pas, Almstins n’en montre aucun et ne garantit rien. Confirmez le destinataire autrement avant de payer.',
    code: 'Deux comptes Almstins se portent garants de ce code de paiement. Tant que l’un d’eux ne se retire pas, Almstins n’en montre aucun et ne garantit rien. Confirmez le destinataire autrement avant de payer.',
  },
  accountableDomainTip: 'Un site web dont le propriétaire a inscrit cette adresse dans un fichier de ce site, ou dans une liste chiffrée vers laquelle le site renvoie. Il relie l’adresse à un site web public et responsable, de sorte qu’une adresse remplacée sur une fausse page échouerait à la vérification. Une adresse revendiquée n’a pas de confirmation récente d’un tel domaine.',
  flaggedNote: {
    link: 'Le contrôle de sécurité a signalé ce lien, et Almstins Verify n’annule pas cet avertissement. Lisez-le avant de décider de payer.',
    code: 'Le contrôle de sécurité a signalé ce code de paiement, et Almstins Verify n’annule pas cet avertissement. Lisez-le avant de décider de payer.',
  },
  notVerifiedTitle: 'Destination non vérifiée',
  notVerifiedBody: {
    link: 'Aucun compte n’a prouvé le contrôle de ce lien avec Almstins. Cela ne veut pas dire qu’il est dangereux, seulement qu’il n’est pas vérifié ici.',
    code: 'Aucun compte n’a prouvé le contrôle de ce code de paiement avec Almstins. Cela ne veut pas dire qu’il est dangereux, seulement qu’il n’est pas vérifié ici.',
  },
  safetyTitle: 'Contrôle de sécurité',
  safetyChecking: 'Vérification…',
  safetyClean: {
    address: 'Aucun signalement d’arnaque, de sanctions ou de honeypot.',
    link: 'Aucun signalement de phishing ou de site frauduleux.',
  },
  safetyCleanNote: {
    address: 'Un résultat vierge signifie qu’aucune source consultée n’a encore signalé cette adresse, pas qu’elle est sûre. Les listes sont incomplètes et peuvent être en retard. La décision de payer vous appartient.',
    link: 'Un résultat vierge signifie qu’aucune source consultée n’a encore signalé ce lien, pas qu’il est sûr. Les listes sont incomplètes et peuvent être en retard. La décision de payer vous appartient.',
  },
  safetyCaution: {
    address: 'Prudence : cette adresse présente des signaux de risque. Revérifiez avant de payer.',
    link: 'Prudence : ce lien présente des signaux de risque. Revérifiez avant de payer.',
    code: 'Prudence : ce code de paiement présente des signaux de risque. Revérifiez avant de payer.',
  },
  safetyDanger: {
    address: 'Danger : cette adresse est signalée. Attendez et confirmez le destinataire autrement avant de payer.',
    link: 'Danger : ce lien est signalé. Attendez et confirmez le destinataire autrement avant de payer.',
    code: 'Danger : ce code de paiement est signalé. Attendez et confirmez le destinataire autrement avant de payer.',
  },
  safetyUnclear: {
    address: 'Pas assez de données pour valider cette adresse. Soyez prudent.',
    link: 'Pas assez de données pour valider ce lien. Soyez prudent.',
    code: 'Pas assez de données pour valider ce code de paiement. Soyez prudent.',
  },
  safetyNew: 'Rien n’a signalé ce lien, mais son site web a moins de six mois. Assurez-vous de savoir qui le gère avant de payer.',
  safetyError: 'Le contrôle de sécurité n’a pas pu être effectué. Réessayez.',
  poweredByGoPlus: 'Powered by GoPlus Security',
};

export const verifyScanCopy: Record<ScanLang, VerifyScanCopy> = { en, es, fr };
