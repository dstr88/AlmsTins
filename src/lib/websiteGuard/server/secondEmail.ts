/**
 * The second email address: asking it, its answer, and the link in every email that stops them.
 * The address may be somebody else's, so it gets nothing but the invitation until it says yes.
 */
import type { Lang } from '@/lib/i18n/locale';
import { cleanEmail, secondEmailProblem, toStamp, plusDays, type EmailProblem } from '../rules';
import { hashToken, isToken, newToken } from '../links';
import { startMoveOf, startWhenReady } from './changes';
import { emailPrint, noticeStatement, sendNotices } from './notices';
import { mainEmail, rows, setupOf, together, toLock, write, type WebsiteChange } from './store';

const PER_ACCOUNT_DAY = 5;
const PER_ADDRESS_DAY = 3;

export type AskEmailResult = { ok: true } | { ok: false; error: EmailProblem | 'not_found' | 'rate_limited' };

/** Names the second address and sends it the invitation. For a website being set up, or an owner's 'email' request. */
export async function askSecondEmail(
  tenantId: string, where: { website: string; change?: WebsiteChange }, raw: unknown, lang: Lang,
): Promise<AskEmailResult> {
  const { website, change } = where;
  if (change ? change.kind !== 'email' || change.state !== 'open' || change.askedBy !== tenantId : !await setupOf(tenantId, website)) {
    return { ok: false, error: 'not_found' };
  }
  const problem = secondEmailProblem(raw, website, (await mainEmail(tenantId))?.email ?? null);
  const email = cleanEmail(raw);
  if (problem || !email) return { ok: false, error: problem ?? 'invalid' };
  const print = emailPrint(email);
  const at = toStamp(Date.now());
  const [sent] = await rows(
    `SELECT COUNT(*) FILTER (WHERE tenant_id = ?) AS mine, COUNT(*) FILTER (WHERE about = ?) AS theirs
     FROM verify_website_notices WHERE kind = 'invite' AND created_at >= ?`, [tenantId, print, plusDays(at, -1)]);
  if (Number(sent?.mine ?? 0) >= PER_ACCOUNT_DAY || Number(sent?.theirs ?? 0) >= PER_ADDRESS_DAY) return { ok: false, error: 'rate_limited' };
  const stop = newToken();
  await together([
    change ? {
      sql: `UPDATE verify_website_changes SET new_email = ?, new_email_state = 'asked', new_email_lang = ?, new_email_link = NULL, new_email_stop = ?,
              new_email_asked_at = ?, updated_at = ? WHERE id = ? AND state = 'open'`,
      args: [email, lang, stop, at, at, change.id],
    } : {
      sql: `UPDATE verify_website_setups SET second_email = ?, second_email_state = 'asked', second_email_lang = ?, second_email_link = NULL, second_email_stop = ?,
              second_email_asked_at = ?, updated_at = ? WHERE tenant_id = ? AND website = ?`,
      args: [email, lang, stop, at, at, tenantId, website],
    },
    noticeStatement({ website, tenantId, recipient: 'second', second: { email, lang, stop } }, { kind: 'invite', about: print, changeId: change?.id }),
  ]);
  await sendNotices(website);
  return { ok: true };
}

export interface Invitation { website: string; changeId: string | null; tenantId: string }

/** The open invitation behind a link. Reads only. */
export async function invitationFor(token: string): Promise<Invitation | null> {
  if (!isToken(token)) return null;
  const hash = hashToken(token);
  const [r] = await rows(
    `SELECT website, tenant_id, NULL AS change_id, second_email_asked_at AS asked_at FROM verify_website_setups WHERE second_email_link = ? AND second_email_state = 'asked'
     UNION ALL SELECT website, asked_by, id, new_email_asked_at FROM verify_website_changes WHERE new_email_link = ? AND new_email_state = 'asked' AND state = 'open'`, [hash, hash]);
  if (!r || String(r.asked_at) < plusDays(toStamp(Date.now()), -7)) return null;
  return { website: String(r.website), changeId: r.change_id ? String(r.change_id) : null, tenantId: String(r.tenant_id) };
}

/** The answer to an invitation. A yes from the last one a request waited for starts its wait. */
export async function answerInvitation(token: string, yes: boolean): Promise<boolean> {
  const found = await invitationFor(token);
  if (!found) return false;
  const hash = hashToken(token);
  const state = yes ? 'accepted' : 'declined';
  const at = toStamp(Date.now());
  const saved = found.changeId
    ? await write(`UPDATE verify_website_changes SET new_email_state = ?, new_email_link = NULL, updated_at = ? WHERE new_email_link = ? AND state = 'open'`, [state, at, hash])
    : await write('UPDATE verify_website_setups SET second_email_state = ?, second_email_link = NULL, updated_at = ? WHERE second_email_link = ?', [state, at, hash]);
  if (saved && yes) await (found.changeId ? startWhenReady(found.changeId) : startMoveOf(found.tenantId, found.website));
  return saved > 0;
}

/** The website the "stop these emails" link belongs to; null when the address is on nothing any more. */
export async function stopTarget(token: string): Promise<{ website: string } | null> {
  if (!isToken(token)) return null;
  const [r] = await rows(
    `SELECT website FROM verify_websites WHERE second_email_stop = ? UNION ALL SELECT website FROM verify_website_setups WHERE second_email_stop = ?
     UNION ALL SELECT website FROM verify_website_changes WHERE new_email_stop = ? AND state IN ('open', 'waiting')`, [token, token, token]);
  return r ? { website: String(r.website) } : null;
}

/** Takes the address off everything the link covers, and tells the account to name another one. */
export async function stopEmails(token: string): Promise<boolean> {
  const target = await stopTarget(token);
  if (!target) return false;
  const at = toStamp(Date.now());
  const locked = (await rows('SELECT * FROM verify_websites WHERE second_email_stop = ?', [token])).map(toLock);
  const counts = await together([
    { sql: `UPDATE verify_websites SET second_email = NULL, second_email_lang = NULL, second_email_stop = NULL, updated_at = ? WHERE second_email_stop = ?`, args: [at, token] },
    { sql: `UPDATE verify_website_setups SET second_email = NULL, second_email_state = NULL, second_email_link = NULL, second_email_stop = NULL, updated_at = ? WHERE second_email_stop = ?`, args: [at, token] },
    { sql: `UPDATE verify_website_changes SET new_email = NULL, new_email_state = NULL, new_email_link = NULL, new_email_stop = NULL, state = 'canceled', updated_at = ?
            WHERE new_email_stop = ? AND state IN ('open', 'waiting')`, args: [at, token] },
    { sql: 'DELETE FROM verify_website_notices WHERE stop_token = ? AND sent_at IS NULL', args: [token] },
    ...locked.filter((l) => l.tenantId).map((l) => noticeStatement({ website: l.website, tenantId: l.tenantId!, recipient: 'main' }, { kind: 'second_stopped' })),
  ]);
  await sendNotices(target.website);
  return counts.slice(0, 3).some((n) => n > 0);
}
