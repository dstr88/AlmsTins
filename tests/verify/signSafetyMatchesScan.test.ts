import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runScanCheck } from '@/lib/verifyScanCheck';
import { screenSignValue } from '@/lib/verifySignScreen';

/**
 * The Verify dashboard's "Verify a sign" safety screen gives the answer the public scanner gives
 * for the same value (Verify check, Dec 14, 2026).
 *
 * Found: with no scam flag, full coverage and 3 community reports, /verify/scan said "Caution" and
 * the dashboard said "✓ No known scam signals". The scanner turned any community report into a
 * caution (addressSafetyVerdict); the dashboard read scamLevel alone. The dashboard also showed no
 * warning for a bc1 address with a typo, which the scanner, the add form and the wallet checker do.
 *
 * Each wallet-check and dapp-check answer below is given to both screens through a stubbed fetch.
 * Every address is invented.
 */

const ADDRESS = '0x' + '1'.repeat(40);
const URL_VALUE = 'https://pay.example.test/checkout';
const MISS = { ok: true, verified: false, level: null, since: null, source: null, domain: null, provingDomain: null, label: null, chain: null };

function fakeFetch(answers: Record<string, unknown>) {
  const impl = async (input: unknown) => {
    const path = String(input).split('?')[0];
    if (!(path in answers)) throw new Error('offline');
    return { json: async () => answers[path] };
  };
  return impl as unknown as typeof fetch;
}

const wallet = (result: Record<string, unknown>) => ({ ok: true, result: { coverage: { goplus: 'ran' }, ...result } });

const ADDRESS_CASES: { name: string; reply: unknown; expected: string }[] = [
  { name: 'no flag, full coverage, 3 community reports', reply: wallet({ scamLevel: 'clean', partialCoverage: false, chainabuseReports: 3 }), expected: 'caution' },
  { name: 'no flag, full coverage, no reports', reply: wallet({ scamLevel: 'clean', partialCoverage: false, chainabuseReports: 0 }), expected: 'clean' },
  { name: 'no flag, full coverage, reports not asked', reply: wallet({ scamLevel: 'clean', partialCoverage: false, chainabuseReports: null }), expected: 'clean' },
  { name: 'no flag, partial coverage', reply: wallet({ scamLevel: 'clean', partialCoverage: true, chainabuseReports: 0 }), expected: 'unclear' },
  { name: 'no flag, partial coverage, 2 reports', reply: wallet({ scamLevel: 'clean', partialCoverage: true, chainabuseReports: 2 }), expected: 'caution' },
  { name: 'a mixer alone', reply: wallet({ scamLevel: 'caution', partialCoverage: false, chainabuseReports: 0 }), expected: 'caution' },
  { name: 'a confirmed flag with reports', reply: wallet({ scamLevel: 'danger', partialCoverage: false, chainabuseReports: 5 }), expected: 'danger' },
  { name: 'an answer with no scam level', reply: wallet({ partialCoverage: false, chainabuseReports: 0 }), expected: 'error' },
  { name: 'a scam level the checker never gives', reply: wallet({ scamLevel: 'safe', partialCoverage: false, chainabuseReports: 0 }), expected: 'error' },
  { name: 'an answer that does not say whether coverage was full', reply: wallet({ scamLevel: 'clean', chainabuseReports: 0 }), expected: 'unclear' },
  { name: 'a refused check', reply: { ok: false, error: 'rate limited' }, expected: 'error' },
];

const SITE_CASES: { name: string; reply: unknown; expected: string }[] = [
  { name: 'green', reply: { ok: true, verdict: 'green' }, expected: 'clean' },
  { name: 'yellow', reply: { ok: true, verdict: 'yellow' }, expected: 'unclear' },
  { name: 'yellow because a source raised a warning', reply: { verdict: 'yellow', reason: 'warning' }, expected: 'caution' },
  { name: 'yellow because the site is under six months old', reply: { verdict: 'yellow', reason: 'new' }, expected: 'new' },
  { name: 'yellow because a source was unreachable', reply: { verdict: 'yellow', limited: true, reason: 'limited' }, expected: 'unclear' },
  { name: 'red', reply: { ok: true, verdict: 'red' }, expected: 'danger' },
  { name: 'no verdict', reply: { ok: false, error: 'rate limited' }, expected: 'error' },
];

describe('"Verify a sign" and /verify/scan give one answer for the same address', () => {
  it.each(ADDRESS_CASES)('$name → $expected', async ({ reply, expected }) => {
    const f = fakeFetch({ '/api/verify/lookup': MISS, '/api/wallet-check': reply });
    const scan = await runScanCheck(ADDRESS, f);
    const sign = await screenSignValue(ADDRESS, f);
    expect(scan.safety).toBe(expected);
    expect(sign.safety).toBe(expected);
  });

  it('an unreachable checker is an error on both, never clean', async () => {
    const f = fakeFetch({ '/api/verify/lookup': MISS });
    expect((await runScanCheck(ADDRESS, f)).safety).toBe('error');
    expect((await screenSignValue(ADDRESS, f)).safety).toBe('error');
  });
});

describe('"Verify a sign" and /verify/scan give one answer for the same link', () => {
  it.each(SITE_CASES)('$name → $expected', async ({ reply, expected }) => {
    const f = fakeFetch({ '/api/verify/lookup': MISS, '/api/dapp-check': reply });
    expect((await runScanCheck(URL_VALUE, f)).safety).toBe(expected);
    expect((await screenSignValue(URL_VALUE, f)).safety).toBe(expected);
  });
});

describe('"Verify a sign" shows what a bc1 address\'s own format says', () => {
  const TYPO = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdx';

  it('hands back the screened address, so its format can be read', async () => {
    const f = fakeFetch({ '/api/wallet-check': wallet({ scamLevel: 'clean', partialCoverage: true }) });
    expect((await screenSignValue(`bitcoin:${TYPO}?amount=0.1`, f)).address).toBe(TYPO);
    expect((await screenSignValue(URL_VALUE, fakeFetch({ '/api/dapp-check': { verdict: 'green' } }))).address).toBeNull();
  });

  it('renders the address format warning for the checked address, as the scanner does', () => {
    const src = readFileSync('src/components/verify/VerifyDashboard.tsx', 'utf8');
    const sign = src.slice(src.indexOf('function VerifySign('));
    const body = sign.slice(0, sign.indexOf('\nfunction ') > 0 ? sign.indexOf('\nfunction ') : undefined);
    expect(body).toMatch(/<AddressFormatWarning address=\{signAddress\}/);
  });
});
