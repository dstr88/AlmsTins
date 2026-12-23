/**
 * Who is looking at a public page: signed in, or not.
 *
 * Public pages (Verify, Receivables, the Agentics door and docs, Prices, the Wallet Checker,
 * Learn) ask here once, so they all follow the same rule. The rule: a real sign-in counts; a demo
 * session does not, so a demo visitor still sees the Sign in links. A signed-in visitor gets the
 * Account menu at the top (src/components/account/VisitorAccount.astro) and buttons that go to
 * their dashboard instead of the sign-in.
 *
 * Nothing here throws: if the session can't be read, the visitor is treated as signed out and the
 * page still renders.
 *
 * A page that reads the visitor differs from one person to the next, so readVisitor also marks the
 * response private and never stored: no proxy or browser may hand one visitor's page to another.
 */
import { getAuthSession } from '@/lib/authSession';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { loadAccountMenuFacts, type AccountMenuFacts } from '@/lib/accountMenu';

export interface SignedInVisitor {
  signedIn: true;
  tenantId: string;
  user: { id: string; name: string | null; email: string | null; image: string | null };
  /** What the Account menu shows; read only for a signed-in visitor. */
  facts: AccountMenuFacts;
}

export interface SignedOutVisitor {
  signedIn: false;
  tenantId: null;
  user: null;
  facts: null;
}

export type Visitor = SignedInVisitor | SignedOutVisitor;

export const SIGNED_OUT: SignedOutVisitor = { signedIn: false, tenantId: null, user: null, facts: null };

/** Read the visitor from the request's cookies. Demo sessions and unreadable sessions are signed out. */
export async function getVisitor(request: Request): Promise<Visitor> {
  try {
    const [auth, tenant] = await Promise.all([getAuthSession(request), requireTenantSession(request)]);
    if (!auth?.user?.id || !tenant || tenant.isDemo) return SIGNED_OUT;
    const user = {
      id: auth.user.id,
      name: auth.user.name ?? null,
      email: auth.user.email ?? null,
      image: auth.user.image ?? null,
    };
    return { signedIn: true, tenantId: tenant.tenantId, user, facts: await loadAccountMenuFacts(user) };
  } catch {
    return SIGNED_OUT;
  }
}

/** For a page: read the visitor and mark the response private, never stored. */
export async function readVisitor(page: { request: Request; response: { headers: Headers } }): Promise<Visitor> {
  page.response.headers.set('Cache-Control', 'private, no-store');
  return getVisitor(page.request);
}
