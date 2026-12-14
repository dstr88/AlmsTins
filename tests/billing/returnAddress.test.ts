import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Stripe's return addresses (Dec 13, 2026): a staging checkout sent the buyer back to
// http://localhost:10000, Render's internal address, because the billing route read the origin
// from the request. It now comes from the site's own address, AUTH_URL.
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => ({ tenantId: 't1', isDemo: false }) }));
vi.mock('@/lib/authSession', () => ({ getAuthSession: async () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/sessionGate', () => ({ isVerifiedUser: async () => true }));
vi.mock('@/lib/siteMode', () => ({ stripeModeProblem: () => null }));
vi.mock('@/lib/stripe', () => ({ stripe: {} }));
vi.mock('@/lib/db', () => ({ db: {} }));

import { billingRoute } from '@/lib/billing/server/route';
import { siteOrigin } from '@/lib/siteOrigin';
import { siteUrl } from '@/lib/agenticsSignup';

describe('siteOrigin', () => {
  it('is AUTH_URL with https:// added when it has no scheme, with no trailing slash', () => {
    expect(siteOrigin('https://almstins-staging.onrender.com/')).toBe('https://almstins-staging.onrender.com');
    expect(siteOrigin('almstins.com')).toBe('https://almstins.com');
    expect(siteOrigin(' https://almstins.com// ')).toBe('https://almstins.com');
  });

  it('falls back to almstins.com', () => {
    expect(siteOrigin(undefined)).toBe('https://almstins.com');
    expect(siteOrigin('')).toBe('https://almstins.com');
  });

  it('is the same rule the welcome letter uses', () => {
    for (const v of [undefined, '', 'almstins.com', 'https://x.test/']) expect(siteUrl(v)).toBe(siteOrigin(v));
  });
});

describe('the billing route', () => {
  const saved = process.env.AUTH_URL;
  beforeEach(() => { process.env.AUTH_URL = 'https://almstins-staging.onrender.com'; });
  afterEach(() => { if (saved === undefined) delete process.env.AUTH_URL; else process.env.AUTH_URL = saved; });

  it("hands checkout and the billing page the site's address, not the request's", async () => {
    let seen = '';
    const route = billingRoute('test/checkout', () => true, async ({ origin }) => {
      seen = origin;
      return { ok: true, url: 'https://checkout.stripe.com/x' };
    });
    const request = new Request('http://localhost:10000/api/verify/billing/checkout', { method: 'POST' });
    const res = await route({ request } as never);
    expect(res.status).toBe(200);
    expect(seen).toBe('https://almstins-staging.onrender.com');
  });

  it('no billing code reads the origin from the request', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const path = await import('node:path');
    const dir = path.resolve(__dirname, '../../src/lib/billing/server');
    for (const f of readdirSync(dir)) {
      expect(readFileSync(path.join(dir, f), 'utf8'), f).not.toMatch(/new URL\(request\.url\)\.origin/);
    }
  });
});
