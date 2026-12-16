import { describe, it, expect, beforeAll } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { addressSafetyVerdict, type PublicVerifyLookup } from '../../src/lib/verifyPublicCard';
import { walletLabelView } from '../../src/lib/verifyLabels';
import { verifyLabelsCopy } from '../../src/i18n/verifyLabels';
import { verifyScanCopy, type ScanNoun } from '../../src/i18n/verifyScan';

/**
 * Renders what a payer sees for a checked value: a wallet's label card (the wallet checker, the
 * scanner and the public Verify page share it) and the card a payment link or code keeps. Never a
 * freeform label, no name on Claimed, and no color next to a flagged safety verdict.
 *
 * The unit config compiles JSX with the classic runtime (React.createElement), so React
 * is provided as a global before the components are imported. No DOM or network needed.
 */
type Components = {
  WalletLabelCard: (p: any) => React.ReactElement;
  ScanVerifyAnswer: (p: any) => React.ReactElement;
};
let C: Components;

beforeAll(async () => {
  (globalThis as any).React = React;
  const card = await import('../../src/components/verify/labels/WalletLabelCard');
  const scan = await import('../../src/components/verify/ScanResultCards');
  C = { WalletLabelCard: card.WalletLabelCard, ScanVerifyAnswer: scan.ScanVerifyAnswer };
});

const SQUAT = 'Coinbase Support';
const L = verifyLabelsCopy.en;
const lookup = (over: Partial<PublicVerifyLookup>): PublicVerifyLookup => ({
  level: 'claimed', since: '2026-09-01 08:00:00', claimedSince: '2026-09-01 08:00:00', lastTestedAt: '2026-11-03 09:30:00',
  domain: null, label: SQUAT, source: 'merchant', ...over,
});
/** A merchant's hit whose own list carries the address. */
const onSite = (level: 'verified' | 'listed', over: Partial<PublicVerifyLookup> = {}) => lookup({
  level, since: '2026-10-01 00:00:00', domain: 'joescoffee.com', provingDomain: 'joescoffee.com',
  ...(level === 'listed' ? { claimedSince: null, lastTestedAt: null } : {}), ...over,
});
const walletCard = (l: PublicVerifyLookup, safety: string | null) =>
  renderToStaticMarkup(React.createElement(C.WalletLabelCard, { view: walletLabelView(l, safety) }));
const answer = (l: PublicVerifyLookup | null, safety: string, noun: ScanNoun = 'address', lookupAnswered = true) =>
  renderToStaticMarkup(React.createElement(C.ScanVerifyAnswer, {
    result: { lookup: l ?? lookup({ level: null, label: null, since: null, claimedSince: null, lastTestedAt: null }), lookupAnswered, safety },
    noun, t: verifyScanCopy.en,
  }));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();

describe('the label card for a wallet address', () => {
  it('Verified: the label, who listed it, what it means, and all three dates', () => {
    const html = walletCard(onSite('verified'), 'clean');
    expect(html).toContain('vl-card--verified');
    expect(text(html)).toContain('Verified ✓');
    expect(html).toContain('Listed on joescoffee.com');
    expect(html).toContain(L.meanings.verified);
    expect(text(html)).toContain('Claimed since 2026-09-01');
    expect(text(html)).toContain('Last tested 2026-11-03');
    expect(text(html)).toContain('On joescoffee.com since 2026-10-01');
    expect(html).not.toContain(SQUAT);
  });

  it('Listed: the website and its date, and that the wallet was not tested', () => {
    const html = walletCard(onSite('listed'), 'clean');
    expect(html).toContain('vl-card--listed');
    expect(text(html)).toContain('Listed ≡');
    expect(html).toContain('Listed on joescoffee.com');
    expect(html).toContain('Wallet not tested');
    expect(text(html)).toContain('On joescoffee.com since 2026-10-01');
    expect(html).not.toMatch(/Claimed since|Last tested/);
  });

  it('Claimed: its dates, and no freeform label and no domain whatever the lookup carried', () => {
    const html = walletCard(lookup({ domain: 'coinbase.com' }), 'clean');
    expect(html).toContain('vl-card--claimed');
    expect(text(html)).toContain('Claimed ◑');
    expect(html).toContain(L.meanings.claimed);
    expect(text(html)).toContain('Claimed since 2026-09-01');
    expect(text(html)).toContain('Last tested 2026-11-03');
    expect(html).not.toContain(SQUAT);
    expect(html).not.toContain('coinbase.com');
    expect(html).not.toMatch(/verified Almstins member/i);
  });

  it('a Claimed wallet with no dates (a claim made under the old rule) shows none, and guesses none', () => {
    const html = walletCard(lookup({ since: null, claimedSince: null, lastTestedAt: null }), 'clean');
    expect(html).not.toContain('vl-dates');
    expect(html).not.toMatch(/since|Last tested|null|undefined/);
  });

  it('a platform\'s published list: Listed, with the platform\'s domain and no date for the address', () => {
    const html = walletCard(onSite('listed', { source: 'entity', label: null, domain: 'exchange.example', provingDomain: 'exchange.example' }), 'clean');
    expect(html).toContain('Listed on exchange.example');
    expect(html).toContain('Wallet not tested');
    expect(html).not.toContain('On exchange.example since');
  });

  it('a business name shows only when it derives from the domain', () => {
    expect(walletCard(onSite('verified', { label: 'Joes Coffee' }), 'clean')).toContain('Listed by Joes Coffee on joescoffee.com');
    expect(walletCard(onSite('verified', { label: 'Joes \u2705 Coffee' }), 'clean')).not.toContain('\u2705');
  });

  it('never says a domain lists the address when the list is on another domain of the account', () => {
    const html = walletCard(onSite('verified', { domain: 'acme.com', label: 'Acme', provingDomain: 'shop.acme.com' }), 'clean');
    expect(html).not.toContain('Listed by Acme on acme.com');
    expect(html).toContain('Acme. The same account proved it controls acme.com.');
    expect(text(html)).toContain('On shop.acme.com since 2026-10-01');
  });

  it('Disputed: nobody named, no date', () => {
    const html = walletCard(lookup({ level: 'disputed', domain: 'acme.com', source: 'conflict' as never }), 'clean');
    expect(text(html)).toContain('Disputed ⇄');
    expect(html).toContain(L.meanings.disputed);
    for (const secret of [SQUAT, 'acme.com', '2026-09-01', '2026-11-03']) expect(html).not.toContain(secret);
  });

  it('No record: says nothing against the address', () => {
    const html = answer(null, 'clean');
    expect(text(html)).toContain('No record –');
    expect(html).toContain('That says nothing against it.');
    expect(html).not.toContain('vs__card--warn');
  });

  it.each(['danger', 'caution', addressSafetyVerdict('clean', 3) as string])(
    'flagged (%s): every label is neutral, with no mark and the note about the warning', (safety) => {
      for (const l of [onSite('verified'), onSite('listed'), lookup({}), lookup({ level: 'disputed' })]) {
        const html = walletCard(l, safety);
        expect(html).toContain('vl-card--neutral');
        expect(html).toContain('vl-badge--neutral');
        expect(html).not.toMatch(/[✓◑≡⇄]/);
        expect(html).not.toMatch(/vl-(card|badge)--(verified|claimed|listed|disputed)/);
        expect(html).toContain(L.flaggedNote);
      }
    });
});

describe('/verify/scan: one card for a wallet, another for a payment link or code', () => {
  it('a wallet address gets the wallet checker\'s own card', () => {
    for (const l of [onSite('verified'), onSite('listed'), lookup({})]) {
      expect(answer(l, 'clean')).toBe(walletCard(l, 'clean'));
    }
  });

  it('a lookup that never answered is not No record', () => {
    const html = answer(null, 'clean', 'address', false);
    expect(html).toContain(verifyScanCopy.en.addressNotChecked);
    expect(html).not.toContain('No record');
  });

  it('Claimed payment link: says registered, not proven, and no name', () => {
    const html = answer(lookup({ domain: 'buy.stripe.com' }), 'clean', 'link');
    expect(html).not.toContain(SQUAT);
    expect(html).toContain('An Almstins account registered this link.');
    expect(html).not.toContain('vl-card');
  });

  it('Verified payment link: registered by the verified owner of the domain', () => {
    const html = answer(lookup({ level: 'verified', label: 'Acme', domain: 'acme.com' }), 'clean', 'link');
    expect(html).toContain('vs__card--ok');
    expect(html).toContain('Registered by Acme, the verified owner of acme.com.');
  });

  it('Verified link but flagged danger: not green, and the flagged note is shown', () => {
    const html = answer(lookup({ level: 'verified', label: 'Acme', domain: 'acme.com' }), 'danger', 'link');
    expect(html).not.toContain('vs__card--ok');
    expect(html).not.toContain('✓');
    expect(html).toContain(verifyScanCopy.en.flaggedNote.link);
  });

  it('no hit on a link or code: the not-verified card, as before', () => {
    for (const noun of ['link', 'code'] as const) expect(answer(null, 'clean', noun)).toContain('Not a verified destination');
  });

  it('a disputed link or code: the warn card, no name, no domain, no date', () => {
    const disputed = lookup({ level: 'disputed', domain: 'acme.com', source: 'conflict' as never });
    for (const noun of ['link', 'code'] as const) {
      const html = answer(disputed, 'clean', noun);
      expect(html).toContain('vs__card--warn');
      expect(html).toContain(verifyScanCopy.en.disputedTitle[noun]);
      expect(html).toContain('two parties');
      for (const secret of [SQUAT, 'acme.com', '2026-09-01']) expect(html).not.toContain(secret);
      expect(answer(disputed, 'danger', noun)).toContain(verifyScanCopy.en.flaggedNote[noun]);
    }
  });

  it('no yellow tape frame is left on a Claimed card of any kind', () => {
    for (const noun of ['address', 'link', 'code'] as const) expect(answer(lookup({}), 'clean', noun)).not.toContain('vs__tape');
  });
});
