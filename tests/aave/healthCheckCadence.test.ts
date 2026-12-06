import { describe, it, expect } from 'vitest';
import { CADENCE_MINUTES, closestToLine, nextCheckMinutes, waitSeconds } from '../../src/lib/aave/healthCheckCadence';
import { pickAlertChain, type ChainHealth } from '../../src/lib/aave/healthAlertChain';

const chains = (...hfs: number[]): ChainHealth[] => hfs.map((h, i) => ({ chain: `c${i}`, label: `C${i}`, healthFactor: h }));
const next = (hfs: number[], threshold: number, direction: 'below' | 'above' = 'below') => {
  const healths = chains(...hfs);
  return nextCheckMinutes(pickAlertChain(healths, threshold, direction), hfs, threshold, direction);
};

describe('how soon an Aave health alert is checked again', () => {
  it('every minute within 0.2 of the line', () => {
    expect(next([1.65], 1.5)).toBe(1);
    expect(next([1.7], 1.5)).toBe(1);
  });

  it('every minute once past the line (the email rule, once per 4 hours, is separate)', () => {
    expect(next([1.3], 1.5)).toBe(1);
  });

  it('every 15 minutes comfortably above the line', () => {
    expect(next([1.75], 1.5)).toBe(15);
    expect(next([1.99], 1.5)).toBe(15);
  });

  it('every 30 minutes at 2.0 or higher', () => {
    expect(next([2.0], 1.5)).toBe(30);
    expect(next([4.2], 1.2)).toBe(30);
  });

  it('the market closest to the line decides, not the safest', () => {
    expect(next([3.5, 1.6], 1.5)).toBe(1);
    expect(next([3.5, 1.8], 1.5)).toBe(15);
  });

  it('an alert line set at or above 2.0 is still watched every minute near it', () => {
    expect(next([2.1], 2.0)).toBe(1);
  });

  it('an "above" alert is near when the highest market is within 0.2 of its line, and never on the 30-minute rule', () => {
    expect(next([2.85], 3.0, 'above')).toBe(1);
    expect(next([2.5], 3.0, 'above')).toBe(15);
  });

  it('no open position: every 30 minutes; an unreadable answer: again in 5', () => {
    expect(next([], 1.5)).toBe(CADENCE_MINUTES.noPositions);
    expect(nextCheckMinutes(null, [], 1.5, 'below')).toBe(CADENCE_MINUTES.fetchError);
  });

  it('the wait ends half a minute before the next due tick', () => {
    expect(waitSeconds(1)).toBe(30);
    expect(waitSeconds(15)).toBe(870);
    expect(waitSeconds(30)).toBe(1770);
  });

  it('closestToLine reads the lowest for "below" and the highest for "above"', () => {
    expect(closestToLine([2, 1.4, 3], 'below')).toBe(1.4);
    expect(closestToLine([2, 1.4, 3], 'above')).toBe(3);
    expect(closestToLine([], 'below')).toBeNull();
  });
});
