// Verify, one account per website: the "Your websites" part of the dashboard
// (src/components/verify/website/), what "Verify now" answers, and the page the emailed links open
// (src/pages/verify/website.astro). EN, ES, FR.
// {site} is the website, {date} a day, {email} an address, {wallet} a shortened wallet, {chain} a network.
// No text here may say who another account is.

import type { Lang } from '@/lib/i18n/locale';

type Kind = 'move' | 'release' | 'wallet' | 'email';

export interface VerifyWebsiteCopy {
  lang: Lang;
  heading: string;
  /** Setting up a website. */
  setupTitle: string;
  setupBody: string;
  /** For a website that was proven before this was asked. */
  setupBodyShown: string;
  walletTitle: string;
  walletBody: string;
  phrase: string;
  secondWallet: string;
  secondWalletHint: string;
  addressLabel: string;
  networkLabel: string;
  next: string;
  testIntro: string;
  testIntroCurrent: string;
  onlyHere: string;
  walletShown: string;
  otherWallet: string;
  emailTitle: string;
  emailBody: string;
  firstEmail: string;
  firstEmailAtSite: string;
  noFirstEmail: string;
  secondEmailLabel: string;
  secondEmailHint: string;
  invite: string;
  asked: string;
  accepted: string;
  declined: string;
  otherEmail: string;
  codeTitle: string;
  codeBody: string;
  codeValue: string;
  checkSite: string;
  siteProven: string;
  forget: string;
  /** Somebody else has it. */
  takenTitle: string;
  takenBody: string;
  takenMove: string;
  /** A website of this account. */
  since: string;
  controlWallet: string;
  secondControlWallet: string;
  secondEmail: string;
  noSecondEmail: string;
  codeGone: string;
  changeWallet: string;
  changeSecondWallet: string;
  addWallet: string;
  changeEmail: string;
  release: string;
  /** A request. */
  changeTitle: Record<Kind, string>;
  changeBody: string;
  showWalletTitle: string;
  showWalletBody: string;
  walletsShown: string;
  walletsDone: string;
  newWalletTitle: string;
  newEmailTitle: string;
  confirmTitle: string;
  confirmBody: string;
  confirmBodySite: string;
  emailBoth: string;
  emailedBoth: string;
  codeIsThere: string;
  confirmed: string;
  waitsUntil: string;
  waitsForEmail: string;
  allDone: string;
  drop: string;
  stop: string;
  stopBody: string;
  incomingTitle: string;
  incomingTitleSoon: string;
  incomingBody: string;
  working: string;
  /** Refusals, by the code the API answers with. */
  errors: Record<string, string>;
  /** What "Verify now" answers. */
  outcomeTaken: string;
  outcomeSetup: string;
  outcomeUnknown: string;
  /** The page the emailed links open. */
  page: {
    title: string;
    inviteTitle: string; inviteBody: string; yes: string; no: string;
    acceptedTitle: string; acceptedBody: string;
    declinedTitle: string; declinedBody: string;
    confirmTitle: Record<'move' | 'release', string>; confirmBody: Record<'move' | 'release', string>; confirm: string;
    confirmedTitle: string; confirmedBody: string;
    stopTitle: string; stopBody: string; stop: string;
    stoppedTitle: string; stoppedBody: string;
    overTitle: string; overBody: string;
    failed: string;
    toDashboard: string;
  };
}

const en: VerifyWebsiteCopy = {
  lang: 'en',
  heading: 'Your websites',
  setupTitle: 'Set up {site}',
  setupBody: 'Before {site} shows next to your wallets, choose what controls it here. Someone who breaks into your website can’t take it to another account without these.',
  setupBodyShown: '{site} shows next to your wallets already. Choose what controls it here, so that someone who breaks into your website can’t take it to another account.',
  walletTitle: 'Your control wallet',
  walletBody: 'Pick a wallet whose recovery phrase you hold. Nobody can move the website to another account without it. It doesn’t have to take payments from customers, we never show it to anyone, and your other wallets can change as often as you like.',
  phrase: 'Keep its recovery phrase safe. If you lose it, nobody can replace the wallet for you, and that includes us.',
  secondWallet: 'Add a second control wallet',
  secondWalletHint: 'Optional. With two, every change needs both. You can also add one later.',
  addressLabel: 'Wallet address',
  networkLabel: 'Network',
  next: 'Continue',
  testIntro: 'Show that the wallet is yours with the satoshi test: you send a small, exact amount from it back to itself. The coins stay in your wallet, and you pay only the normal network fee.',
  testIntroCurrent: 'Show ownership of the wallet with the satoshi test: you send a small, exact amount from it back to itself. The coins stay in the wallet, and you pay only the normal network fee.',
  onlyHere: 'Only send an amount you see on this page yourself. If somebody gives you an amount to send, they are trying to take your website.',
  walletShown: '✓ {wallet} on {chain}',
  otherWallet: 'Use another wallet',
  emailTitle: 'Two email addresses',
  emailBody: 'Every warning about this website goes to both. Neither can be at {site}, and they have to be two different mailboxes.',
  firstEmail: 'The first is {email}, which you sign in with.',
  firstEmailAtSite: 'You sign in with {email}, which is at the website itself. Someone who breaks into the website could read that mailbox too, so set {site} up from an account with another address.',
  noFirstEmail: 'Your account has no email address to sign in with, so it can’t hold a website.',
  secondEmailLabel: 'Second address',
  secondEmailHint: 'Another one of yours, or one of someone you trust. They get an email and have to say yes.',
  invite: 'Send the invitation',
  asked: 'We emailed {email} and are waiting for a yes.',
  accepted: '✓ {email} said yes.',
  declined: '{email} said no. Name another address.',
  otherEmail: 'Use another address',
  codeTitle: 'Your code on the website',
  codeBody: 'Your code has to be on {site}: in the almstins-verify.json file, in an encrypted list, or in a DNS TXT record named _almstins-verify.{site} with this value:',
  codeValue: 'Your code',
  checkSite: 'Check the website',
  siteProven: '✓ {site} is yours.',
  forget: 'Stop setting this up',
  takenTitle: 'Another account has {site}',
  takenBody: 'Another account has already proven this website, so its owner has to release it first. If the website is yours, you can move it here: you show ownership of its control wallet, and confirm from one of its two email addresses or with your code on the website. The move takes 14 days, and we email the owner.',
  takenMove: 'Move it to this account',
  since: 'Yours since {date}',
  controlWallet: 'Control wallet: {wallet} on {chain}',
  secondControlWallet: 'Second control wallet: {wallet} on {chain}',
  secondEmail: 'Second email address: {email}',
  noSecondEmail: 'This website has no second email address. Name one, so that a warning never depends on one mailbox.',
  codeGone: 'We can’t find your code on the website right now, so it doesn’t show next to your wallets. It is still yours.',
  changeWallet: 'Change the control wallet',
  changeSecondWallet: 'Change the second control wallet',
  addWallet: 'Add a second control wallet',
  changeEmail: 'Change the second email address',
  release: 'Let this website go',
  changeTitle: {
    move: 'Moving {site} to this account',
    release: 'Letting {site} go',
    wallet: 'New control wallet for {site}',
    email: 'New second email address for {site}',
  },
  changeBody: 'Once the steps below are done, it takes 14 days. We email both of the website’s addresses at the start, after a week, and when it is done.',
  showWalletTitle: 'Show ownership of the current control wallet',
  showWalletBody: 'This is the wallet that controls {site} today. If it has two, show both.',
  walletsShown: '{shown} of {needed} control wallets shown.',
  walletsDone: '✓ You showed the current control wallet.',
  newWalletTitle: 'Show ownership of the new wallet',
  newEmailTitle: 'Name the new address',
  confirmTitle: 'Confirm it',
  confirmBody: 'Confirm from one of the website’s two email addresses, or with your code on the website.',
  confirmBodySite: 'Confirm with your code on the website.',
  emailBoth: 'Email both addresses',
  emailedBoth: 'We emailed both addresses. Press Confirm in either email.',
  codeIsThere: 'My code is on the website',
  confirmed: '✓ Confirmed.',
  waitsUntil: 'All steps are done. It happens on {date}, unless it is stopped before then.',
  waitsForEmail: 'All steps are done. The 14 days start as soon as the first email is out.',
  allDone: 'All steps are done, but another request for {site} is still waiting. Yours can start when that one is over.',
  drop: 'Cancel this request',
  stop: 'Stop it',
  stopBody: 'To stop it, show ownership of the control wallet again. If the website has two, show both.',
  incomingTitle: '{site} moves to another account on {date}',
  incomingTitleSoon: 'Another account asks for {site}',
  incomingBody: 'Someone showed ownership of your control wallet, and the move was confirmed by email or on the website. If that was you, there is nothing to do. If it wasn’t, stop it now, then change the control wallet: someone else may have it.',
  working: 'One moment…',
  errors: {
    invalid_domain: 'That doesn’t look like a website. Type it like example.com.',
    website_taken: 'Another account has already proven this website; its owner has to release it first.',
    too_many: 'You are setting up many websites at once. Finish or stop one first.',
    own_website: 'This website is already yours.',
    invalid_address: 'That doesn’t look like a wallet address. Copy it again from your wallet.',
    wrong_network: 'That address is for another network. Pick the network it belongs to.',
    unsupported_rail: 'We can’t run the test on that network yet. Use another wallet.',
    same_wallet: 'This is the same wallet as before. Use a different one.',
    not_control_wallet: 'You passed the test, but this isn’t the wallet that controls {site}. Try the right one.',
    invalid: 'That doesn’t look like an email address.',
    at_website: 'That address is at the website itself. Someone who breaks into the website could read it too, so use another one.',
    same_mailbox: 'That is the mailbox you sign in with. The second one has to be a different mailbox.',
    rate_limited: 'That’s enough invitations for today. Try again tomorrow.',
    wallets_first: 'Show the control wallet first.',
    wait: 'We emailed them already. Wait a few minutes before you ask again.',
    no_email: 'This website has no email addresses left. Confirm with your code on the website.',
    not_seen: 'We didn’t find your code on {site}. Put it there, then check again. A DNS change can take a while to show.',
    not_ready: 'First finish the control wallet and both email addresses.',
    failed: 'That didn’t work. Try again in a moment.',
  },
  outcomeTaken: 'Another account has already proven this website; its owner has to release it first. See “Your websites” on your Verify dashboard if it is yours.',
  outcomeSetup: 'We found your code. One step is left: choose the control wallet and the two email addresses for this website, under “Your websites” on your Verify dashboard.',
  outcomeUnknown: 'We couldn’t tell whether another account has this website, so we recorded nothing. Try again in a few minutes.',
  page: {
    title: 'Your website on Almstins Verify',
    inviteTitle: 'Be the second email address for {site}?',
    inviteBody: 'If you agree, we email you when someone asks to move {site} to another Almstins account, or to change what controls it, and you can confirm a move. You can stop these emails at any time.',
    yes: 'Yes, I agree',
    no: 'No',
    acceptedTitle: 'Thank you',
    acceptedBody: 'This address is now the second one for {site}.',
    declinedTitle: 'You said no',
    declinedBody: 'We won’t use this address for {site}.',
    confirmTitle: { move: 'Let {site} move to another account?', release: 'Let {site} go?' },
    confirmBody: {
      move: 'If you confirm, {site} moves to another Almstins account in 14 days. Confirm only if you know who asked for it and why.',
      release: 'If you confirm, {site} leaves its Almstins account in 14 days, and any account can then prove it. Confirm only if you know who asked for it and why.',
    },
    confirm: 'Confirm',
    confirmedTitle: 'Confirmed',
    confirmedBody: 'The 14 days can start now. We email both of the website’s addresses when they do.',
    stopTitle: 'Stop the emails about {site}?',
    stopBody: 'This address will no longer be the second one for {site}, and we ask its owner to name another.',
    stop: 'Stop the emails',
    stoppedTitle: 'Stopped',
    stoppedBody: 'We won’t write to this address about {site} any more.',
    overTitle: 'This link no longer works',
    overBody: 'It was used already, it is too old, or it is incomplete.',
    failed: 'We couldn’t save that. Try again in a moment.',
    toDashboard: 'Open Almstins Verify',
  },
};

const es: VerifyWebsiteCopy = {
  lang: 'es',
  heading: 'Tus sitios web',
  setupTitle: 'Configura {site}',
  setupBody: 'Antes de que {site} aparezca junto a tus billeteras, elige qué lo controla aquí. Quien entre por la fuerza en tu sitio web no puede llevárselo a otra cuenta sin esto.',
  setupBodyShown: '{site} ya aparece junto a tus billeteras. Elige qué lo controla aquí, para que quien entre por la fuerza en tu sitio web no pueda llevárselo a otra cuenta.',
  walletTitle: 'Tu billetera de control',
  walletBody: 'Elige una billetera de la que tengas la frase de recuperación. Sin ella, nadie puede mover el sitio web a otra cuenta. No hace falta que reciba pagos de clientes, nunca se la mostramos a nadie y tus demás billeteras pueden cambiar cuando quieras.',
  phrase: 'Guarda bien su frase de recuperación. Si la pierdes, nadie puede reemplazar la billetera por ti, y nosotros tampoco.',
  secondWallet: 'Añadir una segunda billetera de control',
  secondWalletHint: 'Opcional. Con dos, cada cambio necesita ambas. También puedes añadirla más adelante.',
  addressLabel: 'Dirección de la billetera',
  networkLabel: 'Red',
  next: 'Continuar',
  testIntro: 'Demuestra que la billetera es tuya con la prueba del satoshi: envías una cantidad pequeña y exacta desde ella a ella misma. Las monedas se quedan en tu billetera y solo pagas la comisión normal de la red.',
  testIntroCurrent: 'Demuestra que eres dueño de la billetera con la prueba del satoshi: envías una cantidad pequeña y exacta desde ella a ella misma. Las monedas se quedan en la billetera y solo pagas la comisión normal de la red.',
  onlyHere: 'Envía solo una cantidad que tú mismo veas en esta página. Si alguien te da una cantidad para enviar, está intentando quedarse con tu sitio web.',
  walletShown: '✓ {wallet} en {chain}',
  otherWallet: 'Usar otra billetera',
  emailTitle: 'Dos direcciones de correo',
  emailBody: 'Cada aviso sobre este sitio web llega a las dos. Ninguna puede ser de {site}, y tienen que ser dos buzones distintos.',
  firstEmail: 'La primera es {email}, con la que inicias sesión.',
  firstEmailAtSite: 'Inicias sesión con {email}, que es una dirección del propio sitio web. Quien entre en el sitio web también podría leer ese buzón, así que configura {site} desde una cuenta con otra dirección.',
  noFirstEmail: 'Tu cuenta no tiene una dirección de correo para iniciar sesión, así que no puede tener un sitio web.',
  secondEmailLabel: 'Segunda dirección',
  secondEmailHint: 'Otra tuya, o la de alguien de confianza. Recibirá un correo y tiene que decir que sí.',
  invite: 'Enviar la invitación',
  asked: 'Escribimos a {email} y esperamos su sí.',
  accepted: '✓ {email} dijo que sí.',
  declined: '{email} dijo que no. Elige otra dirección.',
  otherEmail: 'Usar otra dirección',
  codeTitle: 'Tu código en el sitio web',
  codeBody: 'Tu código tiene que estar en {site}: en el archivo almstins-verify.json, en una lista cifrada o en un registro TXT de DNS llamado _almstins-verify.{site} con este valor:',
  codeValue: 'Tu código',
  checkSite: 'Comprobar el sitio web',
  siteProven: '✓ {site} es tuyo.',
  forget: 'Dejar de configurarlo',
  takenTitle: 'Otra cuenta tiene {site}',
  takenBody: 'Otra cuenta ya demostró este sitio web, así que su dueño tiene que liberarlo primero. Si el sitio web es tuyo, puedes traerlo aquí: demuestras que eres dueño de su billetera de control y lo confirmas desde una de sus dos direcciones de correo o con tu código en el sitio web. El traslado tarda 14 días y avisamos al dueño por correo.',
  takenMove: 'Moverlo a esta cuenta',
  since: 'Tuyo desde el {date}',
  controlWallet: 'Billetera de control: {wallet} en {chain}',
  secondControlWallet: 'Segunda billetera de control: {wallet} en {chain}',
  secondEmail: 'Segunda dirección de correo: {email}',
  noSecondEmail: 'Este sitio web no tiene una segunda dirección de correo. Elige una, para que un aviso nunca dependa de un solo buzón.',
  codeGone: 'Ahora mismo no encontramos tu código en el sitio web, así que no aparece junto a tus billeteras. Sigue siendo tuyo.',
  changeWallet: 'Cambiar la billetera de control',
  changeSecondWallet: 'Cambiar la segunda billetera de control',
  addWallet: 'Añadir una segunda billetera de control',
  changeEmail: 'Cambiar la segunda dirección de correo',
  release: 'Liberar este sitio web',
  changeTitle: {
    move: 'Mover {site} a esta cuenta',
    release: 'Liberar {site}',
    wallet: 'Nueva billetera de control para {site}',
    email: 'Nueva segunda dirección de correo para {site}',
  },
  changeBody: 'Cuando los pasos de abajo estén hechos, tarda 14 días. Escribimos a las dos direcciones del sitio web al empezar, después de una semana y al terminar.',
  showWalletTitle: 'Demuestra que eres dueño de la billetera de control actual',
  showWalletBody: 'Es la billetera que controla {site} hoy. Si tiene dos, demuestra ambas.',
  walletsShown: '{shown} de {needed} billeteras de control demostradas.',
  walletsDone: '✓ Demostraste la billetera de control actual.',
  newWalletTitle: 'Demuestra que eres dueño de la nueva billetera',
  newEmailTitle: 'Elige la nueva dirección',
  confirmTitle: 'Confírmalo',
  confirmBody: 'Confirma desde una de las dos direcciones de correo del sitio web, o con tu código en el sitio web.',
  confirmBodySite: 'Confirma con tu código en el sitio web.',
  emailBoth: 'Escribir a las dos direcciones',
  emailedBoth: 'Escribimos a las dos direcciones. Pulsa Confirmar en cualquiera de los dos correos.',
  codeIsThere: 'Mi código está en el sitio web',
  confirmed: '✓ Confirmado.',
  waitsUntil: 'Todos los pasos están hechos. Ocurre el {date}, a menos que se detenga antes.',
  waitsForEmail: 'Todos los pasos están hechos. Los 14 días empiezan en cuanto salga el primer correo.',
  allDone: 'Todos los pasos están hechos, pero otra solicitud sobre {site} sigue en espera. La tuya puede empezar cuando esa termine.',
  drop: 'Cancelar esta solicitud',
  stop: 'Detenerlo',
  stopBody: 'Para detenerlo, demuestra otra vez que eres dueño de la billetera de control. Si el sitio web tiene dos, demuestra ambas.',
  incomingTitle: '{site} pasa a otra cuenta el {date}',
  incomingTitleSoon: 'Otra cuenta pide {site}',
  incomingBody: 'Alguien demostró ser dueño de tu billetera de control, y el traslado se confirmó por correo o en el sitio web. Si fuiste tú, no tienes que hacer nada. Si no, detenlo ahora y después cambia la billetera de control: es posible que otra persona la tenga.',
  working: 'Un momento…',
  errors: {
    invalid_domain: 'Eso no parece un sitio web. Escríbelo como ejemplo.com.',
    website_taken: 'Otra cuenta ya demostró este sitio web; su dueño tiene que liberarlo primero.',
    too_many: 'Estás configurando muchos sitios web a la vez. Termina o deja uno primero.',
    own_website: 'Este sitio web ya es tuyo.',
    invalid_address: 'Eso no parece una dirección de billetera. Cópiala otra vez desde tu billetera.',
    wrong_network: 'Esa dirección es de otra red. Elige la red a la que pertenece.',
    unsupported_rail: 'Todavía no podemos hacer la prueba en esa red. Usa otra billetera.',
    same_wallet: 'Es la misma billetera de antes. Usa otra distinta.',
    not_control_wallet: 'Pasaste la prueba, pero esta no es la billetera que controla {site}. Prueba con la correcta.',
    invalid: 'Eso no parece una dirección de correo.',
    at_website: 'Esa dirección es del propio sitio web. Quien entre en el sitio web también podría leerla, así que usa otra.',
    same_mailbox: 'Es el buzón con el que inicias sesión. La segunda dirección tiene que ser otro buzón.',
    rate_limited: 'Ya son suficientes invitaciones por hoy. Inténtalo de nuevo mañana.',
    wallets_first: 'Demuestra primero la billetera de control.',
    wait: 'Ya les escribimos. Espera unos minutos antes de volver a pedirlo.',
    no_email: 'Este sitio web ya no tiene direcciones de correo. Confirma con tu código en el sitio web.',
    not_seen: 'No encontramos tu código en {site}. Ponlo ahí y vuelve a comprobar. Un cambio de DNS puede tardar en verse.',
    not_ready: 'Termina primero la billetera de control y las dos direcciones de correo.',
    failed: 'No funcionó. Inténtalo de nuevo en un momento.',
  },
  outcomeTaken: 'Otra cuenta ya demostró este sitio web; su dueño tiene que liberarlo primero. Si es tuyo, mira «Tus sitios web» en tu panel de Verify.',
  outcomeSetup: 'Encontramos tu código. Falta un paso: elige la billetera de control y las dos direcciones de correo de este sitio web, en «Tus sitios web» de tu panel de Verify.',
  outcomeUnknown: 'No pudimos saber si otra cuenta tiene este sitio web, así que no registramos nada. Inténtalo de nuevo en unos minutos.',
  page: {
    title: 'Tu sitio web en Almstins Verify',
    inviteTitle: '¿Ser la segunda dirección de correo de {site}?',
    inviteBody: 'Si aceptas, te escribiremos cuando alguien pida mover {site} a otra cuenta de Almstins o cambiar lo que lo controla, y podrás confirmar un traslado. Puedes dejar de recibir estos correos cuando quieras.',
    yes: 'Sí, acepto',
    no: 'No',
    acceptedTitle: 'Gracias',
    acceptedBody: 'Esta dirección ya es la segunda de {site}.',
    declinedTitle: 'Dijiste que no',
    declinedBody: 'No usaremos esta dirección para {site}.',
    confirmTitle: { move: '¿Dejar que {site} pase a otra cuenta?', release: '¿Liberar {site}?' },
    confirmBody: {
      move: 'Si confirmas, {site} pasa a otra cuenta de Almstins en 14 días. Confirma solo si sabes quién lo pidió y por qué.',
      release: 'Si confirmas, {site} sale de su cuenta de Almstins en 14 días y después cualquier cuenta puede demostrarlo. Confirma solo si sabes quién lo pidió y por qué.',
    },
    confirm: 'Confirmar',
    confirmedTitle: 'Confirmado',
    confirmedBody: 'Los 14 días ya pueden empezar. Escribimos a las dos direcciones del sitio web cuando empiecen.',
    stopTitle: '¿Dejar de recibir correos sobre {site}?',
    stopBody: 'Esta dirección dejará de ser la segunda de {site}, y le pediremos a su dueño que elija otra.',
    stop: 'Dejar de recibir los correos',
    stoppedTitle: 'Listo',
    stoppedBody: 'No volveremos a escribir a esta dirección sobre {site}.',
    overTitle: 'Este enlace ya no funciona',
    overBody: 'Ya se usó, es demasiado antiguo o está incompleto.',
    failed: 'No pudimos guardarlo. Inténtalo de nuevo en un momento.',
    toDashboard: 'Abrir Almstins Verify',
  },
};

const fr: VerifyWebsiteCopy = {
  lang: 'fr',
  heading: 'Vos sites web',
  setupTitle: 'Configurer {site}',
  setupBody: 'Avant que {site} s’affiche à côté de vos portefeuilles, choisissez ce qui le contrôle ici. Une personne qui pirate votre site web ne peut pas l’emporter vers un autre compte sans cela.',
  setupBodyShown: '{site} s’affiche déjà à côté de vos portefeuilles. Choisissez ce qui le contrôle ici, pour que quelqu’un qui s’introduit dans votre site web ne puisse pas l’emporter vers un autre compte.',
  walletTitle: 'Votre portefeuille de contrôle',
  walletBody: 'Choisissez un portefeuille dont vous détenez la phrase de récupération. Sans lui, personne ne peut déplacer le site web vers un autre compte. Il n’a pas besoin de recevoir les paiements de vos clients, nous ne le montrons jamais à personne, et vos autres portefeuilles peuvent changer aussi souvent que vous le voulez.',
  phrase: 'Gardez bien sa phrase de récupération. Si vous la perdez, personne ne peut remplacer le portefeuille pour vous, nous non plus.',
  secondWallet: 'Ajouter un deuxième portefeuille de contrôle',
  secondWalletHint: 'Facultatif. Avec deux, chaque changement demande les deux. Vous pouvez aussi l’ajouter plus tard.',
  addressLabel: 'Adresse du portefeuille',
  networkLabel: 'Réseau',
  next: 'Continuer',
  testIntro: 'Prouvez que le portefeuille est à vous avec le test du satoshi : vous envoyez un petit montant exact de ce portefeuille vers lui-même. Les fonds restent dans votre portefeuille et vous ne payez que les frais de réseau habituels.',
  testIntroCurrent: 'Prouvez que vous possédez le portefeuille avec le test du satoshi : vous envoyez un petit montant exact de ce portefeuille vers lui-même. Les fonds restent dans le portefeuille et vous ne payez que les frais de réseau habituels.',
  onlyHere: 'N’envoyez qu’un montant que vous voyez vous-même sur cette page. Si quelqu’un vous donne un montant à envoyer, il essaie de prendre votre site web.',
  walletShown: '✓ {wallet} sur {chain}',
  otherWallet: 'Utiliser un autre portefeuille',
  emailTitle: 'Deux adresses e-mail',
  emailBody: 'Chaque avertissement sur ce site web arrive aux deux. Aucune ne peut être une adresse de {site}, et il faut deux boîtes différentes.',
  firstEmail: 'La première est {email}, avec laquelle vous vous connectez.',
  firstEmailAtSite: 'Vous vous connectez avec {email}, qui est une adresse du site web lui-même. Une personne qui pirate le site web pourrait aussi lire cette boîte : configurez {site} depuis un compte qui a une autre adresse.',
  noFirstEmail: 'Votre compte n’a pas d’adresse e-mail de connexion, il ne peut donc pas détenir un site web.',
  secondEmailLabel: 'Deuxième adresse',
  secondEmailHint: 'Une autre adresse à vous, ou celle d’une personne de confiance. Elle reçoit un e-mail et doit dire oui.',
  invite: 'Envoyer l’invitation',
  asked: 'Nous avons écrit à {email} et nous attendons son oui.',
  accepted: '✓ {email} a dit oui.',
  declined: '{email} a dit non. Choisissez une autre adresse.',
  otherEmail: 'Utiliser une autre adresse',
  codeTitle: 'Votre code sur le site web',
  codeBody: 'Votre code doit se trouver sur {site} : dans le fichier almstins-verify.json, dans une liste chiffrée, ou dans un enregistrement DNS TXT nommé _almstins-verify.{site} avec cette valeur :',
  codeValue: 'Votre code',
  checkSite: 'Vérifier le site web',
  siteProven: '✓ {site} est à vous.',
  forget: 'Arrêter la configuration',
  takenTitle: 'Un autre compte détient {site}',
  takenBody: 'Un autre compte a déjà prouvé ce site web : son propriétaire doit d’abord le libérer. Si le site web est à vous, vous pouvez le déplacer ici : vous prouvez que vous possédez son portefeuille de contrôle, et vous confirmez depuis l’une de ses deux adresses e-mail ou avec votre code sur le site web. Le déplacement prend 14 jours, et nous écrivons au propriétaire.',
  takenMove: 'Le déplacer vers ce compte',
  since: 'À vous depuis le {date}',
  controlWallet: 'Portefeuille de contrôle : {wallet} sur {chain}',
  secondControlWallet: 'Deuxième portefeuille de contrôle : {wallet} sur {chain}',
  secondEmail: 'Deuxième adresse e-mail : {email}',
  noSecondEmail: 'Ce site web n’a pas de deuxième adresse e-mail. Choisissez-en une, pour qu’un avertissement ne dépende jamais d’une seule boîte.',
  codeGone: 'Nous ne trouvons pas votre code sur le site web en ce moment, il ne s’affiche donc pas à côté de vos portefeuilles. Il est toujours à vous.',
  changeWallet: 'Changer le portefeuille de contrôle',
  changeSecondWallet: 'Changer le deuxième portefeuille de contrôle',
  addWallet: 'Ajouter un deuxième portefeuille de contrôle',
  changeEmail: 'Changer la deuxième adresse e-mail',
  release: 'Libérer ce site web',
  changeTitle: {
    move: 'Déplacer {site} vers ce compte',
    release: 'Libérer {site}',
    wallet: 'Nouveau portefeuille de contrôle pour {site}',
    email: 'Nouvelle deuxième adresse e-mail pour {site}',
  },
  changeBody: 'Une fois les étapes ci-dessous terminées, il faut 14 jours. Nous écrivons aux deux adresses du site web au début, après une semaine et à la fin.',
  showWalletTitle: 'Prouvez que vous possédez le portefeuille de contrôle actuel',
  showWalletBody: 'C’est le portefeuille qui contrôle {site} aujourd’hui. S’il y en a deux, prouvez les deux.',
  walletsShown: '{shown} portefeuille(s) de contrôle sur {needed} prouvé(s).',
  walletsDone: '✓ Vous avez prouvé le portefeuille de contrôle actuel.',
  newWalletTitle: 'Prouvez que vous possédez le nouveau portefeuille',
  newEmailTitle: 'Choisissez la nouvelle adresse',
  confirmTitle: 'Confirmez',
  confirmBody: 'Confirmez depuis l’une des deux adresses e-mail du site web, ou avec votre code sur le site web.',
  confirmBodySite: 'Confirmez avec votre code sur le site web.',
  emailBoth: 'Écrire aux deux adresses',
  emailedBoth: 'Nous avons écrit aux deux adresses. Appuyez sur Confirmer dans l’un des deux e-mails.',
  codeIsThere: 'Mon code est sur le site web',
  confirmed: '✓ Confirmé.',
  waitsUntil: 'Toutes les étapes sont terminées. Cela se fera le {date}, sauf si c’est arrêté avant.',
  waitsForEmail: 'Toutes les étapes sont terminées. Les 14 jours commencent dès que le premier e-mail est parti.',
  allDone: 'Toutes les étapes sont terminées, mais une autre demande pour {site} est encore en attente. La vôtre pourra commencer quand celle-ci sera finie.',
  drop: 'Annuler cette demande',
  stop: 'L’arrêter',
  stopBody: 'Pour l’arrêter, prouvez à nouveau que vous possédez le portefeuille de contrôle. Si le site web en a deux, prouvez les deux.',
  incomingTitle: '{site} passe à un autre compte le {date}',
  incomingTitleSoon: 'Un autre compte demande {site}',
  incomingBody: 'Quelqu’un a prouvé qu’il possède votre portefeuille de contrôle, et le déplacement a été confirmé par e-mail ou sur le site web. Si c’est vous, vous n’avez rien à faire. Sinon, arrêtez-le maintenant, puis changez le portefeuille de contrôle : quelqu’un d’autre l’a peut-être.',
  working: 'Un instant…',
  errors: {
    invalid_domain: 'Cela ne ressemble pas à un site web. Écrivez-le comme exemple.com.',
    website_taken: 'Un autre compte a déjà prouvé ce site web ; son propriétaire doit d’abord le libérer.',
    too_many: 'Vous configurez beaucoup de sites web à la fois. Terminez-en ou arrêtez-en un d’abord.',
    own_website: 'Ce site web est déjà à vous.',
    invalid_address: 'Cela ne ressemble pas à une adresse de portefeuille. Copiez-la à nouveau depuis votre portefeuille.',
    wrong_network: 'Cette adresse est pour un autre réseau. Choisissez le réseau auquel elle appartient.',
    unsupported_rail: 'Nous ne pouvons pas encore faire le test sur ce réseau. Utilisez un autre portefeuille.',
    same_wallet: 'C’est le même portefeuille qu’avant. Utilisez-en un autre.',
    not_control_wallet: 'Vous avez réussi le test, mais ce n’est pas le portefeuille qui contrôle {site}. Essayez avec le bon.',
    invalid: 'Cela ne ressemble pas à une adresse e-mail.',
    at_website: 'Cette adresse est une adresse du site web lui-même. Une personne qui pirate le site web pourrait aussi la lire : utilisez-en une autre.',
    same_mailbox: 'C’est la boîte avec laquelle vous vous connectez. La deuxième doit être une boîte différente.',
    rate_limited: 'Cela fait assez d’invitations pour aujourd’hui. Réessayez demain.',
    wallets_first: 'Prouvez d’abord le portefeuille de contrôle.',
    wait: 'Nous leur avons déjà écrit. Attendez quelques minutes avant de redemander.',
    no_email: 'Ce site web n’a plus d’adresse e-mail. Confirmez avec votre code sur le site web.',
    not_seen: 'Nous n’avons pas trouvé votre code sur {site}. Mettez-le, puis vérifiez à nouveau. Un changement de DNS peut mettre du temps à apparaître.',
    not_ready: 'Terminez d’abord le portefeuille de contrôle et les deux adresses e-mail.',
    failed: 'Cela n’a pas marché. Réessayez dans un instant.',
  },
  outcomeTaken: 'Un autre compte a déjà prouvé ce site web ; son propriétaire doit d’abord le libérer. S’il est à vous, voyez « Vos sites web » dans votre tableau de bord Verify.',
  outcomeSetup: 'Nous avons trouvé votre code. Il reste une étape : choisissez le portefeuille de contrôle et les deux adresses e-mail de ce site web, sous « Vos sites web » dans votre tableau de bord Verify.',
  outcomeUnknown: 'Nous n’avons pas pu savoir si un autre compte détient ce site web, donc nous n’avons rien enregistré. Réessayez dans quelques minutes.',
  page: {
    title: 'Votre site web sur Almstins Verify',
    inviteTitle: 'Être la deuxième adresse e-mail de {site} ?',
    inviteBody: 'Si vous acceptez, nous vous écrivons quand quelqu’un demande à déplacer {site} vers un autre compte Almstins, ou à changer ce qui le contrôle, et vous pouvez confirmer un déplacement. Vous pouvez arrêter ces e-mails à tout moment.',
    yes: 'Oui, j’accepte',
    no: 'Non',
    acceptedTitle: 'Merci',
    acceptedBody: 'Cette adresse est maintenant la deuxième de {site}.',
    declinedTitle: 'Vous avez dit non',
    declinedBody: 'Nous n’utiliserons pas cette adresse pour {site}.',
    confirmTitle: { move: 'Laisser {site} passer à un autre compte ?', release: 'Libérer {site} ?' },
    confirmBody: {
      move: 'Si vous confirmez, {site} passe à un autre compte Almstins dans 14 jours. Confirmez seulement si vous savez qui l’a demandé et pourquoi.',
      release: 'Si vous confirmez, {site} quitte son compte Almstins dans 14 jours, et n’importe quel compte pourra ensuite le prouver. Confirmez seulement si vous savez qui l’a demandé et pourquoi.',
    },
    confirm: 'Confirmer',
    confirmedTitle: 'Confirmé',
    confirmedBody: 'Les 14 jours peuvent commencer. Nous écrivons aux deux adresses du site web à ce moment-là.',
    stopTitle: 'Arrêter les e-mails sur {site} ?',
    stopBody: 'Cette adresse ne sera plus la deuxième de {site}, et nous demanderons à son propriétaire d’en choisir une autre.',
    stop: 'Arrêter les e-mails',
    stoppedTitle: 'C’est fait',
    stoppedBody: 'Nous n’écrirons plus à cette adresse au sujet de {site}.',
    overTitle: 'Ce lien ne fonctionne plus',
    overBody: 'Il a déjà servi, il est trop ancien ou il est incomplet.',
    failed: 'Nous n’avons pas pu l’enregistrer. Réessayez dans un instant.',
    toDashboard: 'Ouvrir Almstins Verify',
  },
};

export function getVerifyWebsite(lang: Lang): VerifyWebsiteCopy {
  return lang === 'es' ? es : lang === 'fr' ? fr : en;
}

/** The words for the outcomes every proving screen shares (websiteOutcome in src/lib/websiteGuard/rules.ts). */
export function websiteOutcomes(lang: Lang): Record<'website_taken' | 'website_setup' | 'website_unknown', string> {
  const t = getVerifyWebsite(lang);
  return { website_taken: t.outcomeTaken, website_setup: t.outcomeSetup, website_unknown: t.outcomeUnknown };
}

/** {name} tokens filled in. */
export const fillCopy = (s: string, values: Record<string, string>): string =>
  Object.entries(values).reduce((out, [k, v]) => out.replaceAll(`{${k}}`, v), s);
