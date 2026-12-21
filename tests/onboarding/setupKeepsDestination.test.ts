import { describe, it, expect, vi, beforeEach } from 'vitest';
import { afterSetupPath, setupDestination, setupPathFor } from '../../src/lib/setupDestination';

/**
 * A new account that signs in through Verify or Agentics is sent to account set-up first. Finishing set-up
 * used to send every account to the Vault, so the Verify or Agentics page it asked for was lost. These tests
 * pin the destination's whole trip: the rule, the middleware's redirect to set-up, and the finish button's
 * endpoint.
 */

describe('the destination rule', () => {
  it('keeps a same-origin page, with its query', () => {
    expect(setupDestination('/dashboard/verify')).toBe('/dashboard/verify');
    expect(setupDestination('/dashboard/agentics?tab=keys')).toBe('/dashboard/agentics?tab=keys');
  });

  it('refuses another site, an API route, the set-up page itself and nonsense', () => {
    for (const raw of ['//evil.com', '/\\evil.com', 'https://evil.com/x', '/%2F%2Fevil.com', '/api/onboarding/complete', '/api', '/onboarding/tenant-setup', '/onboarding/tenant-setup?next=%2Fdashboard%2Fverify', '', null, undefined, 42]) {
      expect(setupDestination(raw), String(raw)).toBeNull();
    }
  });

  it('builds the set-up link, and leaves it bare when there is nothing to carry', () => {
    expect(setupPathFor('/dashboard/verify')).toBe('/onboarding/tenant-setup?next=%2Fdashboard%2Fverify');
    expect(setupPathFor('//evil.com')).toBe('/onboarding/tenant-setup');
    expect(setupPathFor(null)).toBe('/onboarding/tenant-setup');
  });

  it('sends a finished account to the destination, or to the Vault by default', () => {
    expect(afterSetupPath('/dashboard/verify')).toBe('/dashboard/verify');
    expect(afterSetupPath('//evil.com')).toBe('/dashboard/vault');
    expect(afterSetupPath(null)).toBe('/dashboard/vault');
  });
});

const auth = vi.hoisted(() => ({ state: { session: null as any, cutReason: null as any, cutUserId: null as any } }));
const tenant = vi.hoisted(() => ({ onboardingComplete: false }));
vi.mock('../../src/lib/authSession', () => ({ getAuthSessionState: async () => auth.state, getAuthSession: async () => auth.state.session }));
vi.mock('../../src/lib/db', () => ({ db: { execute: async () => ({ rows: [] }), batch: async () => [] } }));
vi.mock('../../src/lib/analytics/geoip', () => ({ getCountryForIpHash: async () => null }));
vi.mock('../../src/lib/tenants', () => ({
  getTenantStateDetails: async () => ({ tenantId: 't', activeTenantId: 't', hasTenant: true, onboardingComplete: tenant.onboardingComplete }),
  ensureTenantForUser: async () => 't',
  markOnboardingComplete: async () => {
    tenant.onboardingComplete = true;
    return true;
  },
}));
vi.mock('../../src/lib/sync/server/catchUp', () => ({ startCatchUp: () => {} }));
vi.mock('../../src/lib/accountActivity', () => ({ noteRequestActivity: async () => false }));

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  auth.state = { session: { user: { id: 'u1' } }, cutReason: null, cutUserId: null };
  tenant.onboardingComplete = false;
  process.env.AUTH_URL = 'https://almstins.com';
});

const visit = async (path: string) => {
  const { onRequest } = (await import('../../src/middleware/app')) as never as { onRequest: (ctx: any, next: () => Promise<Response>) => Promise<Response> };
  const request = new Request(`https://almstins.com${path}`);
  const reached = vi.fn(async () => new Response('the page'));
  const res = await onRequest({ request, locals: {}, clientAddress: '203.0.113.9', url: new URL(request.url), cookies: { get: () => undefined } }, reached);
  return { res, reached };
};

describe('the middleware, for a signed-in account that has not finished set-up', () => {
  it.each(['/dashboard/verify', '/dashboard/agentics', '/dashboard/vault'])('sends %s to set-up, carrying the page', async (path) => {
    const { res, reached } = await visit(path);
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`https://almstins.com/onboarding/tenant-setup?next=${encodeURIComponent(path)}`);
    expect(reached).not.toHaveBeenCalled();
  });

  it('keeps the query of the page it asked for', async () => {
    const { res } = await visit('/dashboard/verify?tab=roster');
    expect(res.headers.get('location')).toBe(`https://almstins.com/onboarding/tenant-setup?next=${encodeURIComponent('/dashboard/verify?tab=roster')}`);
  });
});

describe('the middleware, for an account that already finished set-up and opens the set-up page again', () => {
  it('goes on to the carried page', async () => {
    tenant.onboardingComplete = true;
    const { res } = await visit('/onboarding/tenant-setup?next=%2Fdashboard%2Fverify');
    expect(res.headers.get('location')).toBe('https://almstins.com/dashboard/verify');
  });

  it('goes to the Vault when the carried page is another site or missing', async () => {
    tenant.onboardingComplete = true;
    for (const path of ['/onboarding/tenant-setup?next=%2F%2Fevil.com', '/onboarding/tenant-setup']) {
      const { res } = await visit(path);
      expect(res.headers.get('location'), path).toBe('https://almstins.com/dashboard/vault');
    }
  });
});

describe('the finish button', () => {
  const finish = async (next?: string) => {
    const { POST } = (await import('../../src/pages/api/onboarding/complete')) as never as { POST: (ctx: any) => Promise<Response> };
    const body = new URLSearchParams();
    if (next !== undefined) body.set('next', next);
    const request = new Request('https://almstins.com/api/onboarding/complete', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    const redirect = (to: string, status: number) => new Response(null, { status, headers: { location: to } });
    return POST({ request, redirect });
  };

  it('returns the account to the page it signed in for', async () => {
    const res = await finish('/dashboard/verify');
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/dashboard/verify');
  });

  it('sends it to the Vault with no page, or with a page on another site', async () => {
    for (const next of [undefined, '//evil.com', 'https://evil.com', '/api/wallets']) {
      const res = await finish(next);
      expect(res.headers.get('location'), String(next)).toBe('/dashboard/vault');
    }
  });

  it('keeps the page on the sign-in link when the session is gone', async () => {
    auth.state = { session: null, cutReason: null, cutUserId: null };
    const res = await finish('/dashboard/verify');
    expect(res.headers.get('location')).toBe(`/login?error=missing&next=${encodeURIComponent('/onboarding/tenant-setup?next=%2Fdashboard%2Fverify')}`);
  });

  it('keeps the page when set-up could not be saved', async () => {
    vi.doMock('../../src/lib/tenants', () => ({
      getTenantStateDetails: async () => ({ tenantId: 't', activeTenantId: 't', hasTenant: true, onboardingComplete: false }),
      ensureTenantForUser: async () => 't',
      markOnboardingComplete: async () => false,
    }));
    const res = await finish('/dashboard/verify');
    expect(res.headers.get('location')).toBe('/onboarding/tenant-setup?next=%2Fdashboard%2Fverify&error=setup-incomplete');
    vi.doUnmock('../../src/lib/tenants');
  });
});
