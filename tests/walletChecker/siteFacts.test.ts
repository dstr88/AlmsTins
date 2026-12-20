import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { getSiteFacts, regulatorNote, regulatorSearchUrl, siteAgeText, sourceDetail } from '@/i18n/components/siteFacts';
import { en, es, fr } from '@/i18n/walletChecker';

/** The words next to a website's answer (plan approved Dec 20, 2026). */

const LOCALES = [['en', en], ['es', es], ['fr', fr]] as const;
const NOW = Date.parse('2026-12-20T12:00:00Z');

describe.each(LOCALES)('%s', (lang, l) => {
  const t = getSiteFacts(lang);
  const all = [...Object.values(t), l.js.verdictWarning, l.js.verdictNew, l.js.tipWarning, l.js.tipNew, l.js.cleanNotSafe, l.checker.scamReported, l.checker.scamReportedNote];

  it('one or two flags are never called a false alarm, and the line says what not to do', () => {
    const said = sourceDetail({ detail: 'x', engines: { flagged: 1, total: 93 } }, lang);
    expect(said).toMatch(/93/);
    expect(said).toMatch(/Don’t connect a wallet or send money|No conectes una billetera ni envíes dinero|Ne connectez pas de portefeuille et n’envoyez pas d’argent/);
    expect(JSON.stringify([l, t])).not.toMatch(/false alarm|falsa alarma|fausse alerte|fausse alarme/i);
  });

  it('green says the lists mostly cover phishing', () => {
    expect(l.js.cleanNotSafe).toMatch(/mostly cover phishing|sobre todo el phishing|surtout le phishing/);
  });

  it('an old name clears nothing, a new one asks for care, and no date says so', () => {
    const old = siteAgeText({ status: 'known', domain: 'a.com', registered: '2015-12-04', isNew: false }, lang, NOW);
    const young = siteAgeText({ status: 'known', domain: 'a.com', registered: '2026-09-22', isNew: true }, lang, NOW);
    expect(old).toContain('a.com');
    expect(old).toContain(t.olderSite);
    expect(young).toContain(t.newSite);
    expect(`${old}${young}`).not.toMatch(/\{\w+\}/);
    expect(siteAgeText({ status: 'unknown' }, lang, NOW)).toBe(t.ageUnknown);
  });

  it('a site missing from the regulators\' list is not cleared', () => {
    expect(regulatorNote('a.com', lang)).toContain('a.com');
    expect(regulatorNote('a.com', lang)).toMatch(/clears nothing|no descarta nada|n’écarte rien/);
  });

  it('never "safe", no em dashes', () => {
    for (const s of all) {
      expect(s).not.toContain('—');
      expect(s.replace(/not that it is safe|no que sea seguro|pas que ce site est sûr|Assurez-vous/, '')).not.toMatch(/\bsafe\b|\bseguro\b|\bsûr\b/i);
    }
  });
});

it('the regulators\' link carries the site\'s name and nothing else, and opens without a referrer', () => {
  expect(regulatorSearchUrl('a.com/?x=1&y')).toBe('https://www.iosco.org/i-scan/?keywords=a.com%2F%3Fx%3D1%26y');
  const src = readFileSync('src/components/checker/SiteFacts.astro', 'utf8');
  expect(src).toContain('rel="noopener noreferrer"');
  // The page never calls IOSCO itself.
  expect(readFileSync('src/pages/api/dapp-check.ts', 'utf8')).not.toContain('iosco.org');
});
