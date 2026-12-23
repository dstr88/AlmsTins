// Almstins Verify: one account per website. EN, ES, FR. Sent by src/lib/websiteGuard/server/notices.ts.
//
//   invite          to the address an account named as its website's second one; it says yes or no.
//   confirm         to both addresses: may the website leave its account? Opening the link does nothing.
//   started, week   to both: what happens in 14 days, then a week later.
//   done, canceled  to both. A canceled move is also told to the account that asked ('asker').
//   tried           to both: another account's code was found on the website, and refused.
//   code_missing    to both: the account's own code is gone from the website.
//   second_stopped  to the main address: the second one asked for no more emails.
//   moved_here      to the account a website moved to.
//
// No email says who the other account is. The copy kept in the account's Messages is rendered
// without the link, because a link is a credential.

import type { Lang } from '@/lib/i18n/locale';
import { formatDate } from '@/lib/format';

export const VERIFY_WEBSITE_TEMPLATE_VERSION = 'verify-website/1';

export type WebsiteEmailKind =
  | 'invite' | 'confirm' | 'started' | 'week' | 'done' | 'canceled' | 'tried' | 'code_missing' | 'second_stopped' | 'moved_here';
type Change = 'move' | 'release' | 'wallet' | 'email';

export interface WebsiteEmail {
  kind: WebsiteEmailKind;
  website: string;
  recipient: 'main' | 'second' | 'asker';
  /** The kind of change the email tells about. */
  about: string;
  appBase: string;
  /** The page with the buttons; null in the stored copy. */
  link: string | null;
  endsAt: string | null;
  /** The second address's way out. */
  stop: string | null;
}
export interface RenderedWebsiteEmail { subject: string; text: string; html: string }

interface Message { subject: string; body: string[] }
interface Words {
  invite: Message;
  confirm: Record<'move' | 'release', Message>;
  /** The first email and the reminder. {date} is the day it happens. */
  planned: Record<Change, Message>;
  reminder: string;
  /** After what is planned: to the owner, and to the second address. */
  planMain: string[];
  planSecond: string[];
  done: Record<Change, Message>;
  canceled: Record<Change, Message>;
  canceledAsker: Message;
  tried: Message;
  codeMissing: Message;
  secondStopped: Message;
  movedHere: Message;
  button: string;
  dashboard: string;
  stop: string;
}

/** {site} is the website's name, {date} a day. */
const WORDS: Record<Lang, Words> = {
  en: {
    invite: {
      subject: 'Will you be the second email address for {site}?',
      body: [
        'The person who looks after {site} on Almstins Verify gave us this address as the website’s second one.',
        'If you agree, we email you as well as them when someone asks to move {site} to another Almstins account, or to change what controls it. You could also confirm a move they ask for.',
        'If you don’t know this website, say no or ignore this email. The link works for 7 days.',
      ],
    },
    confirm: {
      move: {
        subject: 'May {site} move to another Almstins account?',
        body: [
          'Someone showed ownership of the wallet that controls {site} on Almstins Verify, and asked to move the website to another Almstins account.',
          'If you want this, confirm it. If you know nothing about it, don’t confirm. Someone else may have your control wallet, so move what it holds to a new one.',
          'The link works for 7 days.',
        ],
      },
      release: {
        subject: 'Let {site} go from your Almstins account?',
        body: [
          'Someone showed ownership of the wallet that controls {site} on Almstins Verify, and asked to let the website go from your account. After that, any account can prove it.',
          'If you want this, confirm it. If you know nothing about it, don’t confirm. Someone else may be in your account, or have your control wallet.',
          'The link works for 7 days.',
        ],
      },
    },
    planned: {
      move: { subject: '{site} moves to another Almstins account on {date}', body: ['Someone showed ownership of the wallet that controls {site}, and the move was confirmed by email or on the website. On {date}, {site} moves to another Almstins account. Your wallets will then stop showing it.'] },
      release: { subject: 'Your Almstins account lets {site} go on {date}', body: ['On {date}, {site} leaves your Almstins account. Your wallets will then stop showing it, and any account can prove it.'] },
      wallet: { subject: 'The control wallet of {site} changes on {date}', body: ['Someone showed ownership of the wallet that controls {site} on Almstins Verify, and of a new one. On {date}, the new wallet takes its place or joins it.'] },
      email: { subject: 'The second email address of {site} changes on {date}', body: ['Someone showed ownership of the wallet that controls {site} on Almstins Verify, and named a new second email address. On {date}, the new address replaces the old one.'] },
    },
    reminder: 'Reminder: ',
    planMain: [
      'If you asked for this, there is nothing to do.',
      'If you didn’t, stop it before that day. Open your Verify dashboard and show ownership of your control wallet. Only send an amount you see there yourself, never one that somebody gives you.',
    ],
    planSecond: ['If you know nothing about this, tell the person who looks after {site} right away. They can stop it before that day.'],
    done: {
      move: { subject: '{site} moved to another Almstins account', body: ['{site} is now on another Almstins account, and the wallets of the old one no longer show it. A wallet that passed the satoshi test shows as Claimed.'] },
      release: { subject: '{site} is no longer on your Almstins account', body: ['Your wallets no longer show {site}. Any account can prove it now.'] },
      wallet: { subject: 'The control wallet of {site} changed', body: ['The new control wallet of {site} is in place. Keep its recovery phrase safe: nobody can replace it for you, including us.'] },
      email: { subject: 'The second email address of {site} changed', body: ['{site} has a new second email address on Almstins Verify.'] },
    },
    canceled: {
      move: { subject: 'The move of {site} was stopped', body: ['{site} stays on the Almstins account it is on.'] },
      release: { subject: '{site} stays on your Almstins account', body: ['The request to let {site} go was stopped.'] },
      wallet: { subject: 'The control wallet of {site} stays the same', body: ['The request to change it was stopped.'] },
      email: { subject: 'The second email address of {site} stays the same', body: ['The request to change it was stopped.'] },
    },
    canceledAsker: { subject: 'Your request for {site} was stopped', body: ['{site} stays on the Almstins account it is on.'] },
    tried: {
      subject: 'Another account tried to prove {site}',
      body: [
        'We found the code of another Almstins account on {site}. The website belongs to your account, so we refused it, and nothing changed.',
        'If you put it there for a new account, you can move the website: sign in to that account and ask for {site} in its Verify dashboard.',
        'If you didn’t, someone else may be able to change your website. Change its password and the password of the account where you manage its domain name, and look for files you didn’t add.',
      ],
    },
    codeMissing: {
      subject: 'We can’t find the Almstins code on {site}',
      body: [
        'The code that links {site} to its Almstins account is gone or has changed. A website we can’t check for 6 hours no longer shows next to its wallets.',
        'If you removed it, there is nothing to do. If you didn’t, look at the website for other changes, then put the code back.',
        '{site} still belongs to the same account. Nobody else can prove it.',
      ],
    },
    secondStopped: {
      subject: 'Name a new second email address for {site}',
      body: ['The second email address of {site} asked us to stop writing to it. Until you name another one in your Verify dashboard, our warnings about this website only reach you.'],
    },
    movedHere: {
      subject: '{site} is now on your Almstins account',
      body: ['The move is done. {site} shows next to your wallets as soon as we see your own code on it. If it doesn’t show yet, put your code on the website and check it in your Verify dashboard.'],
    },
    button: 'Open the page',
    dashboard: 'Your Verify dashboard:',
    stop: 'You get this because you agreed to be the second address for {site}. Stop these emails:',
  },
  es: {
    invite: {
      subject: '¿Quieres ser la segunda dirección de correo de {site}?',
      body: [
        'La persona que se ocupa de {site} en Almstins Verify nos dio esta dirección como la segunda del sitio web.',
        'Si aceptas, te escribiremos a ti además de a esa persona cuando alguien pida mover {site} a otra cuenta de Almstins o cambiar lo que lo controla. También podrás confirmar un traslado que esa persona pida.',
        'Si no conoces este sitio web, responde que no o ignora este correo. El enlace funciona durante 7 días.',
      ],
    },
    confirm: {
      move: {
        subject: '¿Puede {site} pasar a otra cuenta de Almstins?',
        body: [
          'Alguien demostró ser dueño de la billetera que controla {site} en Almstins Verify y pidió mover el sitio web a otra cuenta de Almstins.',
          'Si es lo que quieres, confírmalo. Si no sabes nada de esto, no confirmes. Es posible que otra persona tenga tu billetera de control, así que pasa lo que contiene a una nueva.',
          'El enlace funciona durante 7 días.',
        ],
      },
      release: {
        subject: '¿Quieres liberar {site} de tu cuenta de Almstins?',
        body: [
          'Alguien demostró ser dueño de la billetera que controla {site} en Almstins Verify y pidió liberar el sitio web de tu cuenta. Después, cualquier cuenta puede demostrarlo.',
          'Si es lo que quieres, confírmalo. Si no sabes nada de esto, no confirmes. Es posible que otra persona haya entrado en tu cuenta o tenga tu billetera de control.',
          'El enlace funciona durante 7 días.',
        ],
      },
    },
    planned: {
      move: { subject: '{site} pasa a otra cuenta de Almstins el {date}', body: ['Alguien demostró ser dueño de la billetera que controla {site}, y el traslado se confirmó por correo o en el sitio web. El {date}, {site} pasa a otra cuenta de Almstins. Desde entonces, tus billeteras dejarán de mostrarlo.'] },
      release: { subject: 'Tu cuenta de Almstins libera {site} el {date}', body: ['El {date}, {site} sale de tu cuenta de Almstins. Desde entonces, tus billeteras dejarán de mostrarlo y cualquier cuenta podrá demostrarlo.'] },
      wallet: { subject: 'La billetera de control de {site} cambia el {date}', body: ['Alguien demostró ser dueño de la billetera que controla {site} en Almstins Verify, y de una nueva. El {date}, la nueva billetera ocupa su lugar o se suma a ella.'] },
      email: { subject: 'La segunda dirección de correo de {site} cambia el {date}', body: ['Alguien demostró ser dueño de la billetera que controla {site} en Almstins Verify y dio una nueva segunda dirección de correo. El {date}, la nueva sustituye a la anterior.'] },
    },
    reminder: 'Recordatorio: ',
    planMain: [
      'Si lo pediste tú, no tienes que hacer nada.',
      'Si no fuiste tú, detenlo antes de ese día. Abre tu panel de Verify y demuestra que eres dueño de tu billetera de control. Envía solo una cantidad que veas allí, nunca una que te dé otra persona.',
    ],
    planSecond: ['Si no sabes nada de esto, avisa enseguida a la persona que se ocupa de {site}. Puede detenerlo antes de ese día.'],
    done: {
      move: { subject: '{site} pasó a otra cuenta de Almstins', body: ['{site} está ahora en otra cuenta de Almstins, y las billeteras de la anterior ya no lo muestran. Una billetera que pasó la prueba del satoshi aparece como Reclamada.'] },
      release: { subject: '{site} ya no está en tu cuenta de Almstins', body: ['Tus billeteras ya no muestran {site}. Ahora cualquier cuenta puede demostrarlo.'] },
      wallet: { subject: 'La billetera de control de {site} cambió', body: ['La nueva billetera de control de {site} ya está activa. Guarda bien su frase de recuperación: nadie puede reemplazarla por ti, y nosotros tampoco.'] },
      email: { subject: 'La segunda dirección de correo de {site} cambió', body: ['{site} tiene una nueva segunda dirección de correo en Almstins Verify.'] },
    },
    canceled: {
      move: { subject: 'El traslado de {site} se detuvo', body: ['{site} sigue en la misma cuenta de Almstins.'] },
      release: { subject: '{site} sigue en tu cuenta de Almstins', body: ['La solicitud de liberar {site} se detuvo.'] },
      wallet: { subject: 'La billetera de control de {site} sigue siendo la misma', body: ['La solicitud de cambiarla se detuvo.'] },
      email: { subject: 'La segunda dirección de correo de {site} sigue siendo la misma', body: ['La solicitud de cambiarla se detuvo.'] },
    },
    canceledAsker: { subject: 'Tu solicitud de {site} se detuvo', body: ['{site} sigue en la misma cuenta de Almstins.'] },
    tried: {
      subject: 'Otra cuenta intentó demostrar {site}',
      body: [
        'Encontramos en {site} el código de otra cuenta de Almstins. El sitio web pertenece a tu cuenta, así que lo rechazamos y nada cambió.',
        'Si lo pusiste tú para una cuenta nueva, puedes mover el sitio web: entra en esa cuenta y pide {site} en su panel de Verify.',
        'Si no fuiste tú, es posible que otra persona pueda cambiar tu sitio web. Cambia su contraseña y la de la cuenta donde administras su nombre de dominio, y busca archivos que no hayas agregado.',
      ],
    },
    codeMissing: {
      subject: 'No encontramos el código de Almstins en {site}',
      body: [
        'El código que une {site} a su cuenta de Almstins ya no está o cambió. Un sitio web que no podemos comprobar durante 6 horas deja de mostrarse junto a sus billeteras.',
        'Si lo quitaste tú, no tienes que hacer nada. Si no, revisa si hay otros cambios en el sitio web y vuelve a poner el código.',
        '{site} sigue siendo de la misma cuenta. Nadie más puede demostrarlo.',
      ],
    },
    secondStopped: {
      subject: 'Elige una nueva segunda dirección de correo para {site}',
      body: ['La segunda dirección de correo de {site} nos pidió que dejáramos de escribirle. Hasta que elijas otra en tu panel de Verify, nuestros avisos sobre este sitio web solo te llegan a ti.'],
    },
    movedHere: {
      subject: '{site} ya está en tu cuenta de Almstins',
      body: ['El traslado terminó. {site} aparece junto a tus billeteras en cuanto vemos tu propio código en él. Si todavía no aparece, pon tu código en el sitio web y compruébalo en tu panel de Verify.'],
    },
    button: 'Abrir la página',
    dashboard: 'Tu panel de Verify:',
    stop: 'Recibes este correo porque aceptaste ser la segunda dirección de {site}. Para dejar de recibirlos:',
  },
  fr: {
    invite: {
      subject: 'Voulez-vous être la deuxième adresse e-mail de {site} ?',
      body: [
        'La personne qui s’occupe de {site} sur Almstins Verify nous a donné cette adresse comme deuxième adresse du site web.',
        'Si vous acceptez, nous vous écrirons en même temps qu’à cette personne quand quelqu’un demandera à déplacer {site} vers un autre compte Almstins, ou à changer ce qui le contrôle. Vous pourrez aussi confirmer un déplacement qu’elle demande.',
        'Si vous ne connaissez pas ce site web, répondez non ou ignorez cet e-mail. Le lien fonctionne pendant 7 jours.',
      ],
    },
    confirm: {
      move: {
        subject: '{site} peut-il passer à un autre compte Almstins ?',
        body: [
          'Quelqu’un a prouvé qu’il possède le portefeuille qui contrôle {site} sur Almstins Verify, et a demandé à déplacer le site web vers un autre compte Almstins.',
          'Si vous le voulez, confirmez. Si vous n’êtes au courant de rien, ne confirmez pas. Quelqu’un d’autre a peut-être votre portefeuille de contrôle : transférez ce qu’il contient vers un nouveau.',
          'Le lien fonctionne pendant 7 jours.',
        ],
      },
      release: {
        subject: 'Libérer {site} de votre compte Almstins ?',
        body: [
          'Quelqu’un a prouvé qu’il possède le portefeuille qui contrôle {site} sur Almstins Verify, et a demandé à libérer le site web de votre compte. Ensuite, n’importe quel compte pourra le prouver.',
          'Si vous le voulez, confirmez. Si vous n’êtes au courant de rien, ne confirmez pas. Quelqu’un d’autre est peut-être entré dans votre compte, ou a votre portefeuille de contrôle.',
          'Le lien fonctionne pendant 7 jours.',
        ],
      },
    },
    planned: {
      move: { subject: '{site} passe à un autre compte Almstins le {date}', body: ['Quelqu’un a prouvé qu’il possède le portefeuille qui contrôle {site}, et le déplacement a été confirmé par e-mail ou sur le site web. Le {date}, {site} passe à un autre compte Almstins. Vos portefeuilles ne l’afficheront plus.'] },
      release: { subject: 'Votre compte Almstins libère {site} le {date}', body: ['Le {date}, {site} quitte votre compte Almstins. Vos portefeuilles ne l’afficheront plus, et n’importe quel compte pourra le prouver.'] },
      wallet: { subject: 'Le portefeuille de contrôle de {site} change le {date}', body: ['Quelqu’un a prouvé qu’il possède le portefeuille qui contrôle {site} sur Almstins Verify, ainsi qu’un nouveau. Le {date}, le nouveau portefeuille prend sa place ou s’y ajoute.'] },
      email: { subject: 'La deuxième adresse e-mail de {site} change le {date}', body: ['Quelqu’un a prouvé qu’il possède le portefeuille qui contrôle {site} sur Almstins Verify, et a donné une nouvelle deuxième adresse e-mail. Le {date}, elle remplace l’ancienne.'] },
    },
    reminder: 'Rappel : ',
    planMain: [
      'Si c’est votre demande, vous n’avez rien à faire.',
      'Sinon, arrêtez-la avant ce jour. Ouvrez votre tableau de bord Verify et prouvez que vous possédez votre portefeuille de contrôle. N’envoyez qu’un montant que vous voyez vous-même à cet endroit, jamais un montant que quelqu’un vous donne.',
    ],
    planSecond: ['Si vous n’êtes au courant de rien, prévenez tout de suite la personne qui s’occupe de {site}. Elle peut l’arrêter avant ce jour.'],
    done: {
      move: { subject: '{site} est passé à un autre compte Almstins', body: ['{site} est maintenant sur un autre compte Almstins, et les portefeuilles de l’ancien ne l’affichent plus. Un portefeuille qui a réussi le test du satoshi s’affiche comme Revendiqué.'] },
      release: { subject: '{site} n’est plus sur votre compte Almstins', body: ['Vos portefeuilles n’affichent plus {site}. N’importe quel compte peut maintenant le prouver.'] },
      wallet: { subject: 'Le portefeuille de contrôle de {site} a changé', body: ['Le nouveau portefeuille de contrôle de {site} est en place. Gardez bien sa phrase de récupération : personne ne peut le remplacer pour vous, nous non plus.'] },
      email: { subject: 'La deuxième adresse e-mail de {site} a changé', body: ['{site} a une nouvelle deuxième adresse e-mail sur Almstins Verify.'] },
    },
    canceled: {
      move: { subject: 'Le déplacement de {site} a été arrêté', body: ['{site} reste sur le même compte Almstins.'] },
      release: { subject: '{site} reste sur votre compte Almstins', body: ['La demande de libérer {site} a été arrêtée.'] },
      wallet: { subject: 'Le portefeuille de contrôle de {site} reste le même', body: ['La demande de changement a été arrêtée.'] },
      email: { subject: 'La deuxième adresse e-mail de {site} reste la même', body: ['La demande de changement a été arrêtée.'] },
    },
    canceledAsker: { subject: 'Votre demande pour {site} a été arrêtée', body: ['{site} reste sur le même compte Almstins.'] },
    tried: {
      subject: 'Un autre compte a essayé de prouver {site}',
      body: [
        'Nous avons trouvé sur {site} le code d’un autre compte Almstins. Le site web appartient à votre compte : nous l’avons refusé, et rien n’a changé.',
        'Si vous l’avez mis là pour un nouveau compte, vous pouvez déplacer le site web : connectez-vous à ce compte et demandez {site} dans son tableau de bord Verify.',
        'Sinon, quelqu’un d’autre peut peut-être modifier votre site web. Changez son mot de passe et celui du compte où vous gérez son nom de domaine, et cherchez des fichiers que vous n’avez pas ajoutés.',
      ],
    },
    codeMissing: {
      subject: 'Nous ne trouvons pas le code Almstins sur {site}',
      body: [
        'Le code qui relie {site} à son compte Almstins a disparu ou a changé. Un site web que nous ne pouvons pas vérifier pendant 6 heures ne s’affiche plus à côté de ses portefeuilles.',
        'Si vous l’avez retiré, vous n’avez rien à faire. Sinon, regardez si le site web a subi d’autres changements, puis remettez le code.',
        '{site} appartient toujours au même compte. Personne d’autre ne peut le prouver.',
      ],
    },
    secondStopped: {
      subject: 'Choisissez une nouvelle deuxième adresse e-mail pour {site}',
      body: ['La deuxième adresse e-mail de {site} nous a demandé de ne plus lui écrire. Tant que vous n’en choisissez pas une autre dans votre tableau de bord Verify, nos avertissements sur ce site web n’arrivent qu’à vous.'],
    },
    movedHere: {
      subject: '{site} est maintenant sur votre compte Almstins',
      body: ['Le déplacement est terminé. {site} s’affiche à côté de vos portefeuilles dès que nous y voyons votre propre code. S’il ne s’affiche pas encore, mettez votre code sur le site web et vérifiez-le dans votre tableau de bord Verify.'],
    },
    button: 'Ouvrir la page',
    dashboard: 'Votre tableau de bord Verify :',
    stop: 'Vous recevez cet e-mail parce que vous avez accepté d’être la deuxième adresse de {site}. Pour ne plus en recevoir :',
  },
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SIGN_OFF = 'Almstins Verify';
const P = 'font-size:15px;line-height:1.6;color:#33373d;margin:0 0 16px;';
const BUTTON = 'display:inline-block;text-decoration:none;font-weight:600;font-size:15px;padding:11px 20px;border-radius:8px;margin:0 0 20px;background:#0a0f1a;color:#ffffff;';
const SMALL = 'font-size:12px;line-height:1.5;color:#6b7178;margin:0 0 12px;';

const page = (parts: string[], appBase: string): string => `<div style="background:#f4f5f7;padding:24px 12px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;color:#1a1a1a;">
    <div style="font-weight:700;font-size:18px;color:#0a0f1a;margin-bottom:20px;">${SIGN_OFF}</div>
    ${parts.join('\n    ')}
    <p style="font-size:12px;line-height:1.5;color:#9aa0a6;margin:0;">${SIGN_OFF} &middot; <a href="${esc(appBase)}" style="color:#9aa0a6;">almstins.com</a></p>
  </div>
</div>`;

function messageOf(a: WebsiteEmail, w: Words): Message {
  const about: Change = a.about === 'release' || a.about === 'wallet' || a.about === 'email' ? a.about : 'move';
  switch (a.kind) {
    case 'invite': return w.invite;
    case 'confirm': return w.confirm[about === 'release' ? 'release' : 'move'];
    case 'started':
    case 'week': {
      const plan = w.planned[about];
      return {
        subject: `${a.kind === 'week' ? w.reminder : ''}${plan.subject}`,
        body: [...plan.body, ...(a.recipient === 'second' ? w.planSecond : w.planMain)],
      };
    }
    case 'done': return w.done[about];
    case 'canceled': return a.recipient === 'asker' ? w.canceledAsker : w.canceled[about];
    case 'tried': return w.tried;
    case 'code_missing': return w.codeMissing;
    case 'second_stopped': return w.secondStopped;
    case 'moved_here': return w.movedHere;
  }
}

export function renderWebsiteEmail(a: WebsiteEmail, lang: Lang): RenderedWebsiteEmail {
  const w = WORDS[lang] ?? WORDS.en;
  const date = a.endsAt ? formatDate(a.endsAt, lang, { style: 'long', timeZone: 'UTC' }) : '';
  const fill = (s: string) => s.replaceAll('{site}', a.website).replaceAll('{date}', date);
  const { subject, body } = messageOf(a, w);
  const dashboard = `${a.appBase}/dashboard/verify`;
  const text = body.map(fill);
  const html = body.map((s) => `<p style="${P}">${esc(fill(s))}</p>`);
  if (a.link) {
    text.push(`${w.button}: ${a.link}`);
    html.push(`<a href="${esc(a.link)}" style="${BUTTON}">${esc(w.button)}</a>`);
  }
  // The second address may have no account, so only the account's own emails point to the dashboard.
  if (a.recipient !== 'second') {
    text.push(`${w.dashboard} ${dashboard}`);
    html.push(`<p style="${P}">${esc(w.dashboard)} <a href="${esc(dashboard)}" style="color:#0a0f1a;">${esc(dashboard)}</a></p>`);
  }
  if (a.stop && a.kind !== 'invite') {
    text.push(`${fill(w.stop)} ${a.stop}`);
    html.push(`<p style="${SMALL}">${esc(fill(w.stop))} <a href="${esc(a.stop)}" style="color:#6b7178;">${esc(a.stop)}</a></p>`);
  }
  text.push(SIGN_OFF);
  return { subject: fill(subject), text: text.join('\n\n'), html: page(html, a.appBase) };
}
