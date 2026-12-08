/**
 * activityReadLog.ts — one log line when a read behind the wallet checker's Activity tab fails
 * (src/lib/evmActivity.ts), so the server log says WHY a chain reads "could not be read right
 * now": which service was asked, for what, and what it answered.
 *
 * Before (Dec 8, 2026) a failed read left no trace: Arbitrum's delegation and the history on
 * Polygon and Arbitrum came back unread on every check and nothing said whether the service
 * refused, timed out, or was never asked.
 *
 * What a line never holds: the address being checked, an API key, or a link (a provider's error
 * text can carry all three). The provider's words are cleaned by cleanProviderMessage and cut
 * short. At most one line a minute for each chain, service and kind of failure, so a public
 * endpoint cannot flood the log.
 *
 * No imports and no I/O besides console.warn.
 */

/**
 * - `not_asked`: the service was never called (no key, our own rate gate was full, or the time
 *   budget was spent).
 * - `no_answer`: it was called and did not answer (timeout or network error).
 * - `http`: it answered with a non-2xx status.
 * - `answered`: it answered 2xx, with an error in place of the data.
 * - `retried`: it answered with a rate limit and is asked once more (not yet a failed read).
 */
export type ReadFailureKind = 'not_asked' | 'no_answer' | 'http' | 'answered' | 'retried';

export const READ_FAILURE_LOG_EVERY_MS = 60_000;
const MAX_MESSAGE_CHARS = 140;
const MAX_KEYS = 200;

const lastLogged = new Map<string, number>();

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A provider's error text, safe to log: the given secrets (keys, the checked address), links,
 * long hex strings and long opaque tokens are replaced, whitespace is collapsed, and the rest is
 * cut to 140 characters. Pure.
 */
export function cleanProviderMessage(raw: unknown, secrets: readonly string[] = []): string {
  let text = typeof raw === 'string' ? raw : '';
  for (const secret of secrets) {
    if (secret && secret.length >= 4) text = text.replace(new RegExp(escapeRegExp(secret), 'gi'), '[hidden]');
  }
  text = text
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/0x[0-9a-f]{16,}/gi, '[hex]')
    .replace(/[A-Za-z0-9_-]{24,}/g, '[hidden]')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > MAX_MESSAGE_CHARS ? `${text.slice(0, MAX_MESSAGE_CHARS)}…` : text;
}

/**
 * The error a provider put in its JSON answer, uncleaned: a JSON-RPC `error` (Alchemy, an
 * explorer's proxy module), or an explorer's `message` and string `result`. Pure.
 */
export function providerMessage(body: unknown): string {
  if (body === null || typeof body !== 'object') return 'no JSON body';
  const b = body as Record<string, unknown>;
  const error = b.error;
  if (typeof error === 'string' && error) return error;
  if (error && typeof error === 'object') {
    const e = error as Record<string, unknown>;
    const code = typeof e.code === 'number' || typeof e.code === 'string' ? `${e.code} ` : '';
    return `${code}${typeof e.message === 'string' ? e.message : ''}`.trim() || 'an error with no message';
  }
  const message = typeof b.message === 'string' ? b.message : '';
  const result = typeof b.result === 'string' ? b.result : '';
  return `${message} ${result}`.trim() || 'no error message';
}

/** The line as logged. Pure. */
export function readFailureLine(chain: string, service: string, what: string, detail: string): string {
  return `[activity] ${chain} ${service} ${what}: ${detail}`;
}

/**
 * Logs one failed read, unless the same chain, service and kind was logged in the last minute.
 * Returns the line when it was logged, else null. `detail` must already be clean.
 */
export function logReadFailure(
  entry: { chain: string; service: string; what: string; kind: ReadFailureKind; detail: string },
  nowMs: number = Date.now(),
): string | null {
  const key = `${entry.chain}:${entry.service}:${entry.kind}`;
  const last = lastLogged.get(key);
  if (last !== undefined && nowMs - last < READ_FAILURE_LOG_EVERY_MS) return null;
  lastLogged.delete(key);
  lastLogged.set(key, nowMs);
  if (lastLogged.size > MAX_KEYS) lastLogged.delete(lastLogged.keys().next().value as string);
  const line = readFailureLine(entry.chain, entry.service, entry.what, entry.detail);
  console.warn(line);
  return line;
}

/** Forgets what was logged. For tests. */
export function resetReadFailureLog(): void {
  lastLogged.clear();
}
