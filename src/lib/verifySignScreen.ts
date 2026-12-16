/**
 * The safety screen behind the Verify dashboard's "Verify a sign" check.
 *
 * The owner scans or pastes the QR or address from their own sign, invoice or checkout. Next to
 * the match check (POST /api/verify/compare), the value is screened for scam signals with the same
 * public checkers the scanner uses: a payment link goes to GET /api/dapp-check, an address to
 * POST /api/wallet-check. The answer is read by lib/safetyScreen.ts, as on the scanner, so the
 * owner sees the verdict a payer sees for the same value.
 *
 * Browser-side: no database, no server module. `fetchImpl` is passed in so a test needs no network.
 */
import { findEvmAddress } from './addressFormats';
import { goplusRanForAddress, goplusRanForSite } from './goplusCredit';
import { addressScreen, siteScreen, type SafetyScreen } from './safetyScreen';

export type SignSafety = SafetyScreen;

export interface SignScreen {
  safety: SignSafety;
  /** GoPlus answered for the safety screen, so it is credited under it (lib/goplusCredit.ts). */
  goplus: boolean;
  /** The address that was screened, so its own format can be read (null for a payment link). */
  address: string | null;
}

// Name-service handles (vitalik.eth, foo.sol …) resolve to an address — they take
// the wallet safety check, not the website check, despite containing a dot.
const NAME_SERVICE_TLD = /\.(eth|sol|crypto|nft|wallet|bnb|x|dao|zil|blockchain|888)$/i;

/**
 * Decide whether a scanned/pasted payload is a website / payment URL (→ dapp-check) or a
 * blockchain address / payment URI (→ wallet-check). Mirrors the public wallet-checker's
 * classifier so both surfaces route a scan the same way.
 */
export function classifyScan(raw: string): { kind: 'url' | 'address'; value: string } {
  const s = raw.trim();
  if (/^https?:\/\//i.test(s)) return { kind: 'url', value: s };
  const evm = findEvmAddress(s);
  if (evm) return { kind: 'address', value: evm };
  const host = s.split(/[/?#\s]/)[0];
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) && !NAME_SERVICE_TLD.test(host)) {
    return { kind: 'url', value: s };
  }
  const noScheme = s.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:/, '');
  return { kind: 'address', value: noScheme.split(/[?@\s]/)[0].trim() };
}

/** Screen one scanned value. Never throws: a failed request reads as 'error'. */
export async function screenSignValue(raw: string, fetchImpl: typeof fetch = fetch): Promise<SignScreen> {
  const { kind, value: target } = classifyScan(raw);
  try {
    if (kind === 'url') {
      const res = await fetchImpl(`/api/dapp-check?url=${encodeURIComponent(target)}`);
      const d = await res.json();
      return { safety: siteScreen(d), goplus: goplusRanForSite(d), address: null };
    }
    const res = await fetchImpl('/api/wallet-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: target }),
    });
    const d = await res.json();
    const safety = addressScreen(d);
    return { safety, goplus: safety !== 'error' && goplusRanForAddress(d.result), address: target };
  } catch {
    return { safety: 'error', goplus: false, address: kind === 'address' ? target : null };
  }
}
