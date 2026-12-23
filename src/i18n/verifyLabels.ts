/**
 * The words for the wallet labels (src/lib/verifyLabels.ts), in one place: the label itself, what
 * it means, its dates, and the key "What the labels mean". Every screen that shows a wallet's
 * label reads them here: the wallet checker, the public scanner, the public Verify page, the
 * Verify dashboard, Agentics and its guide, and the address book. EN · ES · FR.
 *
 * Plain strings only ({date}, {domain} and {name} are filled in by the caller), so a page can pass
 * them to an island as a prop.
 *
 * Rules for these words: a label says who stands behind an address, never that a payment is safe
 * and never that anyone is honest. Claimed names nobody. Nothing here says Almstins stops or
 * protects anything. The adjectives agree with "address" (dirección, adresse).
 */
import type { VerifyLabel } from '@/lib/verifyLabels';

export type VerifyLabelsLang = 'en' | 'es' | 'fr';

export interface VerifyLabelsCopy {
  keyTitle: string;
  names: Record<VerifyLabel, string>;
  /** What each label means, as anyone checking the address reads it. */
  meanings: Record<VerifyLabel, string>;
  /** What Claimed means on the owner's own dashboard. */
  claimedOwner: string;
  /** Under the key. */
  foot: readonly string[];
  /** What to do with the answer, on a card for one checked address. */
  advice: Record<VerifyLabel, string>;
  /** Who listed the address: {name}, {domain}. "via" is for a listing on another website of the
   *  same account, so it never says that {domain} lists the address. */
  listedBy: string;
  listedOn: string;
  viaBy: string;
  viaOn: string;
  claimedSince: string; // {date}
  lastTested: string; // {date}
  notTested: string;
  onWebsiteSince: string; // {domain}, {date}
  /** On the card when the safety check flagged the address (its warning leads). */
  flaggedNote: string;
}

const en: VerifyLabelsCopy = {
  keyTitle: 'What the labels mean',
  names: { verified: 'Verified', claimed: 'Claimed', listed: 'Listed', disputed: 'Disputed', none: 'No record' },
  meanings: {
    verified: 'Both: the owner passed the Satoshi test, and their website lists this address.',
    claimed: 'Someone has shown they control this wallet. No website says who they are.',
    listed: 'A website lists this address. Nobody has tested who controls the wallet.',
    disputed: 'Two accounts say this address is theirs. We name neither until one withdraws.',
    none: 'Nobody has proven this address with Almstins. That says nothing against it.',
  },
  claimedOwner: 'You passed the Satoshi test for this wallet. People who check it can’t see who you are until your website lists it.',
  foot: [
    'These labels say who stands behind an address. They don’t say whether it’s safe to pay. The safety check is a separate result.',
    'A long history is a good sign, but it doesn’t prove someone is honest.',
  ],
  advice: {
    verified: 'Check that this is the business you mean to pay, and check the amount.',
    claimed: 'Anyone can claim their own wallet, a scammer included. Confirm the recipient another way before you pay.',
    listed: 'Check that this is the business you mean to pay, and check the amount.',
    disputed: 'Confirm the recipient another way before you pay.',
    none: 'Confirm the recipient another way before you pay.',
  },
  listedBy: 'Listed by {name} on {domain}',
  listedOn: 'Listed on {domain}',
  viaBy: '{name}. The same account proved it controls {domain}.',
  viaOn: 'The account behind it proved it controls {domain}.',
  claimedSince: 'Claimed since {date}',
  lastTested: 'Last tested {date}',
  notTested: 'Wallet not tested',
  onWebsiteSince: 'On {domain} since {date}',
  flaggedNote: 'The safety check flagged this address, and a label doesn’t cancel that warning. Read it before you decide to pay.',
};

const es: VerifyLabelsCopy = {
  keyTitle: 'Qué significan las etiquetas',
  names: { verified: 'Verificada', claimed: 'Reclamada', listed: 'Publicada', disputed: 'En disputa', none: 'Sin registro' },
  meanings: {
    verified: 'Las dos cosas: el titular pasó la prueba del satoshi y su sitio web publica esta dirección.',
    claimed: 'Alguien ha demostrado que controla esta billetera. Ningún sitio web dice quién es.',
    listed: 'Un sitio web publica esta dirección. Nadie ha comprobado quién controla la billetera.',
    disputed: 'Dos cuentas dicen que esta dirección es suya. No nombramos a ninguna hasta que una se retire.',
    none: 'Nadie ha demostrado esta dirección con Almstins. Eso no dice nada en su contra.',
  },
  claimedOwner: 'Pasaste la prueba del satoshi con esta billetera. Quien la consulte no puede ver quién eres hasta que tu sitio web la publique.',
  foot: [
    'Estas etiquetas dicen quién está detrás de una dirección. No dicen si es seguro pagarle. La revisión de seguridad es un resultado aparte.',
    'Un historial largo es buena señal, pero no demuestra que alguien sea honesto.',
  ],
  advice: {
    verified: 'Comprueba que este es el negocio al que quieres pagar, y comprueba el importe.',
    claimed: 'Cualquiera puede reclamar su propia billetera, también un estafador. Confirma al destinatario por otra vía antes de pagar.',
    listed: 'Comprueba que este es el negocio al que quieres pagar, y comprueba el importe.',
    disputed: 'Confirma al destinatario por otra vía antes de pagar.',
    none: 'Confirma al destinatario por otra vía antes de pagar.',
  },
  listedBy: 'Publicada por {name} en {domain}',
  listedOn: 'Publicada en {domain}',
  viaBy: '{name}. La misma cuenta demostró que controla {domain}.',
  viaOn: 'La cuenta que está detrás demostró que controla {domain}.',
  claimedSince: 'Reclamada desde el {date}',
  lastTested: 'Última prueba: {date}',
  notTested: 'Billetera sin probar',
  onWebsiteSince: 'En {domain} desde el {date}',
  flaggedNote: 'La revisión de seguridad marcó esta dirección, y una etiqueta no anula esa advertencia. Léela antes de decidir si pagas.',
};

const fr: VerifyLabelsCopy = {
  keyTitle: 'Ce que signifient les étiquettes',
  names: { verified: 'Vérifiée', claimed: 'Revendiquée', listed: 'Publiée', disputed: 'Contestée', none: 'Aucun enregistrement' },
  meanings: {
    verified: 'Les deux : le titulaire a réussi le test du satoshi, et son site web publie cette adresse.',
    claimed: 'Quelqu’un a montré qu’il contrôle ce portefeuille. Aucun site web ne dit de qui il s’agit.',
    listed: 'Un site web publie cette adresse. Personne n’a testé qui contrôle le portefeuille.',
    disputed: 'Deux comptes disent que cette adresse est la leur. Nous ne nommons ni l’un ni l’autre tant qu’aucun ne se retire.',
    none: 'Personne n’a prouvé cette adresse avec Almstins. Cela ne dit rien contre elle.',
  },
  claimedOwner: 'Vous avez réussi le test du satoshi pour ce portefeuille. Les personnes qui le consultent ne peuvent pas voir qui vous êtes tant que votre site web ne publie pas l’adresse.',
  foot: [
    'Ces étiquettes disent qui se tient derrière une adresse. Elles ne disent pas s’il est sûr de la payer. Le contrôle de sécurité est un résultat distinct.',
    'Un long historique est bon signe, mais il ne prouve pas que quelqu’un est honnête.',
  ],
  advice: {
    verified: 'Vérifiez que c’est bien l’entreprise que vous voulez payer, et vérifiez le montant.',
    claimed: 'N’importe qui peut revendiquer son propre portefeuille, un escroc aussi. Confirmez le destinataire autrement avant de payer.',
    listed: 'Vérifiez que c’est bien l’entreprise que vous voulez payer, et vérifiez le montant.',
    disputed: 'Confirmez le destinataire autrement avant de payer.',
    none: 'Confirmez le destinataire autrement avant de payer.',
  },
  listedBy: 'Publiée par {name} sur {domain}',
  listedOn: 'Publiée sur {domain}',
  viaBy: '{name}. Le même compte a prouvé qu’il contrôle {domain}.',
  viaOn: 'Le compte qui se tient derrière a prouvé qu’il contrôle {domain}.',
  claimedSince: 'Revendiquée depuis le {date}',
  lastTested: 'Dernier test : {date}',
  notTested: 'Portefeuille non testé',
  onWebsiteSince: 'Sur {domain} depuis le {date}',
  flaggedNote: 'Le contrôle de sécurité a signalé cette adresse, et une étiquette n’annule pas cet avertissement. Lisez-le avant de décider de payer.',
};

export const verifyLabelsCopy: Record<VerifyLabelsLang, VerifyLabelsCopy> = { en, es, fr };
