/**
 * Copy for the Agentics door: the landing page (/agentics), the sign-in (/agentics/login), the
 * welcome page a new account lands on (/dashboard/agentics) and the welcome letter. English only
 * for now.
 *
 * The welcome page and the email are the same letter, so both read it from `letter` below and
 * cannot drift apart. Every line here is held to the product's wording rules in
 * tests/agentics/doorCopy.test.ts: Almstins verifies, warns and flags and never says it stops or
 * blocks anything; nothing is called safe; the free plan is described only as what it will cover
 * when the vault opens; the paid sizes are named with their prices and as sold online (since Dec 13,
 * 2026, on the Agentics Billing & Plan page).
 *
 * The copy has two states, chosen by the flag that opens the Vault (AGENTICS_VAULT_PUBLIC, see
 * src/lib/agenticsFlag.mjs): `en` while the vault is private ("opening soon"), `enOpen` once it is
 * open. agenticsCopy(flag) picks one. Both are held to the same wording rules in
 * tests/agentics/doorCopy.test.ts, so flipping the flag cannot put a claim on the page that no test has read.
 */

import { AGENTICS_PAID_SIZES, FREE_LIMITS, FREE_LOGGED_CHECKS_PER_DAY } from '@/lib/agentVault/plans';

/**
 * The plan a free account gets. The numbers are read from the one file that sets them
 * (src/lib/agentVault/plans.ts), which the vault enforces; tests/agentics/doorCopy.test.ts holds the
 * page to them.
 */
export const FREE_BOTS = FREE_LIMITS.bots as number;
export const FREE_ADDRESSES = FREE_LIMITS.addresses as number;
/** Own wallets the free plan covers, shared across the account's bots. */
export const FREE_WALLETS = FREE_LIMITS.wallets as number;
/** Checks the free plan records for each bot in a UTC day. Past it a check is still answered; flagged ones are still recorded for a while. */
export const FREE_CHECKS_PER_DAY = FREE_LOGGED_CHECKS_PER_DAY;

/** The paid sizes in one phrase: what each holds and what it costs. */
export const PAID_SIZES = `${AGENTICS_PAID_SIZES.wallets20.wallets} wallets for $${AGENTICS_PAID_SIZES.wallets20.monthlyUsd} a month, or ${AGENTICS_PAID_SIZES.wallets100.wallets} for $${AGENTICS_PAID_SIZES.wallets100.monthlyUsd}`;

/** A link in a letter: the words beside it in the text version, the words on its button, and the path on this site. */
export interface LetterLink {
  readonly text: string;
  readonly button: string;
  readonly path: string;
}

/** A letter as the page shows it and the email sends it. */
export interface Letter {
  readonly subject: string;
  readonly greeting: string;
  readonly paragraphs: readonly string[];
  readonly links: readonly LetterLink[];
  readonly signoff: readonly string[];
  readonly why: string;
}

/** Every string the door shows, in either state. */
export interface AgenticsCopy {
  readonly lang: string;
  readonly brand: string;
  readonly landing: {
    readonly title: string;
    readonly description: string;
    /** Alt text for the link-preview card (src/lib/ogCards.ts). */
    readonly ogImageAlt: string;
    readonly eyebrow: string;
    readonly h1: string;
    readonly sub: string;
    readonly ctaPrimary: string;
    readonly ctaSecondary: string;
    /** The button for someone who is already signed in, in place of the sign-up button. */
    readonly ctaMember: string;
    readonly finePrint: string;
    readonly finePrintMember: string;
    readonly status: { readonly liveLabel: string; readonly liveText: string; readonly soonLabel: string; readonly soonText: string };
    readonly stepsTitle: string;
    readonly steps: ReadonlyArray<{ readonly tag: string; readonly live: boolean; readonly title: string; readonly body: string }>;
    readonly staysTitle: string;
    readonly stays: readonly string[];
    readonly plansTitle: string;
    readonly plans: ReadonlyArray<{ readonly name: string; readonly status: string; readonly body: string }>;
    /** The link for someone who already has an account, in the corner of the page. */
    readonly loginLink: string;
    readonly moreTitle: string;
    readonly more: ReadonlyArray<{ readonly name: string; readonly body: string; readonly href: string }>;
    readonly footer: string;
    readonly footerLinks: { readonly docs: string; readonly checker: string; readonly privacy: string };
  };
  readonly login: {
    readonly title: string;
    readonly pageTitle: string;
    readonly blurb: string;
    readonly foot: string;
    readonly docsLink: string;
    readonly trust: readonly string[];
  };
  readonly welcome: {
    readonly title: string;
    readonly h1: string;
    readonly lead: string;
    readonly copySent: string;
    readonly todayTitle: string;
    readonly today: ReadonlyArray<{ readonly href: string; readonly text: string }>;
    readonly signOut: string;
  };
  readonly letter: Letter;
}

export const en: AgenticsCopy = {
  lang: 'en',
  brand: 'Almstins Agentics',

  landing: {
    title: 'Almstins Agentics: check the address before your agent pays it',
    description:
      'Agentics verifies the address an AI agent is about to send to and keeps a dated record of what it answered. Read-only, no keys, never in the transaction path. Free accounts are open.',
    ogImageAlt: 'Almstins Agentics: check the address before your agent pays it. almstins.com/agentics',
    eyebrow: 'Almstins Agentics',
    h1: 'Check the address before your agent pays it.',
    sub: 'Agentics verifies the destination an AI agent is about to send to, and keeps a dated record of what it answered. Read-only. No keys, no wallet connection, never in the transaction path.',
    ctaPrimary: 'Create a free account',
    ctaSecondary: 'Read the API docs',
    ctaMember: 'Open your account',
    finePrint: 'Free to sign up. We will email you once, when your vault opens.',
    finePrintMember: 'You are signed in. We will email you once, when your vault opens.',

    status: {
      liveLabel: 'Live today',
      liveText: 'the pre-send check (one request, no login) and the free address checker.',
      soonLabel: 'Opening soon',
      soonText: 'your vault, where you add your bots and the addresses they may pay, and get a daily report.',
    },

    stepsTitle: 'How it works',
    steps: [
      {
        tag: 'Opening soon',
        live: false,
        title: 'Register the addresses your agents may pay',
        body: 'You list them, one bot at a time, on Ethereum, Polygon, Avalanche, Base or Tron. Agentics checks each address when you add it: sanctions lists, scam screening and domain proofs. No scam service we use screens Tron, so a Tron address gets Tether’s freeze list instead, and its result says it took fewer checks. Anything that fails a check is flagged for you.',
      },
      {
        tag: 'Live',
        live: true,
        title: 'The agent asks before it sends',
        body: 'One request with the address. The answer is proven, mismatch, unanchored or unknown, with one sentence saying what is at stake and what to do. The rule for your agent is simple: proceed only on proven, and hold everything else for a person. An outage is never a pass.',
      },
      {
        tag: 'Opening soon',
        live: false,
        title: 'You get the record',
        body: 'Each check becomes a dated entry on your bot’s page. Agentics reads your bot’s own wallet for every transfer it makes or receives, marks whether the other side was on your list, ties each transfer to the check that came before it, and sends a daily report you can download as a signed PDF.',
      },
    ],

    staysTitle: 'What stays true',
    stays: [
      'Agentics verifies, warns and flags. You decide.',
      'Almstins never holds keys, never connects to a wallet, and never moves or signs a transaction.',
      'The record covers every direct transfer of the wallets you register, and marks whether the other side was on your list. A payment to an address not on the list, with no check before it, is marked as unmatched.',
      'If a source cannot be reached, the answer says so. An outage is never a pass.',
    ],

    plansTitle: 'Plans',
    plans: [
      {
        name: 'Free',
        status: 'Open now',
        body: `${FREE_BOTS} bots, ${FREE_ADDRESSES} addresses and ${FREE_WALLETS} wallets when the vault opens.`,
      },
      {
        name: 'Larger plans',
        status: 'Online',
        body: `${PAID_SIZES}.`,
      },
    ],

    loginLink: 'Log in',
    moreTitle: 'More from Almstins',
    more: [
      {
        name: 'Almstins',
        body: 'The crypto tracker and bookkeeping tool. Your wallets, exchanges and positions in one place, read-only.',
        href: '/',
      },
      {
        name: 'Free address checker',
        body: 'Paste an address or a site before you send. It checks known scam and sanctions lists and flags what it finds.',
        href: '/wallet-checker',
      },
      {
        name: 'Almstins Verify',
        body: 'A business proves the addresses it controls from its own domain, and the pre-send check reads that proof.',
        href: '/verify',
      },
    ],

    footer: 'Questions? Write support@almstins.com. Almstins Agentics is part of Almstins.',
    footerLinks: {
      docs: 'API docs',
      checker: 'Free address checker',
      privacy: 'Privacy',
    },
  },

  login: {
    title: 'Sign in to Almstins Agentics',
    pageTitle: 'Sign in: Almstins Agentics',
    blurb: 'Agentics is opening soon. Create your free account now and we will write to you once, when your vault opens.',
    foot: 'No separate signup. The first sign-in creates your account.',
    docsLink: 'Read the API docs',
    trust: ['Read-only. No keys. No wallet connection.', 'Free to sign up. Larger plans online.'],
  },

  welcome: {
    title: 'Welcome to Almstins Agentics',
    h1: 'You’re in.',
    lead: 'Your free account is ready.',
    copySent: 'A copy of this letter is on its way to your inbox.',
    todayTitle: 'What you can do today',
    today: [
      { href: '/agentics/docs', text: 'Read the API docs and wire the pre-send check into your agent.' },
      { href: '/verify/agent-keys', text: 'Create an API key on the Almstins Verify page by proving a domain you control. A key raises the limit from 30 to 300 requests a minute.' },
      { href: '/wallet-checker', text: 'Check any address or site with the free checker.' },
      { href: '/agentics/account', text: 'See your account, or delete it.' },
    ],
    signOut: 'Sign out',
  },

  /** The letter itself: shown on the welcome page and sent by email. One paragraph per entry. */
  letter: {
    subject: 'You’re in: Almstins Agentics',
    greeting: 'Hi,',
    paragraphs: [
      'Thanks for signing up for Almstins Agentics. Agentics checks the address an AI agent is about to send to, and keeps a dated record of what it answered. We verify, warn and flag. We never hold keys, and we are never in the transaction.',
      `Where it stands. Live now: the pre-send check, free, no login. Opening soon: your vault, where you add your bots and the addresses they may pay, and get a daily report. Your free plan will cover ${FREE_BOTS} bots, ${FREE_ADDRESSES} addresses and ${FREE_WALLETS} wallets. Larger plans are sold online: ${PAID_SIZES}.`,
      'What happens next. I will write once, when your vault opens. No newsletter.',
      'If you run agents that move money, reply and tell me what they do and which chains they use. I read every reply, and it decides what I build first.',
    ],
    links: [{ text: 'API docs', button: 'Read the API docs', path: '/agentics/docs' }],
    signoff: ['Donnie', 'Almstins'],
    why: 'You are getting this because you created an Agentics account at almstins.com. It is the only email we will send until your vault opens.',
  },
};

/**
 * The door once the vault is open to every account. It differs from `en` only where "opening soon"
 * stops being true: the steps are live, the sign-up note, the plan line and the letter a new account
 * gets. Chains are named because the record is read from those and no others. Not shown until the flag
 * that opens the Vault is flipped.
 */
export const enOpen: AgenticsCopy = {
  ...en,
  landing: {
    ...en.landing,
    ctaMember: 'Open your vault',
    finePrint: 'Free to sign up. Your vault opens the moment you do.',
    finePrintMember: 'You are signed in. Your vault is open.',
    status: {
      liveLabel: 'Live today',
      liveText: 'the pre-send check (one request, no login), the free address checker, and your vault.',
      soonLabel: 'Online',
      soonText: `larger plans: ${PAID_SIZES}.`,
    },
    steps: [
      { ...en.landing.steps[0], tag: 'Live', live: true },
      { ...en.landing.steps[1] },
      {
        tag: 'Live',
        live: true,
        title: 'You get the record',
        body: `Each check your bot asks with its key becomes a dated entry on your bot’s page (up to ${FREE_CHECKS_PER_DAY.toLocaleString('en-US')} a day on the free plan). Once a day, and about once a minute while your Live page is open (one agent at a time, in turn, up to a daily limit), Agentics reads Ethereum, Polygon and Avalanche for every transfer of your bot’s wallet, and Base for its token transfers, marks whether the other side was on your list, ties each one to the check that came before it, and makes a daily report you can download as a signed PDF.`,
      },
    ],
    plans: [
      { name: 'Free', status: 'Open now', body: `${FREE_BOTS} bots, ${FREE_ADDRESSES} addresses and ${FREE_WALLETS} wallets.` },
      { name: 'Larger plans', status: 'Online', body: `${PAID_SIZES}.` },
    ],
  },
  login: {
    ...en.login,
    blurb: 'Create your free account and your vault is ready right away.',
  },
  letter: {
    subject: 'Your vault is open: Almstins Agentics',
    greeting: 'Hi,',
    paragraphs: [
      'Thanks for signing up for Almstins Agentics. Agentics checks the address an AI agent is about to send to, and keeps a dated record of what it answered. We verify, warn and flag. We never hold keys, and we are never in the transaction.',
      `Your vault is open. Add a bot, list the addresses it may pay, link a key to it (you make a key by proving a domain), and have the bot send that key with its pre-send checks. Your free plan covers ${FREE_BOTS} bots, ${FREE_ADDRESSES} addresses and ${FREE_WALLETS} wallets. Larger plans are sold online: ${PAID_SIZES}.`,
      'Each check your bot asks with its key appears on its page. Every transfer of your bot’s wallet appears once a day, about once a minute while your Live page is open (one agent at a time, in turn, up to a daily limit), or when you press Read the chain, for Ethereum, Polygon and Avalanche, and for token transfers on Base, marked with whether the other side was on your list.',
      'If you run agents that move money, reply and tell me what they do and which chains they use. I read every reply, and it decides what I build first.',
    ],
    links: [
      { text: 'Your vault', button: 'Open your vault', path: '/dashboard/agentics' },
      { text: 'API docs', button: 'Read the API docs', path: '/agentics/docs' },
    ],
    signoff: ['Donnie', 'Almstins'],
    why: 'You are getting this because you created an Agentics account at almstins.com. We send a welcome like this once, and reports only if you turn them on. Alerts are always on: we email when a check your agent asks with its key is answered anything but proven, or when its wallet pays an address not on its list, at most once an hour for each agent and address.',
  },
};

/**
 * The one email that goes to everyone who signed up while the vault was private, the day it opens
 * (the privacy policy's "one email when the vault opens"). Sent once per account by the admin action
 * (src/pages/api/admin/agentics-opening.ts), and never before the vault is open.
 */
export const opening = {
  subject: 'Your Agentics vault is open',
  heading: 'Your vault is open.',
  letter: {
    subject: 'Your Agentics vault is open',
    greeting: 'Hi,',
    paragraphs: [
      'You signed up for Almstins Agentics before the vault opened, and I said I would write once, when it did. It is open.',
      `Your free plan covers ${FREE_BOTS} bots, ${FREE_ADDRESSES} addresses and ${FREE_WALLETS} wallets. You add a bot, list the addresses it may pay (each is checked against sanctions lists, scam screening and domain proofs when you add it), link a key to it (you make a key by proving a domain), and have the bot send that key with its pre-send checks. Each check it asks with the key becomes a dated entry on the bot’s page. Once a day, and about once a minute while your Live page is open (one agent at a time, in turn, up to a daily limit), every transfer of the bot’s wallet is read from Ethereum, Polygon and Avalanche, and every token transfer from Base, marked with whether the other side was on your list, and tied to the check that came before it, and you can download a signed PDF report each day. Larger plans are sold online: ${PAID_SIZES}.`,
      'If you run agents that move money, reply and tell me what they do and which chains they use. I read every reply, and it decides what I build first.',
    ],
    links: [
      { text: 'Your vault', button: 'Open your vault', path: '/dashboard/agentics' },
      { text: 'API docs', button: 'Read the API docs', path: '/agentics/docs' },
    ],
    signoff: ['Donnie', 'Almstins'],
    why: 'You are getting this because you created an Agentics account at almstins.com before the vault opened. It is the one email we said we would send when it did, and we will not email you about it again.',
  } satisfies Letter,
} as const;

/** The door's words for the state the Vault is in: `enOpen` once it is open to every account, else `en`. */
export function agenticsCopy(open: boolean): AgenticsCopy {
  return open ? enOpen : en;
}
