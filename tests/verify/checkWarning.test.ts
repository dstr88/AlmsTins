import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { checkWarning, type CheckWarningInput } from '../../src/lib/verifyCheckWarning';

/**
 * The `warning` sentence on every 200 answer from /api/verify/check (claudeCheckWarning plan,
 * approved Nov 30, 2026). A warning that names the hazard and what it costs changes what an agent
 * does; a code alone does not. These tests hold each sentence to that, hold the word "safe" out of
 * all of them, and hold the rest of the answer exactly as it was.
 */

vi.mock('@/lib/db', () => ({ db: { execute: async () => { throw new Error('DB-free unit test: db was called'); } } }));
const entities = vi.hoisted(() => ({
  address: vi.fn<(v: string) => Promise<any>>(),
  url: vi.fn<(v: string) => Promise<any>>(),
}));
vi.mock('@/lib/verifyEntities', () => ({
  lookupVerifiedAddress: (v: string) => entities.address(v),
  lookupVerifiedUrl: (v: string) => entities.url(v),
}));
vi.mock('@/lib/agentKeys', () => ({ authenticateAgentKey: vi.fn(async () => null) }));
vi.mock('@/lib/checkCounts', () => ({ countCheck: vi.fn(async () => undefined) }));

import { GET } from '../../src/pages/api/verify/check';

const base: CheckWarningInput = { status: 'unknown', reason: null, domain: null, expect: null, since: null, isQrValue: false };
const w = (over: Partial<CheckWarningInput>) => checkWarning({ ...base, ...over });

const ALL: CheckWarningInput[] = [];
for (const isQrValue of [false, true]) {
  for (const expect of [null, 'acme.com']) {
    ALL.push(
      { ...base, isQrValue, expect, status: 'proven', domain: 'acme.com', since: '2026-10-04' },
      { ...base, isQrValue, expect, status: 'proven', domain: 'acme.com', since: null },
      { ...base, isQrValue, expect, status: 'proven', domain: 'acme.com', since: '2026-10-04', listedOnly: true },
      { ...base, isQrValue, expect, status: 'mismatch', domain: 'billing-co.com' },
      { ...base, isQrValue, expect, status: 'unanchored' },
      { ...base, isQrValue, expect, status: 'unknown' },
      { ...base, isQrValue, expect, status: 'unknown', reason: 'disputed' },
    );
  }
}

describe('checkWarning: the sentences', () => {
  it('mismatch names both domains, the cost and a hold with the expected business', () => {
    expect(w({ status: 'mismatch', domain: 'billing-co.com', expect: 'acme.com' })).toBe(
      'This address is proven by billing-co.com, not by acme.com. Money sent here goes to a different business than the one you expect, and a crypto payment cannot be reversed. Hold the payment and confirm the address with acme.com through a contact you already trust.',
    );
  });

  it('unknown names the hazard, the cost and a hold', () => {
    expect(w({ status: 'unknown' })).toBe(
      'No business has proven this address, so nothing here shows who receives a payment sent to it. A crypto payment cannot be reversed. Hold the payment and confirm it with the payee out of band.',
    );
  });

  it('unanchored says no website vouches for it now, and that a swapped address would look the same', () => {
    expect(w({ status: 'unanchored' })).toBe(
      'A proof is on record for this address, but no website vouches for it now. A swapped or outdated address would look the same. A crypto payment cannot be reversed. Hold the payment and confirm it with the payee out of band.',
    );
  });

  it('unknown with reason disputed says two accounts claim it', () => {
    expect(w({ status: 'unknown', reason: 'disputed' })).toBe(
      'Two accounts claim this address, so nobody vouches for it until one withdraws. A crypto payment cannot be reversed. Hold the payment and confirm it with the payee out of band.',
    );
  });

  it('proven with expect names the domain and the date, and says what the proof does not show', () => {
    expect(w({ status: 'proven', domain: 'acme.com', since: '2026-10-04', expect: 'acme.com' })).toBe(
      "Proven by acme.com since 2026-10-04. This shows who published the address. It doesn't show that this payment is the right one.",
    );
  });

  it('proven without expect also asks the agent to check the business', () => {
    expect(w({ status: 'proven', domain: 'acme.com', since: '2026-10-04' })).toBe(
      "Proven by acme.com since 2026-10-04. This shows who published the address. It doesn't show that this payment is the right one. Check that this is the business you mean to pay.",
    );
  });

  it('proven by a website alone says nobody tested the wallet', () => {
    expect(w({ status: 'proven', domain: 'acme.com', since: '2026-10-04', expect: 'acme.com', listedOnly: true })).toBe(
      "Proven by acme.com since 2026-10-04. This shows who published the address. It doesn't show that this payment is the right one. Nobody has tested who controls the wallet.",
    );
  });

  it('a missing since or domain leaves no placeholder behind', () => {
    expect(w({ status: 'proven', domain: 'acme.com', expect: 'acme.com' })).toMatch(/^Proven by acme\.com\. /);
    expect(w({ status: 'proven', expect: 'acme.com' })).toMatch(/^Proven\. /);
    expect(w({ status: 'mismatch', expect: 'acme.com' })).toMatch(/^This address is not proven by acme\.com\. /);
    for (const input of ALL) expect(checkWarning(input)).not.toMatch(/null|undefined/);
  });
});

describe('checkWarning: the rules every sentence keeps', () => {
  it('every unproven answer names a hazard, a consequence and a hold', () => {
    for (const input of ALL.filter((i) => i.status !== 'proven')) {
      const text = checkWarning(input);
      expect(text, text).toMatch(/cannot be reversed|may not be recoverable/);   // the consequence
      expect(text, text).toMatch(/Hold the payment and confirm/);                // the action
      expect(text, text).toMatch(/proven|vouches|claim/);                        // the hazard
    }
  });

  it('a proven answer says what the proof shows and what it does not', () => {
    for (const input of ALL.filter((i) => i.status === 'proven')) {
      const text = checkWarning(input);
      expect(text).toContain("It doesn't show that this payment is the right one.");
      expect(text).toContain('acme.com');
    }
  });

  it('the word safe never appears, and no sentence tells an agent not to pay', () => {
    for (const input of ALL) {
      const text = checkWarning(input);
      expect(text).not.toMatch(/safe/i);
      expect(text).not.toMatch(/\b(do not|don't|never|must not)\s+(pay|send)\b/i);
    }
  });

  it('a payment link or QR payload says may not be recoverable; an address says cannot be reversed', () => {
    for (const input of ALL.filter((i) => i.status !== 'proven')) {
      const text = checkWarning(input);
      if (input.isQrValue) {
        expect(text).toMatch(/[Tt]his payment may not be recoverable/);
        expect(text).not.toContain('crypto');
        expect(text).toContain('payment link');
      } else {
        expect(text).toMatch(/[Aa] crypto payment cannot be reversed/);
        expect(text).not.toContain('may not be recoverable');
      }
    }
  });
});

// ── The route: one field added, nothing else moved ──────────────────────────────────────────

const ADDR = '0x' + 'a'.repeat(40);
const call = async (params: Record<string, string>) => {
  const url = new URL('https://almstins.com/api/verify/check');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await (GET as any)({ request: new Request(url), url, clientAddress: '203.0.113.1' });
  return { res, body: await res.json() };
};
const hit = (over: Record<string, any> = {}) => ({
  source: 'merchant', level: 'verified', since: '2026-10-04', domain: 'acme.com',
  provingDomain: 'acme.com', label: null, chain: 'ethereum', ...over,
});
const KEYS = ['v', 'status', 'level', 'domain', 'label', 'chain', 'since', 'proofAgeDays', 'claimedSince', 'lastTestedAt', 'checkedAt', 'reason', 'addressFormat', 'warning'];

beforeEach(() => {
  entities.address.mockReset().mockResolvedValue(null);
  entities.url.mockReset().mockResolvedValue(null);
});

describe('/api/verify/check: warning on every 200 answer', () => {
  it('adds warning last, keeps v 1 and every other field as it was', async () => {
    entities.address.mockResolvedValue(hit());
    const { res, body } = await call({ value: ADDR, expect: 'acme.com' });
    expect(res.status).toBe(200);
    expect(Object.keys(body)).toEqual(KEYS);
    expect(body).toMatchObject({
      v: 1, status: 'proven', level: 'verified', domain: 'acme.com', label: null,
      chain: 'ethereum', since: '2026-10-04', reason: null,
    });
    expect(body.warning).toBe(
      "Proven by acme.com since 2026-10-04. This shows who published the address. It doesn't show that this payment is the right one.",
    );
  });

  it('level listed: the same statuses as before, the two dates null, and the sentence says so', async () => {
    entities.address.mockResolvedValue(hit({ level: 'listed' }));
    const { body } = await call({ value: ADDR, expect: 'acme.com' });
    expect(Object.keys(body)).toEqual(KEYS);
    expect(body).toMatchObject({ v: 1, status: 'proven', level: 'listed', domain: 'acme.com', since: '2026-10-04', claimedSince: null, lastTestedAt: null });
    expect(body.warning).toContain('Nobody has tested who controls the wallet.');
    expect((await call({ value: ADDR, expect: 'other.com' })).body).toMatchObject({ status: 'mismatch', level: 'listed' });
  });

  it('carries the first and the newest test as dates', async () => {
    entities.address.mockResolvedValue(hit({ claimedSince: '2026-05-02 09:10:11', lastTestedAt: '2026-11-30 23:59:59' }));
    expect((await call({ value: ADDR, expect: 'acme.com' })).body).toMatchObject({ claimedSince: '2026-05-02', lastTestedAt: '2026-11-30' });
  });

  it('fills the real proving domain and expect into a mismatch', async () => {
    entities.address.mockResolvedValue(hit({ provingDomain: 'billing-co.com', domain: 'billing-co.com' }));
    const { body } = await call({ value: ADDR, expect: 'https://WWW.Acme.com/pay' });
    expect(body.status).toBe('mismatch');
    expect(body.warning).toContain('This address is proven by billing-co.com, not by acme.com.');
  });

  it('unknown, unanchored and disputed each carry their own sentence', async () => {
    expect((await call({ value: ADDR })).body.warning).toMatch(/^No business has proven this address/);
    entities.address.mockResolvedValue(hit({ level: 'claimed', provingDomain: null, domain: null }));
    expect((await call({ value: ADDR })).body.warning).toMatch(/^A proof is on record for this address/);
    entities.address.mockResolvedValue(hit({ level: 'disputed', provingDomain: null }));
    const disputed = (await call({ value: ADDR })).body;
    expect(disputed).toMatchObject({ status: 'unknown', reason: 'disputed', level: null });
    expect(disputed.warning).toMatch(/^Two accounts claim this address/);
  });

  it('a payment link answer uses the link wording', async () => {
    const { body } = await call({ value: 'https://buy.stripe.com/abc' });
    expect(body.status).toBe('unknown');
    expect(body.warning).toContain('this payment link');
    expect(body.warning).toContain('This payment may not be recoverable.');
  });

  it('errors keep their messages and carry no warning', async () => {
    const bad = await call({ value: 'not-an-address' });
    expect(bad.res.status).toBe(400);
    expect(bad.body).toEqual({ ok: false, error: 'invalid address format' });
    entities.address.mockRejectedValue(new Error('down'));
    const down = await call({ value: ADDR });
    expect(down.res.status).toBe(503);
    expect(down.body).toEqual({ ok: false, error: 'check unavailable' });
  });
});

// ── The wallet checker's yellow website result ──────────────────────────────────────────────

describe('wallet checker: the yellow website result names what is at stake', () => {
  const src = readFileSync(path.resolve(__dirname, '../../src/i18n/walletChecker.ts'), 'utf8');
  const tips = [...src.matchAll(/^\s*tipYellow: '(.*)',$/gm)].map((m) => m[1]);

  it('has one tip per language, each carrying the drain clause', () => {
    expect(tips).toHaveLength(3);
    expect(tips[0]).toContain('A malicious site can drain your wallet once you connect and sign.');
    expect(tips[1]).toContain('Un sitio malicioso puede vaciar tu billetera en cuanto la conectas y firmas.');
    expect(tips[2]).toContain('Un site malveillant peut vider votre portefeuille dès que vous le connectez et signez.');
  });
});
