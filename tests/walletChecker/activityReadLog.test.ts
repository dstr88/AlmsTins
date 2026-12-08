import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  cleanProviderMessage, logReadFailure, providerMessage, readFailureLine, resetReadFailureLog,
  READ_FAILURE_LOG_EVERY_MS,
} from '../../src/lib/activityReadLog';

/**
 * The log line for a failed Activity read (Dec 8, 2026). Before, a chain that read "could not be
 * read right now" left nothing in the server log. The line says which service was asked, for
 * what, and what came back, and never holds the checked address, an API key or a link.
 */

const ADDR = '0x1111111111111111111111111111111111111111';
const KEY = 'abcd1234';

describe('cleanProviderMessage', () => {
  it('keeps a plain error as it is', () => {
    expect(cleanProviderMessage('Max calls per sec rate limit reached (3/sec)')).toBe('Max calls per sec rate limit reached (3/sec)');
  });

  it('removes links, so an app id in a dashboard link is not logged', () => {
    const text = cleanProviderMessage('ARB_MAINNET is not enabled for this app. Visit this page to enable the network: https://dashboard.alchemy.com/apps/abc123xyz/networks');
    expect(text).toBe('ARB_MAINNET is not enabled for this app. Visit this page to enable the network: [link]');
  });

  it('removes the checked address, in any letter case, and any other long hex', () => {
    const text = cleanProviderMessage(`bad address ${ADDR.toUpperCase().replace('0X', '0x')} and 0xabcdefabcdefabcdefabcdef`, [ADDR]);
    expect(text).not.toMatch(/1111111111/);
    expect(text).not.toMatch(/abcdefabcdef/i);
  });

  it('removes a key named as a secret, and any long opaque token', () => {
    const text = cleanProviderMessage(`Invalid API Key ${KEY}; app opaque-token-0123456789abcdefghij`, [KEY]);
    expect(text).toBe('Invalid API Key [hidden]; app [hidden]');
  });

  it('ignores an empty or very short secret, and anything that is not text', () => {
    expect(cleanProviderMessage('rate limit', ['', 'ab'])).toBe('rate limit');
    expect(cleanProviderMessage({ message: 'x' })).toBe('');
  });

  it('collapses whitespace and cuts a long message to 140 characters', () => {
    const text = cleanProviderMessage(`a\n\n  b ${'word '.repeat(60)}`);
    expect(text.startsWith('a b word')).toBe(true);
    expect(text.length).toBe(141);
    expect(text.endsWith('…')).toBe(true);
  });
});

describe('providerMessage', () => {
  it('reads a JSON-RPC error with its code', () => {
    expect(providerMessage({ jsonrpc: '2.0', id: 1, error: { code: -32600, message: 'not enabled' } })).toBe('-32600 not enabled');
  });

  it('reads an explorer error: its message and string result', () => {
    expect(providerMessage({ status: '0', message: 'NOTOK', result: 'Max calls per sec rate limit reached (3/sec)' }))
      .toBe('NOTOK Max calls per sec rate limit reached (3/sec)');
  });

  it('says so when there is no JSON body or no message', () => {
    expect(providerMessage(null)).toBe('no JSON body');
    expect(providerMessage({ result: [] })).toBe('no error message');
    expect(providerMessage({ error: {} })).toBe('an error with no message');
    expect(providerMessage({ error: 'plain text error' })).toBe('plain text error');
  });
});

describe('logReadFailure', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    resetReadFailureLog();
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  const entry = { chain: 'arbitrum', service: 'alchemy', what: 'eth_getCode', kind: 'http' as const, detail: 'HTTP 403 not enabled' };

  it('logs one line: chain, service, what was asked and what came back', () => {
    expect(readFailureLine('arbitrum', 'alchemy', 'eth_getCode', 'HTTP 403 not enabled')).toBe('[activity] arbitrum alchemy eth_getCode: HTTP 403 not enabled');
    expect(logReadFailure(entry, 1_000)).toBe('[activity] arbitrum alchemy eth_getCode: HTTP 403 not enabled');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('[activity] arbitrum alchemy eth_getCode: HTTP 403 not enabled');
  });

  it('the same chain, service and kind is logged at most once a minute', () => {
    logReadFailure(entry, 1_000);
    expect(logReadFailure(entry, 1_000 + READ_FAILURE_LOG_EVERY_MS - 1)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(logReadFailure(entry, 1_000 + READ_FAILURE_LOG_EVERY_MS)).not.toBeNull();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('another chain, service or kind of failure is logged in the same minute', () => {
    logReadFailure(entry, 1_000);
    expect(logReadFailure({ ...entry, chain: 'polygon' }, 1_001)).not.toBeNull();
    expect(logReadFailure({ ...entry, service: 'etherscan' }, 1_002)).not.toBeNull();
    expect(logReadFailure({ ...entry, kind: 'no_answer' }, 1_003)).not.toBeNull();
    expect(warn).toHaveBeenCalledTimes(4);
  });
});
