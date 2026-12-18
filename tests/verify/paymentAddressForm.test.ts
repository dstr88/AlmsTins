import { readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PaymentAddressFormView, entryRegistration, type Choices } from '../../src/components/verify/PaymentAddressForm';
import { getVerifyPaymentForm } from '../../src/i18n/dashboard/verifyPaymentForm';
import { readPaymentPaste } from '../../src/lib/paymentAddressInput';

/** The one form on the Verify dashboard, drawn for a given paste. Addresses are public examples. */

// The app compiles JSX with the automatic runtime; under vitest the component needs React in scope.
(globalThis as Record<string, unknown>).React = React;

const EVM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const SOL = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const LINK = 'https://buy.stripe.com/test_abc123';

function draw(text: string, o: { choices?: Choices; refusals?: Record<string, string>; addedCount?: number; lang?: 'en' | 'es' | 'fr' } = {}) {
  const lang = o.lang ?? 'en';
  const noop = () => {};
  return renderToStaticMarkup(React.createElement(PaymentAddressFormView, {
    t: getVerifyPaymentForm(lang), words: { lang }, text, paste: readPaymentPaste(text), choices: o.choices ?? {}, refusals: o.refusals ?? {},
    addedCount: o.addedCount ?? 0, busy: false, onText: noop, onChoice: noop, onSubmit: noop,
  }));
}
const button = (html: string) => /<button[^>]*type="submit"[^>]*>/.exec(html)![0];

describe('what the owner sees before adding', () => {
  it('every address in full, its network, and the name that was beside it', () => {
    const html = draw(`${TRON}\n${EVM} Online store\n${LINK}`);
    for (const v of [TRON, EVM, LINK]) expect(html).toContain(`<span class="vpf__value">${v}</span>`);
    expect(html).toContain('<span class="vpf__kind">Tron</span>');
    expect(html).toContain('<span class="vpf__kind">Payment link</span>');
    expect(html).toContain('value="Online store"');
    expect(html).toContain('Add these 3');
  });

  it('a 0x address asks for its network, and the button waits for it', () => {
    expect(draw(EVM).match(/<option/g)).toHaveLength(4);
    expect(button(draw(EVM))).toContain('disabled');
    expect(draw(EVM)).toContain('Choose a network for one address first.');
    const chosen = draw(EVM, { choices: { [EVM.toLowerCase()]: { rail: 'polygon' } } });
    expect(button(chosen)).not.toContain('disabled');
  });

  it('says which addresses to compare by eye, and only those', () => {
    const t = getVerifyPaymentForm('en');
    expect(draw(SOL)).toContain(t.compare);
    expect(draw(TRON)).not.toContain(t.compare);
  });

  it('a line it cannot read is shown with its reason, beside the ones it can', () => {
    const html = draw(`hello there\n${TRON}`);
    expect(html).toContain('hello there');
    expect(html).toContain('There is no address or link here.');
    expect(html).toContain('Add this one');
    expect(button(html)).not.toContain('disabled');
  });

  it('an empty box can add nothing; a refusal shows beside its own entry', () => {
    expect(button(draw(''))).toContain('disabled');
    expect(draw(TRON, { refusals: { [TRON]: 'The Free plan holds 2.' } })).toMatch(/vpf__refused" role="alert">The Free plan holds 2\./);
  });

  it('pasted HTML is shown as text', () => {
    expect(draw('<img src=x onerror=alert(1)> hello')).not.toContain('<img');
  });
});

describe('what is sent', () => {
  it('the address exactly as pasted, with the network and label the owner left', () => {
    const [entry] = readPaymentPaste(`${EVM} Shop`).entries;
    expect(entryRegistration(entry, undefined)).toBeNull();
    expect(entryRegistration(entry, { rail: 'solana' })).toBeNull();
    expect(entryRegistration(entry, { rail: 'avalanche' })).toEqual({ kind: 'address', rail: 'avalanche', value: EVM, label: 'Shop' });
    expect(entryRegistration(entry, { rail: 'ethereum', label: ' ' })).toEqual({ kind: 'address', rail: 'ethereum', value: EVM, label: null });
    expect(entryRegistration(readPaymentPaste(LINK).entries[0], undefined)).toEqual({ kind: 'qr', rail: 'url', value: LINK, label: null });
  });
});

it('every language has every sentence, and no address is ever called safe', () => {
  for (const lang of ['en', 'es', 'fr'] as const) {
    const html = draw(`${EVM}\n${SOL}\nhello\n${TRON}\n${TRON}`, { lang, addedCount: 2 });
    expect(html).not.toMatch(/undefined|\bsafe\b|segur[ao]s?\b|\bsûre?s?\b/i);
    expect(html).toContain(getVerifyPaymentForm(lang).problem.twice);
  }
});

it('is a component with its own stylesheet, and only design tokens for color', () => {
  expect(readFileSync('src/components/verify/PaymentAddressForm.tsx', 'utf8')).not.toMatch(/\bstyle=/);
  expect(readFileSync('src/components/verify/PaymentAddressForm.css', 'utf8')).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
});
