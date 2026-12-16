import { describe, it, expect } from 'vitest';
import { rowLabel, statusLabel, walletOf } from '../../src/components/verify/VerifyDashboard';
import { en } from '../../src/i18n/dashboard/verify';

/**
 * F12 — the dashboard's own label must follow the exact 24h freshness rule the public lookup does
 * (walletStanding), not just "was it ever anchored" (hasAnchor). Before this, a stale anchor still
 * showed the owner "Verified" while a customer's scan of the same address already read "Claimed".
 */

type Row = Parameters<typeof rowLabel>[0];
const stamp = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString().replace('T', ' ').slice(0, 19);
/** A wallet that passed the test and that its website lists, confirmed an hour ago. */
function dest(over: Partial<Row> = {}): Row {
  return {
    id: 'd1', kind: 'address', rail: 'ethereum', value: '0x' + '1'.repeat(40),
    label: null, displayHint: null, proofStatus: 'proven', proofMethod: 'micro_deposit',
    proofDomain: 'shop.example', domainAnchoredAt: '2026-01-01 00:00:00',
    lastConfirmedAt: stamp(1), lastTestedAt: '2026-01-01 00:00:00', provenAt: '2026-01-01 00:00:00',
    registeredAt: '2026-01-01 00:00:00', monitorUrl: null, monitorStatus: null, monitorCheckedAt: null,
    ...over,
  } as Row;
}
const fileOnly = (over: Partial<Row> = {}) => dest({ proofMethod: 'well_known', lastTestedAt: null, ...over });

describe('rowLabel (F12: the label a payer gets, by the same freshness rule)', () => {
  it('Verified while the website re-confirmed it inside the last 24h, Claimed after that', () => {
    expect(rowLabel(dest())).toBe('verified');
    expect(rowLabel(dest({ lastConfirmedAt: stamp(25) }))).toBe('claimed');
  });

  it('a website list alone is Listed, and No record once it could not be re-confirmed', () => {
    expect(rowLabel(fileOnly())).toBe('listed');
    expect(rowLabel(fileOnly({ lastConfirmedAt: stamp(25) }))).toBe('none');
  });

  it('a self-send with no website is Claimed', () => {
    expect(rowLabel(dest({ proofDomain: null, domainAnchoredAt: null, lastConfirmedAt: null }))).toBe('claimed');
  });

  it('the server’s answer over every network of the wallet wins over the row on its own', () => {
    const wallet = { level: 'verified', claimedSince: '2026-01-01 00:00:00', lastTestedAt: '2026-05-01 00:00:00', domain: 'shop.example', listedSince: '2026-02-01 00:00:00' } as const;
    expect(rowLabel(fileOnly({ wallet }))).toBe('verified');
    expect(walletOf(fileOnly({ wallet }))).toBe(wallet);
  });

  it('Disputed while a platform’s list also carries the address', () => {
    expect(rowLabel(dest({ platformListedAt: stamp(2) }))).toBe('disputed');
  });

  it('a payment link and an unproven address have a status, not a label', () => {
    for (const d of [dest({ kind: 'qr', proofMethod: 'account_claim' }), dest({ proofStatus: 'unproven' }), dest({ proofStatus: 'lapsed' })]) expect(rowLabel(d)).toBeNull();
  });
});

describe('statusLabel: the words that stay on the dashboard only', () => {
  it('Registered, Lapsed and Revoked, and what a payment link has always read', () => {
    expect(statusLabel('unproven', en)).toBe(en.statusRegistered);
    expect(statusLabel('lapsed', en)).toBe(en.statusLapsed);
    expect(statusLabel('revoked', en)).toBe(en.statusRevoked);
    expect(statusLabel('proven', en)).toBe(en.statusClaimed);
  });
});
