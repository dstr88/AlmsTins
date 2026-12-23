import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  atWebsite, cleanEmail, closestLock, coveringNames, hasNamesUnder, isCoveredBy, mailbox, mainEmailOk, missingSteps, MOVE_DAYS,
  plusDays, registeredName, secondEmailProblem, stampMs, waitStep, walletPrint, walletsShown, websiteNames, websiteOf, websiteOutcome,
  type ChangeFacts, type ChangeKind,
} from '../../src/lib/websiteGuard/rules';
import { WEBSITE_GUARD_DDL } from '../../src/lib/websiteGuard/ddl';
import { hashToken, isToken, linkUrl, newToken } from '../../src/lib/websiteGuard/links';
import { MAX_STALE_MS, LINK_STALE_MS } from '../../src/lib/verifyAnchor';
import { getVerifyWebsite } from '../../src/i18n/verifyWebsite';
import { renderWebsiteEmail, type WebsiteEmail, type WebsiteEmailKind } from '../../src/i18n/emails/verifyWebsite';

/**
 * One account per website: the rules on their own. The database side and the whole sequence are in
 * tests/pgWebsiteGuard.test.ts (a real Postgres, its own step in CI).
 */
const ROOT = path.resolve(__dirname, '../..');
const read = (f: string) => readFileSync(path.join(ROOT, f), 'utf8');
const LANGS = ['en', 'es', 'fr'] as const;

describe('which names are one website', () => {
  it.each([
    ['shop.com', 'shop.com'], ['www.shop.com', 'shop.com'], [' WWW.Shop.COM ', 'shop.com'],
    ['pay.shop.com', 'pay.shop.com'], ['www.pay.shop.com', 'pay.shop.com'], ['www2.shop.com', 'www2.shop.com'], ['www.com', 'www.com'],
  ])('%s is %s', (name, site) => { expect(websiteOf(name)).toBe(site); });

  it('covers the name with and without www', () => {
    expect(websiteNames('www.shop.com')).toEqual(['shop.com', 'www.shop.com']);
  });

  it.each([
    ['a.pay.shop.com', ['a.pay.shop.com', 'pay.shop.com', 'shop.com']],
    ['www.shop.com', ['shop.com']],
    ['pay.shop.co.uk', ['pay.shop.co.uk', 'shop.co.uk']],
    ['mine.myshopify.com', ['mine.myshopify.com']],
    ['pay.mine.myshopify.com', ['pay.mine.myshopify.com', 'mine.myshopify.com']],
    ['myshopify.com', ['myshopify.com']],
  ])('%s belongs to %j', (name, covering) => { expect(coveringNames(name)).toEqual(covering); });

  it('a shop on a shared host is a website of its own', () => {
    expect(registeredName('mine.myshopify.com')).toBe('mine.myshopify.com');
    expect(isCoveredBy('mine.myshopify.com', 'myshopify.com')).toBe(false);
    expect([hasNamesUnder('shop.com'), hasNamesUnder('myshopify.com')]).toEqual([true, false]);
  });

  it('a look-alike name is not covered', () => {
    for (const name of ['myshop.com', 'shop.com.example.org', 'shop.co']) expect(isCoveredBy(name, 'shop.com'), name).toBe(false);
  });

  it('the closest lock at or above a name decides', () => {
    const locks = [{ website: 'shop.com', tenantId: 'a' }, { website: 'pay.shop.com', tenantId: 'b' }, { website: 'other.com', tenantId: 'c' }];
    expect(closestLock('x.pay.shop.com', locks)?.tenantId).toBe('b');
    expect(closestLock('www.shop.com', locks)?.tenantId).toBe('a');
    expect(closestLock('myshop.com', locks)).toBeNull();
  });
});

describe('the control wallet', () => {
  const EVM = '0xAbCdEf0000000000000000000000000000001234';
  it('is kept as a one-way fingerprint of the wallet for that one website', () => {
    const print = walletPrint('shop.com', 'ethereum', EVM);
    expect(print).toMatch(/^[0-9a-f]{64}$/);
    expect(walletPrint('shop.com', 'polygon', EVM.toLowerCase())).toBe(print);
    expect(walletPrint('other.com', 'ethereum', EVM)).not.toBe(print);
  });
  it('every control wallet has to be shown, and a website with none cannot move', () => {
    expect(walletsShown(['a'], ['a'])).toBe(true);
    expect(walletsShown(['a', 'b'], ['b'])).toBe(false);
    expect(walletsShown(['a', 'b'], ['b', 'a', 'c'])).toBe(true);
    expect(walletsShown(['a'], [])).toBe(false);
    expect(walletsShown([], ['a'])).toBe(false);
  });
});

describe('the two email addresses', () => {
  it.each([
    ['you@elsewhere.com', null], [' You@Elsewhere.COM ', null],
    ['me@shop.com', 'at_website'], ['me@mail.shop.com', 'at_website'],
    ['owner+shop@example.net', 'same_mailbox'], ['owner@example.net', 'same_mailbox'],
    ['', 'invalid'], ['nope', 'invalid'], ['a@b', 'invalid'], ['a@b.com, c@d.com', 'invalid'], ['a b@c.com', 'invalid'], [null, 'invalid'], [{ a: 1 }, 'invalid'],
  ])('%j: %s', (email, problem) => { expect(secondEmailProblem(email, 'www.shop.com', 'owner@example.net')).toBe(problem); });

  it('reads one Gmail mailbox behind its spellings', () => {
    for (const e of ['o.w.ner@gmail.com', 'owner+x@googlemail.com', 'OWNER@gmail.com']) expect(mailbox(e)).toBe('owner@gmail.com');
    expect(mailbox('o.wner@example.net')).toBe('o.wner@example.net');
    expect(cleanEmail(`${'a'.repeat(250)}@b.com`)).toBeNull();
  });

  it('the sign-in address may not be at the website either', () => {
    expect(mainEmailOk('me@shop.com', 'pay.shop.com')).toBe(false);
    expect(mainEmailOk('me@gmail.com', 'shop.com')).toBe(true);
    expect(mainEmailOk(null, 'shop.com')).toBe(false);
    expect(atWebsite('me@other.myshopify.com', 'mine.myshopify.com')).toBe(false);
  });
});

describe('what a change needs before its 14 days start', () => {
  const facts = (kind: ChangeKind, f: Partial<ChangeFacts> = {}): ChangeFacts =>
    ({ kind, walletsShown: false, confirmed: false, newValueReady: false, setupReady: true, ...f });

  it.each(['move', 'release'] as const)('%s: the wallet, and an email or the website; never one without the other', (kind) => {
    expect(missingSteps(facts(kind, { walletsShown: true, confirmed: true }))).toEqual([]);
    expect(missingSteps(facts(kind, { walletsShown: true }))).toEqual(['confirm']);
    expect(missingSteps(facts(kind, { confirmed: true }))).toEqual(['wallets']);
    expect(missingSteps(facts(kind))).toEqual(['wallets', 'confirm']);
  });
  it('a move also needs the new account to have named its own wallet and addresses', () => {
    expect(missingSteps(facts('move', { walletsShown: true, confirmed: true, setupReady: false }))).toEqual(['setup']);
    expect(missingSteps(facts('release', { walletsShown: true, confirmed: true, setupReady: false }))).toEqual([]);
  });
  it.each(['wallet', 'email'] as const)('%s: the current wallet and the new one or the new address', (kind) => {
    expect(missingSteps(facts(kind, { walletsShown: true, newValueReady: true }))).toEqual([]);
    expect(missingSteps(facts(kind, { newValueReady: true, confirmed: true }))).toEqual(['wallets']);
    expect(missingSteps(facts(kind, { walletsShown: true, confirmed: true }))).toEqual(['new_value']);
  });

  it('waits 14 days, with one reminder after a week', () => {
    expect(MOVE_DAYS).toBe(14);
    const start = '2026-12-20 12:00:00';
    const endsAt = plusDays(start, MOVE_DAYS);
    expect(endsAt).toBe('2027-01-03 12:00:00');
    const on = (day: number, weekTold = false) => waitStep({ endsAt, weekTold }, stampMs(start) + day * 86_400_000);
    expect([on(0), on(6.9), on(7), on(7, true), on(13.9, true), on(14, true), on(40)]).toEqual(['none', 'none', 'week', 'none', 'none', 'finish', 'finish']);
    expect(waitStep({ endsAt: null, weekTold: false }, stampMs(start) + 1e12)).toBe('none');
  });
});

describe('the numbers', () => {
  it('a listing counts for 6 hours, a payment link for 24', () => {
    expect([MAX_STALE_MS, LINK_STALE_MS]).toEqual([6 * 3_600_000, 24 * 3_600_000]);
  });
  it('each refusal has its own outcome code', () => {
    expect((['proven', 'taken', 'setup', 'retry', undefined] as const).map(websiteOutcome)).toEqual([null, 'website_taken', 'website_setup', 'website_unknown', null]);
  });
});

describe('the tables', () => {
  it('migrations-pg/0097 holds exactly the statements ensureVerifyTables runs', () => {
    const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
    const statements = read('migrations-pg/0097_verify_website_guard.sql').replace(/--[^\n]*/g, '').split(';').map(squash).filter(Boolean);
    expect(statements).toEqual(WEBSITE_GUARD_DDL.map(squash));
    expect(read('src/lib/verifyRegistry.ts')).toContain('of WEBSITE_GUARD_DDL');
  });
});

describe('the links', () => {
  it('are random, and only their hash is for storing', () => {
    const token = newToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(newToken()).not.toBe(token);
    expect(isToken(token)).toBe(true);
    for (const bad of [null, undefined, '', 'short', `${token}x`, `${token.slice(1)}%`]) expect(isToken(bad)).toBe(false);
    expect(linkUrl('https://x.test', 't', token, 'fr')).toBe(`https://x.test/verify/website?t=${token}&lang=fr`);
  });
  it('the page is kept out of search, and sends nothing to analytics', () => {
    const page = read('src/pages/verify/website.astro');
    expect(page).toContain('content="noindex, nofollow"');
    expect(page).not.toMatch(/import .*Analytics/);
    expect(read('src/middleware/securityHeaders.ts')).toContain("p === '/verify/website'");
  });
});

describe('the copy', () => {
  const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
  const paths = (v: unknown, at = ''): Record<string, string> => (typeof v === 'string' ? { [at]: v }
    : v && typeof v === 'object' ? Object.assign({}, ...Object.entries(v).map(([k, x]) => paths(x, `${at}.${k}`))) : {});
  const email = (kind: WebsiteEmailKind, over: Partial<WebsiteEmail> = {}): WebsiteEmail =>
    ({ kind, website: 'shop.com', recipient: 'main', about: 'move', appBase: 'https://x.test', link: null, endsAt: '2027-01-03T12:00:00Z', stop: null, ...over });
  const KINDS: WebsiteEmailKind[] = ['invite', 'confirm', 'started', 'week', 'done', 'canceled', 'tried', 'code_missing', 'second_stopped', 'moved_here'];

  it('has every text in EN, ES and FR, with the same placeholders', () => {
    const marks = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();
    const en = paths(getVerifyWebsite('en'));
    for (const lang of ['es', 'fr'] as const) {
      const t = paths(getVerifyWebsite(lang));
      expect(Object.keys(t)).toEqual(Object.keys(en));
      for (const k of Object.keys(en)) expect(marks(t[k]), `${lang} ${k}`).toEqual(marks(en[k]));
    }
  });
  it('leaves no placeholder in an email, in any language', () => {
    for (const lang of LANGS) for (const kind of KINDS) for (const about of ['move', 'release', 'wallet', 'email']) {
      const m = renderWebsiteEmail(email(kind, { about: kind === 'confirm' && about !== 'release' ? 'move' : about }), lang);
      expect(`${m.subject}${m.text}${m.html}`, `${lang} ${kind} ${about}`).not.toMatch(/\{\w+\}|undefined|—/);
    }
  });
  it('a warning says which day, and how to stop it', () => {
    const m = renderWebsiteEmail(email('started'), 'en');
    expect(m.subject).toBe('shop.com moves to another Almstins account on January 3, 2027');
    expect(m.text).toContain('show ownership of your control wallet');
    expect(m.text).toContain('never one that somebody gives you');
  });
  it('the refusal names nobody', () => {
    expect(strings(getVerifyWebsite('en')).join(' ')).toContain('Another account has already proven');
  });
  it('never calls a website or a wallet safe, and uses no em dash', () => {
    for (const s of LANGS.flatMap((lang) => strings(getVerifyWebsite(lang)))) {
      expect(s).not.toContain('—');
      expect(s).not.toMatch(/\b(is|are|stays?|now) safe\b|\b(es|está|son|están) segur[oa]s?\b|\b(est|sont) (sûre?s?|en sécurité)\b/i);
    }
  });
});
