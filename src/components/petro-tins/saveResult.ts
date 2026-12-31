/**
 * The answer to a write the page sent to the PetroTins API.
 *
 * The register used to ignore the server's answer. A save the server refused closed the edit
 * box and reloaded the old figure, so a failed save looked like the figure snapping back, with
 * nothing said. This turns every answer into a result the page can show.
 */
export type WriteOutcome =
  /** `deleted`: what was moved to the Deleted list, when the write was a delete. */
  | { ok: true; deleted?: { id: string; name: string } }
  | { ok: false; message: string };

function refusal(status: number, detail: string | null, name?: unknown): WriteOutcome {
  if (detail === 'needs') return { ok: false, message: `Bring back ${typeof name === 'string' ? name : 'what it belongs to'} first.` };
  if (detail === 'already_there') return { ok: false, message: 'That is already on the page.' };
  if (detail === 'not_found') return { ok: false, message: 'That is not on the Deleted list anymore.' };
  if (detail === 'new_month') return { ok: false, message: 'A new month has started, so this was not saved. Reload the page and enter it for the new month.' };
  // 404 is what the owner-only gate answers once the session is gone.
  if (status === 401 || status === 404) {
    return { ok: false, message: 'Your session has ended, so your change was not saved. Sign in again.' };
  }
  if (status === 403 && detail === 'upgrade_required') {
    return { ok: false, message: 'That needs a paid plan, so your change was not saved.' };
  }
  const why = detail ? `: ${detail}` : '';
  return {
    ok: false,
    message: `Your change was not saved (the server answered ${status}${why}). Try again; if it keeps happening, the problem is on the server, not in what you typed.`,
  };
}

export async function writeToApi(
  url: string,
  init: RequestInit,
  send: typeof fetch = fetch,
): Promise<WriteOutcome> {
  let res: Response;
  try {
    res = await send(url, init);
  } catch {
    return { ok: false, message: 'Could not reach the server, so your change was not saved. Check your connection and try again.' };
  }

  if (res.ok) {
    // The API answers a refusal with a 4xx; a 200 that says { ok: false } is a refusal too.
    try {
      const body = await res.clone().json();
      if (body && body.ok === false) return refusal(res.status, typeof body.error === 'string' ? body.error : null);
      if (body?.deleted) return { ok: true, deleted: body.deleted };
    } catch {
      /* not JSON: a 200 is a save */
    }
    return { ok: true };
  }

  let detail: string | null = null;
  let name: unknown;
  try {
    const body = await res.json();
    if (body && typeof body.error === 'string') detail = body.error;
    name = body?.name;
  } catch {
    /* no body */
  }
  return refusal(res.status, detail, name);
}
