import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The sign-in panel and the Account menu hang off a bar that stays put (the sign-in pill is fixed,
 * the dashboard header sticky), so scrolling the page never brings their lower rows into view. Each
 * one scrolls itself instead. And the sign-in panel's Magic link tab really hides the password form,
 * so the magic-link form sits where the password form was rather than below it.
 */
const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

/** The body of the first CSS rule whose selector is exactly `selector`. */
function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`no rule for ${selector}`);
  return match[1];
}

describe('the sign-in panel', () => {
  const page = read('src/components/LoginPageComponent.astro');

  it('scrolls itself when it is taller than the window', () => {
    const body = rule(page, '.signin-dropdown');
    expect(body).toMatch(/max-height:\s*calc\(100dvh - [\d.]+rem\)/);
    expect(body).toMatch(/overflow-y:\s*auto/);
    // A flex column would otherwise shrink the email section to fit and clip it.
    expect(page).toMatch(/\.signin-dropdown > \*\s*\{\s*flex-shrink:\s*0;?\s*\}/);
  });

  it('hides the tab not chosen, though .stack sets a display', () => {
    expect(page).toMatch(/\.email-tab-panel\[hidden\]\s*\{\s*display:\s*none;?\s*\}/);
    expect(page).toMatch(/<form id="login-email-password" class="[^"]*email-tab-panel/);
    expect(page).toMatch(/<form id="login-magic-link" class="[^"]*email-tab-panel[^"]*"[^>]*hidden/);
  });
});

describe('the Account menu', () => {
  it('scrolls itself when it is taller than the window', () => {
    const body = rule(read('src/components/account/AccountMenu.css'), '.account-dropdown');
    expect(body).toMatch(/max-height:\s*var\(--account-dropdown-max,\s*calc\(100dvh - [\d.]+rem\)\)/);
    expect(body).toMatch(/overflow-y:\s*auto/);
  });

  it('measures where the card starts, since bars above the header move it', () => {
    const script = read('src/components/account/accountMenu.client.ts');
    expect(script).toMatch(/innerHeight - card\.getBoundingClientRect\(\)\.top/);
    expect(script).toContain("setProperty('--account-dropdown-max'");
    expect(script).toMatch(/addEventListener\('toggle'/);
    expect(script).toMatch(/addEventListener\('resize'/);
  });
});
