/**
 * The random part of a new Receivable ID (Dec 2026): 16 random bytes, hex, put into the signed
 * manifest as `salt`. The ID stays the SHA-256 of what was signed, so a proof file still checks,
 * but nobody can work the ID out from the invoice details (User Agreement B.10.11). Its own module
 * so tests can pin it.
 */
import { randomBytes } from 'crypto';

export function newIdSalt(): string {
  return randomBytes(16).toString('hex');
}
