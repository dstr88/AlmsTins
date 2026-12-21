import { safeNextPath } from './safeNext';

/**
 * Where a new account goes after account set-up.
 *
 * A signed-in account that has not finished set-up is sent from any /dashboard/ page to
 * /onboarding/tenant-setup, and finishing set-up used to send everyone to the Vault. So a
 * person who signed up through Verify or Agentics landed in the tracker's Vault, not where
 * they signed in. The set-up page now carries the destination as `next` and returns there.
 *
 * Only a same-origin path that passes safeNextPath is kept. An API route or the set-up page
 * itself is never a destination (an API answer is not a page; set-up would loop). Without a
 * destination the Vault stays the default.
 */
export const SETUP_PATH = '/onboarding/tenant-setup';
export const AFTER_SETUP_DEFAULT = '/dashboard/vault';

/** The destination to carry through set-up, or null when there is none worth keeping. */
export function setupDestination(raw: unknown): string | null {
  const safe = safeNextPath(raw);
  if (!safe) return null;
  const path = safe.split('?')[0];
  if (path === '/api' || path.startsWith('/api/')) return null;
  if (path === '/onboarding' || path.startsWith('/onboarding/')) return null;
  return safe;
}

/** The set-up page, carrying the destination when there is one. */
export function setupPathFor(raw: unknown): string {
  const next = setupDestination(raw);
  return next ? `${SETUP_PATH}?next=${encodeURIComponent(next)}` : SETUP_PATH;
}

/** Where finishing set-up sends the account: the carried destination, else the Vault. */
export function afterSetupPath(raw: unknown): string {
  return setupDestination(raw) ?? AFTER_SETUP_DEFAULT;
}
