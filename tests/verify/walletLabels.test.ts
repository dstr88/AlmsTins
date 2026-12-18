import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The wallet labels: what earns each one, every move between them, the dates, the marks and colors,
 * the key "What the labels mean" on each page that shows a label, and what an agent is told.
 *
 *   website lists it + test passed  → Verified
 *   test passed                     → Claimed
 *   website lists it                → Listed
 *   neither                         → No record
 *   two accounts                    → Disputed (verifyEntities.ts; mirrorGuard and claimCanonical)
 *
 * Every address, domain and date here is made up.
 */

// check.ts pulls in modules that open a database pool when they load; nothing here needs one.
vi.mock('@/lib/db', () => ({ db: { execute: async () => { throw new Error('DB-free unit test: db was called'); } } }));
const registry = vi.hoisted(() => ({ address: vi.fn<(v: string) => Promise<any>>() }));
vi.mock('@/lib/verifyEntities', () => ({
  lookupVerifiedAddress: (v: string) => registry.address(v),
  lookupVerifiedUrl: async () => null,
}));
vi.mock('@/lib/agentKeys', () => ({ authenticateAgentKey: async () => null }));

import { walletStanding, decideAnchorLoss, type MerchantAddressRow } from '../../src/lib/verifyAnchor';
import { VERIFY_LABELS, VERIFY_LABEL_MARKS, labelForLevel, walletLabelView } from '../../src/lib/verifyLabels';
import { verifyLabelsCopy } from '../../src/i18n/verifyLabels';
import { LAST_TESTED_DATA, LAST_TESTED_DDL } from '../../src/lib/verifyRegistry';
import { summarizeChecks, nextTrustStatus, parseReadout } from '../../src/lib/agentVault/trustPolicy';
import { walletResult } from '../helpers/agentVault';
import { GET as check } from '../../src/pages/api/verify/check';
import { GET as lookup } from '../../src/pages/api/verify/lookup';

const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const LANGS = ['en', 'es', 'fr'] as const;

const CUTOFF = '2026-12-15 12:00:00';
const FRESH = '2026-12-16 06:00:00';
const STALE = '2026-12-14 06:00:00';

/** A row the satoshi test proved; with a domain, one a website also lists. */
const tested = (over: Partial<MerchantAddressRow> = {}): MerchantAddressRow => ({
  proofMethod: 'micro_deposit', proofDomain: null, provenAt: '2026-03-01 09:00:00',
  domainAnchoredAt: null, lastConfirmedAt: null, lastTestedAt: '2026-03-01 09:00:00', ...over,
});
const anchor = (confirmed = FRESH) => ({ proofDomain: 'shop.example', domainAnchoredAt: '2026-06-01 00:00:00', lastConfirmedAt: confirmed });
/** A row only a website's list stands behind. */
const listed = (over: Partial<MerchantAddressRow> = {}): MerchantAddressRow =>
  tested({ proofMethod: 'well_known', provenAt: '2026-06-01 00:00:00', lastTestedAt: null, ...anchor(), ...over });
const level = (...rows: MerchantAddressRow[]) => walletStanding(rows, CUTOFF).level;

describe('what earns each label', () => {
  it('the table: website and test, test only, website only, neither', () => {
    expect(level(tested(anchor()))).toBe('verified');
    expect(level(tested())).toBe('claimed');
    expect(level(listed())).toBe('listed');
    expect(level()).toBeNull();
    expect(labelForLevel(null)).toBe('none');
  });

  it('a website file or an encrypted list alone is never Verified', () => {
    for (const proofMethod of ['well_known', 'roster_encrypted']) expect(level(listed({ proofMethod }))).toBe('listed');
  });

  it('a claim made under the old rule stays Claimed with no date, and a listing never lifts it', () => {
    const legacy = tested({ lastTestedAt: null });
    expect(walletStanding([legacy], CUTOFF)).toEqual({ level: 'claimed', claimedSince: null, lastTestedAt: null, domain: null, listedSince: null });
    expect(level(tested({ lastTestedAt: null, ...anchor() }))).toBe('claimed');
    expect(level(legacy, listed())).toBe('claimed');
  });
});

describe('every move between labels', () => {
  it('Claimed becomes Verified when the website lists it, and Listed does when the test is passed', () => {
    expect([level(tested()), level(tested(anchor()))]).toEqual(['claimed', 'verified']);
    expect([level(listed()), level(tested({ ...anchor(), provenAt: FRESH, lastTestedAt: FRESH }))]).toEqual(['listed', 'verified']);
  });

  it('when the listing is no longer confirmed, Verified reads Claimed and Listed stops showing', () => {
    expect(level(tested(anchor(STALE)))).toBe('claimed');
    expect(walletStanding([tested(anchor(STALE))], CUTOFF)).toMatchObject({ domain: null, listedSince: null });
    expect(level(listed({ lastConfirmedAt: STALE }))).toBeNull();
  });

  it('when the website drops it, the test keeps Claimed and a list-only row lapses', () => {
    expect(decideAnchorLoss('micro_deposit')).toBe('unanchor');
    expect(decideAnchorLoss('well_known')).toBe('lapse');
    expect(decideAnchorLoss('roster_encrypted')).toBe('lapse');
  });

  it('no label drops because a test is old', () => {
    const old = { provenAt: '2019-01-01 00:00:00', lastTestedAt: '2019-01-01 00:00:00' };
    expect(level(tested(old))).toBe('claimed');
    expect(level(tested({ ...old, ...anchor() }))).toBe('verified');
  });
});

describe('the dates, over every network the account holds the wallet on', () => {
  const ethereum = tested({ provenAt: '2026-05-01 00:00:00', lastTestedAt: '2026-05-01 00:00:00' });
  const polygon = tested({ provenAt: '2026-02-01 00:00:00', lastTestedAt: '2026-04-01 00:00:00' });
  const avalanche = tested({ provenAt: '2026-07-01 00:00:00', lastTestedAt: '2026-11-01 00:00:00' });

  it('Claimed since is the oldest claim and Last tested the newest test, whatever the order', () => {
    const want = { level: 'claimed', claimedSince: '2026-02-01 00:00:00', lastTestedAt: '2026-11-01 00:00:00' };
    expect(walletStanding([ethereum, polygon, avalanche], CUTOFF)).toMatchObject(want);
    expect(walletStanding([avalanche, ethereum, polygon], CUTOFF)).toMatchObject(want);
  });

  it('the test on one network and the listing on another are two facts about one wallet: Verified', () => {
    expect(walletStanding([polygon, listed()], CUTOFF)).toEqual({
      level: 'verified', claimedSince: '2026-02-01 00:00:00', lastTestedAt: '2026-04-01 00:00:00',
      domain: 'shop.example', listedSince: '2026-06-01 00:00:00',
    });
  });

  it('a listed row never lends its date to the claim', () => {
    const s = walletStanding([listed({ provenAt: '2020-01-01 00:00:00' }), avalanche], CUTOFF);
    expect(s.claimedSince).toBe('2026-07-01 00:00:00');
  });

  it('Listed has the website’s own date and no test date', () => {
    expect(walletStanding([listed()], CUTOFF)).toEqual({
      level: 'listed', claimedSince: null, lastTestedAt: null, domain: 'shop.example', listedSince: '2026-06-01 00:00:00',
    });
  });

  it('a date an older answer does not carry is left out of the card, never guessed', () => {
    const view = walletLabelView({ level: 'verified', since: null, domain: 'shop.example', label: null }, 'clean');
    expect(view).toMatchObject({ claimedSince: null, lastTestedAt: null, website: { domain: 'shop.example', since: null } });
  });
});

describe('the column', () => {
  const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
  it('migration 0090 holds exactly what ensureVerifyTables adds, and is additive', () => {
    const sql = read('migrations-pg/0090_verify_last_tested.sql').replace(/^\s*--.*$/gm, '');
    const statements = sql.split(';').map(squash).filter(Boolean);
    expect(statements).toEqual([...LAST_TESTED_DDL, ...LAST_TESTED_DATA].map(squash));
    expect(sql).not.toMatch(/\b(DROP|DELETE|TRUNCATE|NOT NULL)\b/);
  });
  it('the one-time dates go only to rows a bound test proved, never to a claim under the old rule', () => {
    expect(LAST_TESTED_DATA[0]).toContain("c.rule = 'bound_v1' AND c.status = 'proven'");
    expect(LAST_TESTED_DATA[0]).toContain('verify_destinations.legacy_unbound = false');
  });
});

// ── How it looks ─────────────────────────────────────────────────────────────

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
let Badge: (p: any) => React.ReactElement;
let Key: (p: any) => React.ReactElement;
const html = (C: any, props: object = {}) => renderToStaticMarkup(React.createElement(C, props));
beforeAll(async () => {
  (globalThis as any).React = React;
  Badge = (await import('../../src/components/verify/labels/VerifyLabelBadge')).VerifyLabelBadge;
  Key = (await import('../../src/components/verify/labels/VerifyLabelKey')).VerifyLabelKey;
});

describe('a label reads without its color', () => {
  it('each has its own word and its own mark, in every language, and none is a shield', () => {
    expect(VERIFY_LABEL_MARKS).toEqual({ verified: '✓', claimed: '◑', listed: '≡', disputed: '⇄', none: '–' });
    for (const lang of LANGS) {
      const shown = VERIFY_LABELS.map((label) => text(html(Badge, { label, lang })));
      expect(new Set(shown).size).toBe(5);
      VERIFY_LABELS.forEach((label, i) => expect(shown[i]).toBe(`${verifyLabelsCopy[lang].names[label]} ${VERIFY_LABEL_MARKS[label]}`));
      expect(shown.join('')).not.toMatch(/🛡|⛨/u);
    }
  });

  it('after a safety warning the badge is neutral: no color and no mark', () => {
    const after = html(Badge, { label: 'verified', neutral: true });
    expect(after).toContain('vl-badge--neutral');
    expect(after).not.toMatch(/vl-badge--verified|✓/);
  });

  it('the two colors mean the two facts, from the shared tokens only, and yellow is not one of them', () => {
    const css = read('src/components/verify/labels/verifyLabels.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = (cls: string) => css.match(new RegExp(`\\.${cls} \\{([^}]*)\\}`))![1];
    expect(rule('vl-badge--verified')).toMatch(/background: var\(--gain\)/);
    expect(rule('vl-badge--claimed').trim()).toBe('color: var(--gain); border-color: var(--listed);');
    expect(rule('vl-badge--listed').trim()).toBe('color: var(--listed); border-color: var(--gain);');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|--warning/i);
    expect(read('src/styles/tokens.css')).toMatch(/--listed:\s*#[0-9a-f]{6};/i);
  });
});

describe('the key', () => {
  it.each(LANGS)('%s: the five labels with their meanings, and both lines under them', (lang) => {
    const shown = text(html(Key, { lang }));
    const t = verifyLabelsCopy[lang];
    expect(shown).toContain(t.keyTitle);
    for (const label of VERIFY_LABELS) expect(shown).toContain(`${t.names[label]} ${VERIFY_LABEL_MARKS[label]} ${t.meanings[label]}`);
    for (const line of t.foot) expect(shown).toContain(line);
  });

  it('on the owner’s dashboard, Claimed speaks to the owner', () => {
    const shown = text(html(Key, { owner: true }));
    expect(shown).toContain(verifyLabelsCopy.en.claimedOwner);
    expect(shown).not.toContain(verifyLabelsCopy.en.meanings.claimed);
  });

  it('is the one shared component on every page that shows a label', () => {
    for (const file of [
      'src/components/WalletChecker.tsx', 'src/components/verify/VerifyScan.tsx', 'src/components/verify/VerifyDashboard.tsx',
      'src/components/agentics/RegistryPanel.tsx', 'src/pages/agentics/docs.astro',
    ]) {
      const source = read(file);
      expect(source, file).toMatch(/import \{ VerifyLabelKey \} from '[^']*labels\/VerifyLabelKey';/);
      expect(source, file).toMatch(/<VerifyLabelKey[ /]/);
      expect(source, file).not.toContain(verifyLabelsCopy.en.meanings.listed); // the words live in one module
    }
    expect(read('src/components/verify/VerifyDashboard.tsx')).toMatch(/<VerifyLabelKey [^>]*\bowner\b/);
  });

  it('the scanner shows it before anything is checked', async () => {
    const VerifyScan = (await import('../../src/components/verify/VerifyScan')).default;
    for (const lang of LANGS) expect(text(html(VerifyScan, { lang }))).toContain(verifyLabelsCopy[lang].keyTitle);
  });

  it('the words never call an address safe, never say Almstins stops anything, and have no em dash', () => {
    for (const lang of LANGS) {
      const all = JSON.stringify(verifyLabelsCopy[lang]);
      expect(all).not.toMatch(/—|\bblocks?\b|prevents?|protects?|bloquea|protege|bloque\b|protège/i);
      expect(verifyLabelsCopy[lang].names).not.toHaveProperty('registered');
    }
  });
});

// ── What an agent is told ────────────────────────────────────────────────────

const ADDR = '0x' + 'b'.repeat(40);
const hit = (over: Record<string, unknown> = {}) => ({
  source: 'merchant', level: 'verified', since: '2026-06-01 00:00:00', claimedSince: '2026-03-01 09:00:00', lastTestedAt: '2026-11-01 10:00:00',
  domain: 'shop.example', provingDomain: 'shop.example', label: null, chain: 'ethereum', ...over,
});
const LISTED_HIT = hit({ level: 'listed', claimedSince: null, lastTestedAt: null });
const CLAIMED_HIT = hit({ level: 'claimed', since: '2026-03-01 09:00:00', domain: null, provingDomain: null });
const call = async (route: any, param: string, expectDomain?: string) => {
  const url = new URL('https://almstins.com/api');
  url.searchParams.set(param, ADDR);
  if (expectDomain) url.searchParams.set('expect', expectDomain);
  const res = await route({ request: new Request(url), url, clientAddress: '203.0.113.9' });
  return res.json();
};
beforeEach(() => { registry.address.mockReset().mockResolvedValue(null); });

describe('/api/verify/check', () => {
  it('Listed: level listed, status as today, no test dates, and a warning that nobody tested the wallet', async () => {
    registry.address.mockResolvedValue(LISTED_HIT);
    const body = await call(check, 'value', 'shop.example');
    expect(body).toMatchObject({ status: 'proven', level: 'listed', domain: 'shop.example', since: '2026-06-01', claimedSince: null, lastTestedAt: null });
    expect(body.warning).toContain('Nobody has tested who controls the wallet.');
    expect((await call(check, 'value', 'other.example')).status).toBe('mismatch');
  });

  it('Verified and Claimed keep their level and status, and add the dates', async () => {
    registry.address.mockResolvedValue(hit());
    const verified = await call(check, 'value');
    expect(verified).toMatchObject({ status: 'proven', level: 'verified', since: '2026-06-01', claimedSince: '2026-03-01', lastTestedAt: '2026-11-01' });
    expect(verified.warning).not.toContain('Nobody has tested');
    registry.address.mockResolvedValue(CLAIMED_HIT);
    expect(await call(check, 'value')).toMatchObject({ status: 'unanchored', level: 'claimed', domain: null, claimedSince: '2026-03-01', lastTestedAt: '2026-11-01' });
  });

  it('nothing an agent reads today was renamed or removed', async () => {
    const body = await call(check, 'value');
    for (const key of ['v', 'status', 'level', 'domain', 'label', 'chain', 'since', 'proofAgeDays', 'checkedAt', 'reason', 'addressFormat', 'warning']) expect(body).toHaveProperty(key);
    expect(body).toMatchObject({ status: 'unknown', level: null, claimedSince: null, lastTestedAt: null });
  });
});

describe('/api/verify/lookup', () => {
  it('Listed names the website; Claimed names nobody', async () => {
    registry.address.mockResolvedValue(LISTED_HIT);
    expect(await call(lookup, 'address')).toMatchObject({ level: 'listed', provingDomain: 'shop.example', since: '2026-06-01', claimedSince: null, lastTestedAt: null });
    registry.address.mockResolvedValue({ ...CLAIMED_HIT, domain: 'shop.example', label: 'Shop' });
    expect(await call(lookup, 'address')).toMatchObject({ level: 'claimed', domain: null, provingDomain: null, label: null, claimedSince: '2026-03-01' });
  });

  it('when the registry cannot be read it says so, so no page calls that No record', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    registry.address.mockRejectedValue(new Error('down'));
    expect(await call(lookup, 'address')).toMatchObject({ level: null, unavailable: true });
  });
});

describe('Agentics trust', () => {
  const AT = '2026-12-16T12:00:00.000Z';
  const read_ = (lvl: 'verified' | 'listed' | 'claimed' | null, claimedElsewhere = false) =>
    summarizeChecks({ wallet: walletResult(), verify: { level: lvl, domain: lvl === 'verified' || lvl === 'listed' ? 'shop.example' : null, claimedElsewhere }, checkedAt: AT });

  it('Listed is trusted as a website-only address is today: the same result, pill and domain as Verified', () => {
    for (const elsewhere of [false, true]) {
      const { tested: a, ...onList } = read_('listed', elsewhere);
      const { tested: b, ...both } = read_('verified', elsewhere);
      expect(onList).toEqual(both);
      expect([a, b]).toEqual([false, true]);
      expect(onList).toMatchObject({ verify: 'proven', provenBy: 'shop.example', result: 'pass', hits: [] });
      expect(nextTrustStatus(null, read_('listed', elsewhere))).toBe(nextTrustStatus(null, read_('verified', elsewhere)));
    }
  });

  it('a claim by another account still counts against Claimed and No record', () => {
    expect(read_('claimed', true).hits).toEqual(['claimedElsewhere']);
    expect(read_(null, true).hits).toEqual(['claimedElsewhere']);
  });

  it('a readout stored before the two were told apart still parses, with the test unknown', () => {
    const { tested: _gone, ...stored } = read_('verified');
    expect(parseReadout(JSON.stringify(stored))).toEqual({ ...stored, tested: null });
  });
});

describe('User Agreement and Privacy Policy v1.29 describe the same labels', () => {
  it('in every language: the website and the test for Verified, the website alone for Listed', async () => {
    const terms = await import('../../src/i18n/termsOfService');
    const policy = await import('../../src/i18n/privacyPolicy');
    for (const lang of LANGS) {
      for (const doc of [terms, policy]) {
        expect(doc[lang].body).toContain('1.29');
        expect(doc[lang].body).toContain('<strong>');
        expect(doc[lang].body, lang).toMatch(/Listed/);
      }
      const b5 = terms[lang].body.slice(terms[lang].body.indexOf('B.5.7'), terms[lang].body.indexOf('B.6'));
      expect(b5, lang).toMatch(/Listed/);
    }
  });
});
