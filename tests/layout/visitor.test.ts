import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * One signed-in check for every public page (src/lib/visitor.ts) and one top-right corner
 * (src/components/account/VisitorAccount.astro): the Account menu for a signed-in visitor, the
 * page's own Sign in link for everyone else.
 */
const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

const mocks = vi.hoisted(() => ({ auth: vi.fn(), tenant: vi.fn(), facts: vi.fn() }));
vi.mock('@/lib/authSession', () => ({ getAuthSession: mocks.auth }));
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: mocks.tenant }));
vi.mock('@/lib/accountMenu', () => ({ loadAccountMenuFacts: mocks.facts }));

const req = () => new Request('https://almstins.com/verify');
const FACTS = { email: 'me@example.test', alertEmail: null, lastLoginIso: null, lastLoginPlace: null, memberSinceIso: null };

describe('getVisitor', () => {
  beforeEach(() => {
    mocks.auth.mockReset(); mocks.tenant.mockReset(); mocks.facts.mockReset();
    mocks.facts.mockResolvedValue(FACTS);
  });

  it('a real sign-in is signed in, with the account and the menu facts', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'u1', email: 'me@example.test', name: 'Me', image: null } });
    mocks.tenant.mockResolvedValue({ tenantId: 't1' });
    const { getVisitor } = await import('../../src/lib/visitor');
    expect(await getVisitor(req())).toEqual({
      signedIn: true, tenantId: 't1', user: { id: 'u1', email: 'me@example.test', name: 'Me', image: null }, facts: FACTS,
    });
  });

  it('a demo session is signed out, and reads no facts', async () => {
    mocks.auth.mockResolvedValue(null);
    mocks.tenant.mockResolvedValue({ tenantId: 'demo', isDemo: true });
    const { getVisitor, SIGNED_OUT } = await import('../../src/lib/visitor');
    expect(await getVisitor(req())).toEqual(SIGNED_OUT);
    expect(mocks.facts).not.toHaveBeenCalled();
  });

  it('no session, or a session that cannot be read, is signed out and never throws', async () => {
    const { getVisitor, SIGNED_OUT } = await import('../../src/lib/visitor');
    mocks.auth.mockResolvedValue(null); mocks.tenant.mockResolvedValue(null);
    expect(await getVisitor(req())).toEqual(SIGNED_OUT);
    mocks.auth.mockRejectedValue(new Error('bad cookie'));
    expect(await getVisitor(req())).toEqual(SIGNED_OUT);
  });

  it('readVisitor marks the page private and never stored, signed in or not', async () => {
    mocks.auth.mockResolvedValue(null); mocks.tenant.mockResolvedValue(null);
    const { readVisitor } = await import('../../src/lib/visitor');
    const headers = new Headers();
    await readVisitor({ request: req(), response: { headers } });
    expect(headers.get('Cache-Control')).toBe('private, no-store');
  });
});

describe('every public page with a way to sign in reads the visitor once and uses the shared corner', () => {
  const PAGES = [
    'src/components/VerifyPage.astro',
    'src/pages/receivables.astro',
    'src/pages/agentics/index.astro',
    'src/pages/agentics/docs.astro',
    'src/components/WalletCheckerPage.astro',
    'src/components/prices.astro',
    'src/components/LearnPage.astro',
  ];
  for (const f of PAGES) {
    it(f, () => {
      const src = read(f);
      expect(src).toMatch(/const visitor = await readVisitor\(Astro\);/);
      expect(src).toMatch(/<VisitorAccount visitor=\{visitor\}/);
      // No page reads the session for this on its own any more.
      expect(src).not.toMatch(/requireTenantSession|getAuthSession/);
    });
  }

  it('the Verify page sends a signed-in visitor to the dashboard and the agent keys, in every language', async () => {
    const page = read('src/components/VerifyPage.astro');
    expect(page).toMatch(/const startHref = visitor\.signedIn \? DASHBOARD_HREF : LOGIN_HREF;/);
    // The closing call to action too: signed in, it opens the dashboard, not the sign-in.
    expect(page).toContain('const start = { href: startHref, label: startLabel(t.finalCta.button) };');
    expect(page).toContain('<VerifyHero t={t} start={start}>');
    expect(page).toContain('<VerifyClosing t={t} start={start} />');
    expect(read('src/components/verify/page/VerifyClosing.astro')).toContain('<a class="vbtn" href={start.href}>{start.label}</a>');
    expect(page).not.toMatch(/LOGIN_HREF\}>|href=\{LOGIN_HREF\}/);
    expect(page).toContain("const DASHBOARD_HREF = '/dashboard/verify';");
    expect(read('src/components/verify/page/VerifyTools.astro')).toMatch(/signedIn \? agentKeysHref : `\/verify\/login\?next=\$\{agentKeysHref\}`/);
    const { copy, LANGS } = await import('../../src/i18n/verify');
    for (const l of LANGS) {
      const s = copy[l.code].tools.signedIn;
      for (const v of Object.values(s)) expect(v.trim(), l.code).not.toBe('');
      expect(s.body, l.code).toContain('{email}');
    }
  });

  it('the corner shows the menu signed in, and the page\'s own link signed out', () => {
    const corner = read('src/components/account/VisitorAccount.astro');
    expect(corner).toMatch(/visitor\.signedIn\s*\?/);
    expect(corner).toContain('<a class={signInClass} href={signInHref}>{signInLabel}</a>');
    expect(corner).toContain('label: c.yourDashboard');
  });
});
