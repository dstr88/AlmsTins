// Verify roster tool — page + island strings (EN · ES · FR), shared by both steps:
// /dashboard/verify/roster (addresses + encrypt) and /dashboard/verify/dns
// (point DNS at the published file + check). Same pattern as verify.ts: island props
// are plain strings, {n}/{what} interpolated client-side. ES/FR are first-pass, same
// tolerance as the rest of Verify's copy.

import type { Lang } from '@/lib/i18n/locale';

export interface VerifyRosterLocale {
  lang: Lang;
  pageTitle: string;
  heroKicker: string;
  heroTitle: string;
  backLink: string;
  brandLabel: string; // header-bar wordmark, top-left — not translated, same across langs
  lightPathHint: string; // trust line + "only 1-2 addresses? …" nudge toward the DNS-direct path
  stepOneLabel: string; // "Step one — Add your domain" card label
  domainLabel: string;
  domainPlaceholder: string;
  getChallengeBtn: string;
  addressesTitle: string;
  addressPlaceholder: string;
  labelPlaceholder: string;
  addRowBtn: string;
  removeRowAria: string;
  csvImportBtn: string;
  csvImportHint: string;
  csvError: string;
  encryptBtn: string;
  encryptingBtn: string;
  encryptError: string;
  downloadHint: string;
  dnsFileUrlExample: string; // "{url}" token — shown on the DNS page under dnsStepValue
  nextDnsLinkBtn: string; // roster page, shown once encrypted — links to the DNS page
  addAnotherWebpageLink: string; // secondary link on both pages — resets to a fresh domain
  dnsPageTitle: string;
  dnsPageHeroTitle: string;
  dnsPageHeroSub: string;
  backToRosterLink: string; // DNS page's back link, returns to the address editor
  dnsStepTitle: string;
  dnsStepBody: string; // "{record}" token = the DNS record name
  dnsStepValue: string; // "put the URL where you uploaded the file here"
  checkNowBtn: string;
  checkingBtn: string;
  outcomeProven: string;
  outcomeNotListed: string; // "{n}" of your addresses matched
  outcomeUnreachable: string;
  outcomeMalformed: string;
  outcomeChallengeMismatch: string;
  outcomeInvalidDomain: string;
  /** The website's rules stopped the proof: the link to the steps on the dashboard. */
  toWebsitesLink: string;
  /** Addresses on the list that the account doesn't have; "{n}" = how many. */
  newTitle: string;
  newBody: string;
  newAddBtn: string;
  newNotAdded: string;
  loadedFromCache: string; // "{time}" — shown when the editor pre-fills from a prior publish
  howItWorksTitle: string;
  howItWorksItems: { title: string; desc: string }[]; // exactly 4 — rendered 01-04
  progressTitle: string;
  progressSteps: string[]; // exactly 4 — steps 1-2 highlight per RosterEditor's own state;
                            // 3-4 (encrypted / DNS-published) are informational only for now
  tabsAriaLabel: string; // labels the how-it-works/set-up/faq tablist at the top of the roster page
  faqTitle: string;
  faqItems: { q: string; a: string }[];
}

const en: VerifyRosterLocale = {
  lang: 'en',
  pageTitle: 'Publish an address roster — Almstins Verify',
  heroKicker: 'FOR BUSINESSES WITH SEVERAL WALLETS',
  heroTitle: 'Publish your addresses, encrypt and privately store them on your own website.',
  backLink: '← Back to Verify',
  brandLabel: 'Almstins',
  lightPathHint: "The site your customers already trust — we'll verify against it. Only one or two addresses? A DNS record alone is simpler — no file to host.",
  stepOneLabel: 'Step one — Add your domain',
  domainLabel: 'Your domain',
  domainPlaceholder: 'yourbusiness.com',
  getChallengeBtn: 'Start secure setup',
  addressesTitle: 'Your addresses',
  addressPlaceholder: 'Paste a wallet address',
  labelPlaceholder: 'Label (optional)',
  addRowBtn: '+ Add address',
  removeRowAria: 'Remove this address',
  csvImportBtn: 'Import from CSV',
  csvImportHint: 'A column of addresses, and an optional label column — with or without a header row.',
  csvError: "Couldn't find any addresses in that file.",
  encryptBtn: 'Encrypt & download',
  encryptingBtn: 'Encrypting…',
  encryptError: "Couldn't reach the encryption key. Try again in a moment.",
  downloadHint: 'Upload almstins-roster.enc.json to the main folder of your website — the same place as your homepage file. That keeps its address simple, which is what you’ll need for the DNS record next.',
  dnsFileUrlExample: 'If you uploaded it to the main folder, that’s: {url}',
  nextDnsLinkBtn: 'Next: point your DNS →',
  addAnotherWebpageLink: '+ Add another webpage',
  dnsPageTitle: 'Point your DNS — Almstins Verify',
  dnsPageHeroTitle: 'Point your DNS at it',
  dnsPageHeroSub: "Add one DNS record on your domain so we can find the file you published, then check to confirm it's live.",
  backToRosterLink: '← Back to your addresses',
  dnsStepTitle: 'Point to it from DNS',
  dnsStepBody: 'Add a TXT record named {record} on your domain,',
  dnsStepValue: 'with the full URL where you uploaded the file as its value.',
  checkNowBtn: 'Check now',
  checkingBtn: 'Checking…',
  outcomeProven: 'Your roster is live. Its addresses show as Listed, or as Verified once you have also passed the satoshi test for them.',
  outcomeNotListed: "Your domain is proven, but this address wasn't in the list you published.",
  outcomeUnreachable: "Couldn't fetch anything at that URL yet — DNS can take a few minutes to update.",
  outcomeMalformed: "That file isn't in a format we recognize — try re-downloading it.",
  outcomeChallengeMismatch: 'That file matches a different account.',
  outcomeInvalidDomain: 'Enter a valid domain first.',
  toWebsitesLink: 'Go to “Your websites”',
  newTitle: 'New addresses on your list: {n}',
  newBody: 'These addresses are on the list on your website, and your account doesn’t have them yet. Add them only if you put every one of them there yourself.',
  newAddBtn: 'Yes, add them',
  newNotAdded: '{n} of them could not be added: your plan’s limit is reached, or we can’t read the address.',
  loadedFromCache: 'Loaded your last published list ({time}).',
  howItWorksTitle: 'How this works',
  howItWorksItems: [
    { title: 'Encrypted before it leaves your browser', desc: "We never see your list in plain text until we decrypt it ourselves — and neither can anyone who finds the file on your site." },
    { title: 'Changes take effect instantly', desc: 'Adding or removing an address applies the moment you check again — no waiting for a scheduled recheck.' },
    { title: 'Your list stays private', desc: "Other users and visitors to your site can't see your list. Anyone who already has one of your addresses can check whether your domain lists it. Labels are not shown publicly, except a label that matches your domain name, which can become your public business name." },
    { title: 'Stale listings expire on their own', desc: 'If the file disappears from your site, or the DNS record changes, your addresses stop showing as listed on your website within 6 hours.' },
  ],
  progressTitle: 'Set up',
  progressSteps: [
    'Name your website',
    'Identify your wallets',
    'Encrypt the addresses',
    'Save it in the main folder of your website',
  ],
  tabsAriaLabel: 'Guide',
  faqTitle: 'FAQ',
  faqItems: [
    { q: 'Who is this for?', a: "Merchants or businesses with more than one or two receiving addresses. If you only have one or two, a plain DNS TXT record is simpler — no file to host, no CSV to build." },
    { q: 'Can Almstins read my address list?', a: 'Yes. Your browser encrypts the list (RSA-OAEP-4096 + AES-256-GCM) with our public key before it leaves your machine, and only Almstins holds the private key. Our server decrypts the list each time it checks your domain: when you run a check, and when our monitor rechecks it. We keep a copy of the last list that passed a check, encrypted the same way, and decrypt it only to show it back to you in the editor. When you say yes to new addresses on the list, we also save them in your account as Verify destinations, with their labels, just like addresses you add by hand.' },
    { q: 'Can anyone who finds the file on my site read it?', a: "No. The published file is exactly as public as any other file on your site — your hosting does zero authentication — but without our private key it's just noise. Nobody but Almstins can decrypt it, including anyone who stumbles across the URL." },
    { q: 'What if I add or remove an address later?', a: "Re-encrypt and re-upload the file, then check again — the new list applies immediately. There's no scheduled recheck to wait out." },
    { q: 'Are the labels I add private too?', a: "Yes, with one exception. A label is saved with its address in your account and is not shown to other users or the public. The exception: a label that matches your proven domain name (like Acme for acme.com) becomes your verified business name, which people see when they check one of your listed addresses. So don't use a personal name as a label." },
    { q: 'What happens if the file disappears from my site, or I change my DNS?', a: 'Within 6 hours, your addresses stop showing as listed on your website. One you also passed the satoshi test for goes back to Claimed. Nothing is deleted on our side: republish the file or fix the DNS record and it recovers on its own.' },
    { q: 'What format does the CSV need to be in?', a: "One column of addresses, and an optional second column for labels — with or without a header row. It's parsed entirely in your browser; the file itself is never uploaded anywhere, only the rows it produces." },
    { q: 'Does every address on my list count against my plan?', a: "Yes. When you check a list, we show you every address on it that your account doesn't have yet, and add them once you say yes, same as adding them by hand. A free account holds up to 2." },
  ],
};

const es: VerifyRosterLocale = {
  lang: 'es',
  pageTitle: 'Publicar una lista de direcciones — Almstins Verify',
  heroKicker: 'PARA NEGOCIOS CON VARIAS BILLETERAS',
  heroTitle: 'Publica tus direcciones, cífralas y guárdalas de forma privada en tu propio sitio web.',
  backLink: '← Volver a Verify',
  brandLabel: 'Almstins',
  lightPathHint: 'El sitio en el que tus clientes ya confían — lo verificaremos contra él. ¿Solo una o dos direcciones? Un registro DNS por sí solo es más simple — sin archivo que alojar.',
  stepOneLabel: 'Paso uno — Agrega tu dominio',
  domainLabel: 'Tu dominio',
  domainPlaceholder: 'tunegocio.com',
  getChallengeBtn: 'Iniciar configuración segura',
  addressesTitle: 'Tus direcciones',
  addressPlaceholder: 'Pega una dirección de billetera',
  labelPlaceholder: 'Etiqueta (opcional)',
  addRowBtn: '+ Agregar dirección',
  removeRowAria: 'Quitar esta dirección',
  csvImportBtn: 'Importar desde CSV',
  csvImportHint: 'Una columna de direcciones, y una columna de etiqueta opcional — con o sin fila de encabezado.',
  csvError: 'No encontramos ninguna dirección en ese archivo.',
  encryptBtn: 'Cifrar y descargar',
  encryptingBtn: 'Cifrando…',
  encryptError: 'No pudimos obtener la clave de cifrado. Intenta de nuevo en un momento.',
  downloadHint: 'Sube almstins-roster.enc.json a la carpeta principal de tu sitio web — el mismo lugar que el archivo de tu página de inicio. Eso mantiene su dirección simple, que es lo que necesitarás para el registro DNS a continuación.',
  dnsFileUrlExample: 'Si lo subiste a la carpeta principal, esa es: {url}',
  nextDnsLinkBtn: 'Siguiente: apunta tu DNS →',
  addAnotherWebpageLink: '+ Agregar otra página web',
  dnsPageTitle: 'Apunta tu DNS — Almstins Verify',
  dnsPageHeroTitle: 'Apunta tu DNS hacia el archivo',
  dnsPageHeroSub: 'Agrega un registro DNS en tu dominio para que podamos encontrar el archivo que publicaste, y luego comprueba que esté activo.',
  backToRosterLink: '← Volver a tus direcciones',
  dnsStepTitle: 'Apúntalo desde DNS',
  dnsStepBody: 'Agrega un registro TXT llamado {record} en tu dominio,',
  dnsStepValue: 'con la URL completa donde subiste el archivo como su valor.',
  checkNowBtn: 'Comprobar ahora',
  checkingBtn: 'Comprobando…',
  outcomeProven: 'Tu lista está activa. Sus direcciones aparecen como Publicadas, o como Verificadas cuando también pasas con ellas la prueba del satoshi.',
  outcomeNotListed: 'Tu dominio está comprobado, pero esta dirección no estaba en la lista que publicaste.',
  outcomeUnreachable: 'Aún no pudimos obtener nada de esa URL — el DNS puede tardar unos minutos en actualizarse.',
  outcomeMalformed: 'Ese archivo no tiene un formato que reconozcamos — intenta descargarlo de nuevo.',
  outcomeChallengeMismatch: 'Ese archivo corresponde a otra cuenta.',
  outcomeInvalidDomain: 'Ingresa primero un dominio válido.',
  toWebsitesLink: 'Ir a «Tus sitios web»',
  newTitle: 'Direcciones nuevas en tu lista: {n}',
  newBody: 'Estas direcciones están en la lista de tu sitio web y tu cuenta todavía no las tiene. Agrégalas solo si tú mismo pusiste cada una ahí.',
  newAddBtn: 'Sí, agregarlas',
  newNotAdded: 'No se pudieron agregar {n}: llegaste al límite de tu plan o no podemos leer la dirección.',
  loadedFromCache: 'Cargamos tu última lista publicada ({time}).',
  howItWorksTitle: 'Cómo funciona esto',
  howItWorksItems: [
    { title: 'Cifrado antes de salir de tu navegador', desc: 'Nunca vemos tu lista en texto plano hasta descifrarla nosotros mismos — y tampoco puede hacerlo nadie que encuentre el archivo en tu sitio.' },
    { title: 'Los cambios surten efecto al instante', desc: 'Agregar o quitar una dirección aplica en cuanto vuelves a comprobar — sin esperar a una revisión programada.' },
    { title: 'Tu lista permanece privada', desc: 'Otros usuarios y quienes visiten tu sitio no pueden ver tu lista. Quien ya tenga una de tus direcciones puede comprobar si tu dominio la publica. Las etiquetas no se muestran públicamente, salvo una etiqueta que coincida con el nombre de tu dominio, que puede convertirse en tu nombre de negocio público.' },
    { title: 'Las listas obsoletas caducan solas', desc: 'Si el archivo desaparece de tu sitio, o cambia el registro DNS, en un plazo de 6 horas tus direcciones dejan de mostrarse como publicadas en tu sitio web.' },
  ],
  progressTitle: 'Configuración',
  progressSteps: [
    'Nombra tu sitio web',
    'Identifica tus billeteras',
    'Cifra las direcciones',
    'Guárdalo en la carpeta principal de tu sitio web',
  ],
  tabsAriaLabel: 'Guía',
  faqTitle: 'Preguntas frecuentes',
  faqItems: [
    { q: '¿Para quién es esto?', a: 'Para comercios o negocios con más de una o dos direcciones de cobro. Si solo tienes una o dos, un registro TXT de DNS por sí solo es más simple — sin archivo que alojar, sin CSV que armar.' },
    { q: '¿Puede Almstins leer mi lista de direcciones?', a: 'Sí. Tu navegador cifra la lista (RSA-OAEP-4096 + AES-256-GCM) con nuestra clave pública antes de que salga de tu equipo, y solo Almstins tiene la clave privada. Nuestro servidor descifra la lista cada vez que comprueba tu dominio: cuando inicias una comprobación y cuando nuestro monitor lo vuelve a revisar. Guardamos una copia de la última lista que pasó una comprobación, cifrada de la misma manera, y solo la desciframos para mostrártela de nuevo en el editor. Cuando dices que sí a las direcciones nuevas de la lista, también las guardamos en tu cuenta como destinos de Verify, con sus etiquetas, igual que las direcciones que agregas a mano.' },
    { q: '¿Puede alguien que encuentre el archivo en mi sitio leerlo?', a: 'No. El archivo publicado es tan público como cualquier otro archivo de tu sitio — tu hosting no hace ninguna verificación de acceso — pero sin nuestra clave privada es solo ruido. Nadie más que Almstins puede descifrarlo, ni siquiera alguien que encuentre la URL por casualidad.' },
    { q: '¿Qué pasa si agrego o quito una dirección después?', a: 'Vuelve a cifrar y a subir el archivo, y comprueba de nuevo — la lista nueva aplica de inmediato. No hay que esperar ninguna revisión programada.' },
    { q: '¿Las etiquetas que agrego también son privadas?', a: 'Sí, con una excepción. Una etiqueta se guarda con su dirección en tu cuenta y no se muestra a otros usuarios ni al público. La excepción: una etiqueta que coincide con el nombre de tu dominio comprobado (como Acme para acme.com) se convierte en tu nombre de negocio verificado, que la gente ve cuando comprueba una de tus direcciones publicadas. Así que no uses un nombre personal como etiqueta.' },
    { q: '¿Qué pasa si el archivo desaparece de mi sitio, o cambio mi DNS?', a: 'En un plazo de 6 horas, tus direcciones dejan de mostrarse como publicadas en tu sitio web. Una con la que también pasaste la prueba del satoshi vuelve a Reclamada. Nada se borra de nuestro lado: vuelve a publicar el archivo o corrige el registro DNS y se recupera solo.' },
    { q: '¿Qué formato debe tener el CSV?', a: 'Una columna de direcciones, y una columna opcional de etiquetas — con o sin fila de encabezado. Se procesa por completo en tu navegador; el archivo en sí nunca se sube a ningún lado, solo las filas que produce.' },
    { q: '¿Cada dirección de mi lista cuenta contra mi plan?', a: 'Sí. Cuando compruebas una lista, te mostramos cada dirección que tu cuenta todavía no tiene y las agregamos cuando dices que sí, igual que si las agregaras a mano. Una cuenta gratuita admite hasta 2.' },
  ],
};

const fr: VerifyRosterLocale = {
  lang: 'fr',
  pageTitle: 'Publier une liste d’adresses — Almstins Verify',
  heroKicker: 'POUR LES ENTREPRISES AVEC PLUSIEURS PORTEFEUILLES',
  heroTitle: 'Publiez vos adresses, chiffrez-les et conservez-les en privé sur votre propre site web.',
  backLink: '← Retour à Verify',
  brandLabel: 'Almstins',
  lightPathHint: 'Le site où vos clients ont déjà confiance — nous vérifierons par rapport à lui. Seulement une ou deux adresses ? Un enregistrement DNS seul est plus simple — aucun fichier à héberger.',
  stepOneLabel: 'Étape un — Ajoutez votre domaine',
  domainLabel: 'Votre domaine',
  domainPlaceholder: 'votreentreprise.com',
  getChallengeBtn: 'Démarrer la configuration sécurisée',
  addressesTitle: 'Vos adresses',
  addressPlaceholder: 'Collez une adresse de portefeuille',
  labelPlaceholder: 'Libellé (optionnel)',
  addRowBtn: '+ Ajouter une adresse',
  removeRowAria: 'Retirer cette adresse',
  csvImportBtn: 'Importer depuis un CSV',
  csvImportHint: 'Une colonne d’adresses, et une colonne de libellé optionnelle — avec ou sans ligne d’en-tête.',
  csvError: 'Aucune adresse trouvée dans ce fichier.',
  encryptBtn: 'Chiffrer et télécharger',
  encryptingBtn: 'Chiffrement…',
  encryptError: 'Impossible de joindre la clé de chiffrement. Réessayez dans un instant.',
  downloadHint: 'Téléversez almstins-roster.enc.json dans le dossier principal de votre site web — le même endroit que le fichier de votre page d’accueil. Cela garde son adresse simple, ce dont vous aurez besoin pour l’enregistrement DNS suivant.',
  dnsFileUrlExample: 'Si vous l’avez téléversé dans le dossier principal, c’est : {url}',
  nextDnsLinkBtn: 'Suivant : pointez votre DNS →',
  addAnotherWebpageLink: '+ Ajouter une autre page web',
  dnsPageTitle: 'Pointez votre DNS — Almstins Verify',
  dnsPageHeroTitle: 'Pointez votre DNS vers le fichier',
  dnsPageHeroSub: 'Ajoutez un enregistrement DNS sur votre domaine pour que nous puissions trouver le fichier publié, puis vérifiez qu’il est actif.',
  backToRosterLink: '← Retour à vos adresses',
  dnsStepTitle: 'Pointez-y depuis le DNS',
  dnsStepBody: 'Ajoutez un enregistrement TXT nommé {record} sur votre domaine,',
  dnsStepValue: 'avec l’URL complète où vous avez téléversé le fichier comme valeur.',
  checkNowBtn: 'Vérifier maintenant',
  checkingBtn: 'Vérification…',
  outcomeProven: 'Votre liste est active. Ses adresses apparaissent comme Publiées, ou comme Vérifiées une fois que vous avez aussi réussi pour elles le test du satoshi.',
  outcomeNotListed: 'Votre domaine est prouvé, mais cette adresse ne figurait pas dans la liste publiée.',
  outcomeUnreachable: 'Rien à récupérer à cette URL pour l’instant — le DNS peut prendre quelques minutes à se propager.',
  outcomeMalformed: 'Ce fichier n’est pas dans un format reconnu — essayez de le retélécharger.',
  outcomeChallengeMismatch: 'Ce fichier correspond à un autre compte.',
  outcomeInvalidDomain: 'Entrez d’abord un domaine valide.',
  toWebsitesLink: 'Aller à « Vos sites web »',
  newTitle: 'Nouvelles adresses sur votre liste : {n}',
  newBody: 'Ces adresses sont sur la liste de votre site web et votre compte ne les a pas encore. Ajoutez-les seulement si vous les y avez toutes mises vous-même.',
  newAddBtn: 'Oui, les ajouter',
  newNotAdded: '{n} n’ont pas pu être ajoutées : la limite de votre forfait est atteinte, ou nous ne pouvons pas lire l’adresse.',
  loadedFromCache: 'Votre dernière liste publiée a été chargée ({time}).',
  howItWorksTitle: 'Comment ça marche',
  howItWorksItems: [
    { title: 'Chiffré avant de quitter votre navigateur', desc: 'Nous ne voyons jamais votre liste en clair avant de la déchiffrer nous-mêmes — et personne qui trouve le fichier sur votre site ne le peut non plus.' },
    { title: 'Les changements prennent effet instantanément', desc: 'Ajouter ou retirer une adresse s’applique dès que vous revérifiez — sans attendre une revérification programmée.' },
    { title: 'Votre liste reste privée', desc: "Les autres utilisateurs et les visiteurs de votre site ne peuvent pas voir votre liste. Quiconque possède déjà l'une de vos adresses peut contrôler si votre domaine la publie. Les libellés ne sont pas affichés publiquement, sauf un libellé qui correspond au nom de votre domaine, qui peut devenir votre nom d'entreprise public." },
    { title: 'Les listes obsolètes expirent d’elles-mêmes', desc: 'Si le fichier disparaît de votre site, ou que l’enregistrement DNS change, dans les 6 heures, vos adresses cessent d’apparaître comme publiées sur votre site web.' },
  ],
  progressTitle: 'Configuration',
  progressSteps: [
    'Nommez votre site web',
    'Identifiez vos portefeuilles',
    'Chiffrez les adresses',
    'Enregistrez-le dans le dossier principal de votre site web',
  ],
  tabsAriaLabel: 'Guide',
  faqTitle: 'FAQ',
  faqItems: [
    { q: "À qui s'adresse cet outil ?", a: "Aux commerces ou entreprises ayant plus d'une ou deux adresses de réception. Si vous n'en avez qu'une ou deux, un enregistrement TXT DNS seul est plus simple — aucun fichier à héberger, aucun CSV à préparer." },
    { q: 'Almstins peut-il lire ma liste d’adresses ?', a: "Oui. Votre navigateur chiffre la liste (RSA-OAEP-4096 + AES-256-GCM) avec notre clé publique avant qu'elle ne quitte votre machine, et seul Almstins détient la clé privée. Notre serveur déchiffre la liste chaque fois qu'il vérifie votre domaine : quand vous lancez une vérification, et quand notre surveillance le revérifie. Nous gardons une copie de la dernière liste qui a passé une vérification, chiffrée de la même façon, et nous ne la déchiffrons que pour vous la montrer à nouveau dans l'éditeur. Quand vous dites oui aux nouvelles adresses de la liste, nous les enregistrons aussi dans votre compte comme destinations Verify, avec leurs libellés, comme les adresses que vous ajoutez à la main." },
    { q: 'Quelqu’un qui trouve le fichier sur mon site peut-il le lire ?', a: "Non. Le fichier publié est aussi public que n'importe quel autre fichier de votre site — votre hébergeur ne fait aucune vérification d'accès — mais sans notre clé privée, ce n'est que du bruit. Personne d'autre qu'Almstins ne peut le déchiffrer, même quelqu'un qui tombe sur l'URL par hasard." },
    { q: "Que se passe-t-il si j'ajoute ou retire une adresse plus tard ?", a: "Rechiffrez et retéléversez le fichier, puis vérifiez à nouveau — la nouvelle liste s'applique immédiatement. Aucune revérification programmée à attendre." },
    { q: 'Les libellés que j’ajoute sont-ils aussi privés ?', a: "Oui, à une exception près. Un libellé est enregistré avec son adresse dans votre compte et n'est pas montré aux autres utilisateurs ni au public. L'exception : un libellé qui correspond au nom de votre domaine prouvé (comme Acme pour acme.com) devient votre nom d'entreprise vérifié, que l'on voit en contrôlant l'une de vos adresses publiées. N'utilisez donc pas un nom personnel comme libellé." },
    { q: 'Que se passe-t-il si le fichier disparaît de mon site, ou si je change mon DNS ?', a: "Dans les 6 heures, vos adresses cessent d'apparaître comme publiées sur votre site web. Une adresse pour laquelle vous avez aussi réussi le test du satoshi redevient Revendiquée. Rien n'est supprimé de notre côté : republiez le fichier ou corrigez l'enregistrement DNS et tout se rétablit de soi-même." },
    { q: 'Quel format doit avoir le CSV ?', a: "Une colonne d'adresses, et une colonne de libellés optionnelle — avec ou sans ligne d'en-tête. Il est traité entièrement dans votre navigateur ; le fichier lui-même n'est jamais téléversé nulle part, seules les lignes qu'il produit le sont." },
    { q: 'Chaque adresse de ma liste compte-t-elle dans mon forfait ?', a: "Oui. Quand vous vérifiez une liste, nous vous montrons chaque adresse que votre compte n'a pas encore, et nous les ajoutons quand vous dites oui, comme si vous les ajoutiez à la main. Un compte gratuit en contient jusqu'à 2." },
  ],
};

const MAP: Record<Lang, VerifyRosterLocale> = { en, es, fr };

export function getVerifyRoster(lang: Lang): VerifyRosterLocale {
  return MAP[lang] ?? MAP.en;
}
