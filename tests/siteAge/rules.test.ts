import { describe, it, expect } from 'vitest';
import { isNewSite, readSiteAge, registeredAgo, registeredOn, siteAgeFrom } from '@/lib/siteAge/rules';

const at = (s: string) => Date.parse(s);

describe('a new site is one registered less than six calendar months ago', () => {
  it.each([
    ['2026-06-29T04:24:16Z', '2026-12-29T04:24:15Z', true],
    ['2026-06-29T04:24:16Z', '2026-12-29T04:24:16Z', false],
    ['2026-08-31T00:00:00Z', '2027-02-27T23:59:59Z', true],
    ['2026-08-31T00:00:00Z', '2027-02-28T00:00:00Z', false],
    ['2026-01-23T02:57:08Z', '2026-12-20T00:00:00Z', false],
  ])('registered %s, checked %s → %s', (registered, now, isNew) => {
    expect(isNewSite(at(registered), at(now))).toBe(isNew);
  });
});

describe('a date we cannot use is unknown, never a guess', () => {
  it.each([null, undefined, '', 'not a date', '2031-01-01T00:00:00Z'])('%j', (date) => {
    expect(siteAgeFrom('example.com', date, at('2026-12-20T00:00:00Z'))).toEqual({ status: 'unknown' });
  });
  it.each([null, {}, { status: 'known' }, { status: 'known', domain: 'a.com', registered: 'yesterday' }, 'old'])('a reply of %j', (v) => {
    expect(readSiteAge(v)).toEqual({ status: 'unknown' });
  });
});

describe('the words for an age', () => {
  const now = at('2026-12-20T12:00:00Z');
  it.each([
    ['2026-12-20', 'en', 'today'],
    ['2026-12-19', 'en', '1 day ago'],
    ['2026-11-21', 'en', '29 days ago'],
    ['2026-09-22', 'en', '2 months ago'],
    ['2026-01-23', 'en', '10 months ago'],
    ['2015-12-04', 'en', '11 years ago'],
    ['2026-09-20', 'es', 'hace 3 meses'],
    ['2026-09-20', 'fr', 'il y a 3 mois'],
  ])('%s in %s: %s', (date, lang, said) => {
    expect(registeredAgo(date, lang, now)).toBe(said);
  });
  it('the day is the registry\'s UTC day', () => {
    expect(registeredOn('2026-09-22', 'en')).toBe('September 22, 2026');
    expect(registeredOn('2026-09-22', 'es')).toBe('22 de septiembre de 2026');
    expect(registeredOn('2026-09-22', 'fr')).toBe('22 septembre 2026');
  });
});
