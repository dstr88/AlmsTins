/**
 * One reading of a safety-check answer, for every screen that shows one.
 *
 * The public scanner (/verify/scan and the "see what a payer sees" field, lib/verifyScanCheck.ts),
 * the Verify dashboard's "Verify a sign" check (lib/verifySignScreen.ts) and the Wallet & Site
 * Checker's Verify card all turn the same two answers into a verdict here, so the same address or
 * link reads the same on each of them:
 *   - POST /api/wallet-check for an address;
 *   - GET /api/dapp-check for a link.
 *
 * Before Dec 14, 2026 each screen read the answer itself, and the dashboard read the scam level
 * alone: an address with community reports showed "No known scam signals" there and "Caution" on
 * the scanner.
 *
 * Only an answer that says so is clean. Anything the screen cannot read is an error, never clean:
 * a refused or failed check, a missing scam level, or one the checker never gives.
 */
import { addressSafetyVerdict } from './verifyPublicCard';

/** 'new': a link whose website is under six months old, with nothing else found. */
export type SafetyScreen = 'clean' | 'caution' | 'danger' | 'unclear' | 'new' | 'error';

const SCAM_LEVELS = new Set(['clean', 'caution', 'danger']);

/** What a scam level and the community report count say together (wallet-check's `result`). */
export function addressResultScreen(result: unknown): SafetyScreen {
  if (!result || typeof result !== 'object') return 'error';
  const r = result as { scamLevel?: unknown; chainabuseReports?: unknown; partialCoverage?: unknown };
  if (typeof r.scamLevel !== 'string' || !SCAM_LEVELS.has(r.scamLevel)) return 'error';
  // Community reports never feed the scam score, but any report makes a non-danger answer a caution.
  const level = addressSafetyVerdict(r.scamLevel, typeof r.chainabuseReports === 'number' ? r.chainabuseReports : null);
  if (level === 'danger') return 'danger';
  if (level === 'caution') return 'caution';
  // Clean only when the answer says every source ran; partial or unsaid coverage can't clear it.
  return r.partialCoverage === false ? 'clean' : 'unclear';
}

/** POST /api/wallet-check's answer for an address. */
export function addressScreen(reply: unknown): SafetyScreen {
  const d = reply as { ok?: unknown; result?: unknown } | null;
  if (!d || d.ok !== true || !d.result) return 'error';
  return addressResultScreen(d.result);
}

/**
 * GET /api/dapp-check's answer for a link: red, yellow or green. Only an explicit green is clean.
 * Yellow because a source raised a warning is a caution, the same as for an address.
 */
export function siteScreen(reply: unknown): SafetyScreen {
  const { verdict, reason } = (reply ?? {}) as { verdict?: unknown; reason?: unknown };
  if (verdict === 'yellow') return reason === 'warning' ? 'caution' : reason === 'new' ? 'new' : 'unclear';
  return verdict === 'red' ? 'danger' : verdict === 'green' ? 'clean' : 'error';
}
