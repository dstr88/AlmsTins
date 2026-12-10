/**
 * Browser side of every billing button: ask the route for a Stripe address and go there. Only an
 * https address is followed. Answers false when there is none, so the page can say so in its own
 * words; it never raises a browser alert.
 */
export async function goToStripe(url: string, body?: unknown): Promise<boolean> {
  try {
    const r = await fetch(url, {
      method: 'POST',
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const j = (await r.json().catch(() => null)) as { ok?: unknown; url?: unknown } | null;
    if (j?.ok === true && typeof j.url === 'string' && j.url.startsWith('https://')) {
      location.assign(j.url);
      return true;
    }
  } catch { /* the caller says it failed */ }
  return false;
}
