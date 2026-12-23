import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { _resetSiteAge, datedName, lookupSiteAge, searchName } from '@/lib/siteAge/server/registration';

/** The registry lookup, with IANA's list and every registry stubbed. No network. */

const IANA = { services: [[['com'], ['https://rdap.registry.test/com/v1/']], [['uk'], ['http://plain.test/', 'https://rdap.uk.test']]] };
const asked: string[] = [];
let registry: (url: string) => Response | Promise<Response>;
const registered = (date: string) => new Response(JSON.stringify({ events: [
  { eventAction: 'last changed', eventDate: '2026-12-01T00:00:00Z' },
  { eventAction: 'registration', eventDate: date },
] }));

beforeEach(() => {
  _resetSiteAge();
  asked.length = 0;
  vi.useFakeTimers({ now: Date.parse('2026-12-20T00:00:00Z'), toFake: ['Date'] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  registry = () => registered('2026-09-22T10:00:00Z');
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    asked.push(url);
    return url === 'https://data.iana.org/rdap/dns.json' ? new Response(JSON.stringify(IANA)) : registry(url);
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('which name is looked up', () => {
  it.each([
    ['pay.shop.com', 'shop.com'],
    ['a.b.shop.co.uk', 'shop.co.uk'],
    ['shop.vercel.app', null],      // a shared host: the date would be Vercel's
    ['someone.github.io', null],
    ['1.2.3.4', null],
    ['localhost', null],
    ['co.uk', null],
  ])('%s → %s', (host, name) => {
    expect(datedName(host)).toBe(name);
  });
  it('the regulators\' list is searched for the registered name, or the site\'s own on a shared host', () => {
    expect(searchName('app.joincoinz.com')).toBe('joincoinz.com');
    expect(searchName('shop.vercel.app')).toBe('shop.vercel.app');
    expect(searchName('1.2.3.4')).toBe('1.2.3.4');
  });
});

describe('lookupSiteAge', () => {
  it('sends the registry the registered name only, and reads the registration date', async () => {
    expect(await lookupSiteAge('pay.shop.com')).toEqual({ status: 'known', domain: 'shop.com', registered: '2026-09-22', isNew: true });
    expect(asked).toEqual(['https://data.iana.org/rdap/dns.json', 'https://rdap.registry.test/com/v1/domain/shop.com']);
  });

  it('remembers the date and the list', async () => {
    await lookupSiteAge('shop.com');
    await lookupSiteAge('www2.shop.com');
    await lookupSiteAge('other.com');
    expect(asked).toHaveLength(3);
  });

  it('uses the https address of a registry that lists both', async () => {
    await lookupSiteAge('shop.co.uk');
    expect(asked[1]).toBe('https://rdap.uk.test/domain/shop.co.uk');
  });

  it('.io is asked though IANA does not list its registry', async () => {
    expect((await lookupSiteAge('norevia.io')).status).toBe('known');
    expect(asked[1]).toBe('https://rdap.identitydigital.services/rdap/domain/norevia.io');
  });

  it.each([
    ['an ending with no registry', 'example.zz', () => registered('2020-01-01T00:00:00Z')],
    ['a registry with no date', 'shop.com', () => new Response(JSON.stringify({ events: [] }))],
    ['a name the registry does not have', 'shop.com', () => new Response('', { status: 404 })],
    ['a registry that fails', 'shop.com', () => new Response('', { status: 500 })],
    ['a registry that sends nonsense', 'shop.com', () => new Response('<html>')],
    ['a registry that cannot be reached', 'shop.com', () => { throw new Error('ECONNREFUSED shop.com'); }],
  ])('%s → unknown, never a throw', async (_name, host, answer) => {
    registry = answer;
    expect(await lookupSiteAge(host)).toEqual({ status: 'unknown' });
  });

  it('a failure is asked again next time, and the name stays out of the log', async () => {
    registry = () => { throw new Error('ECONNREFUSED shop.com'); };
    await lookupSiteAge('shop.com');
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain('shop.com');
    registry = () => registered('2019-01-01T00:00:00Z');
    expect(await lookupSiteAge('shop.com')).toMatchObject({ status: 'known', isNew: false });
  });
});
