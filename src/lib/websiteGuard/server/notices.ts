/**
 * The website guard's emails (wording: src/i18n/emails/verifyWebsite.ts). A row is written in the
 * same transaction as what it tells, sent right after, and tried again by the hourly job until the
 * mail server takes it. Always on: there is no switch, because these are what protects the website.
 *
 * Every warning goes to both addresses. The main one is looked up when the email leaves (the
 * account's sign-in address); the second is written on the row and wiped once it is sent.
 *
 * A link's token is made when its email leaves and stored only as a hash, so no row and no copy kept
 * in Messages holds a link that works.
 */
import { createHash, randomUUID } from 'node:crypto';
import { sendMail } from '@/lib/email';
import { MESSAGE_KINDS, outcomeFromError, outcomeFromSendResult, recordAccountMessage } from '@/lib/accountMessages';
import { ensureUserLangColumn } from '@/lib/i18n/userLang';
import { renderWebsiteEmail, VERIFY_WEBSITE_TEMPLATE_VERSION, type WebsiteEmailKind } from '@/i18n/emails/verifyWebsite';
import { hashToken, linkUrl, MAX_LINKS, newToken } from '../links';
import { MOVE_DAYS, plusDays, stampIso, toStamp, type ChangeKind } from '../rules';
import { langOf, lockFor, mainEmail, rows, text, together, write, type Statement, type WebsiteLock } from './store';

const appBase = (): string => process.env.AUTH_URL ?? 'https://almstins.com';
const RETRY_MS = 30 * 60_000;
/** A sent email's row is kept this long, for the limits below. */
const KEEP_DAYS = 30;

export interface NoticeTarget {
  website: string;
  /** The account the email is about: its owner for the two addresses, the asking account for 'asker'. */
  tenantId: string;
  recipient: 'main' | 'second' | 'asker';
  second?: { email: string; lang: string; stop: string } | null;
}
export interface NoticeText {
  kind: WebsiteEmailKind;
  /** What kind of change it tells about; for an invitation, the address's fingerprint (the limits). */
  about?: ChangeKind | string;
  changeId?: string;
  endsAt?: string | null;
}

/** The row for one email. `only` is a condition that has to hold for it to be written. */
export function noticeStatement(to: NoticeTarget, what: NoticeText, only?: Statement): Statement {
  const now = toStamp(Date.now());
  return {
    sql: `INSERT INTO verify_website_notices (id, website, tenant_id, change_id, recipient, to_email, to_lang, stop_token, kind, about, ends_at, created_at, try_at)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? ${only ? `WHERE ${only.sql}` : ''}`,
    args: [randomUUID(), to.website, to.tenantId, what.changeId ?? '', to.recipient, to.second?.email ?? null, to.second?.lang ?? null,
      to.second?.stop ?? null, what.kind, what.about ?? '', what.endsAt ?? null, now, now, ...(only?.args ?? [])],
  };
}

/** The same email to both of a website's addresses. Nothing to send once its account was deleted. */
export function toBoth(lock: WebsiteLock, what: NoticeText, only?: Statement): Statement[] {
  if (!lock.tenantId) return [];
  const base = { website: lock.website, tenantId: lock.tenantId };
  return [
    noticeStatement({ ...base, recipient: 'main' }, what, only),
    ...(lock.second ? [noticeStatement({ ...base, recipient: 'second', second: lock.second }, what, only)] : []),
  ];
}

/** An address as it is counted for the invitation limit: a hash, so the row never needs the address. */
export const emailPrint = (email: string): string => createHash('sha256').update(`almstins-website-invite/v1\n${email}`).digest('hex');

/** Stores the link's hash where the page will look for it, and returns the token. */
async function makeLink(n: any): Promise<string | null> {
  const token = newToken();
  const hash = hashToken(token);
  const now = toStamp(Date.now());
  if (n.kind === 'confirm') {
    // The newest links of the request keep working; each address has its own.
    const [c] = await rows(`SELECT confirm_links FROM verify_website_changes WHERE id = ? AND state = 'open'`, [n.change_id]);
    if (!c) return null;
    const links = [...String(c.confirm_links ?? '').split(' ').filter(Boolean), hash].slice(-MAX_LINKS).join(' ');
    return await write(`UPDATE verify_website_changes SET confirm_links = ?, updated_at = ? WHERE id = ? AND state = 'open'`, [links, now, n.change_id]) ? token : null;
  }
  const found = n.change_id
    ? await write(`UPDATE verify_website_changes SET new_email_link = ?, updated_at = ? WHERE id = ? AND state = 'open' AND new_email = ? AND new_email_state = 'asked'`,
      [hash, now, n.change_id, n.to_email])
    : await write(`UPDATE verify_website_setups SET second_email_link = ?, updated_at = ? WHERE tenant_id = ? AND website = ? AND second_email = ? AND second_email_state = 'asked'`,
      [hash, now, n.tenant_id, n.website, n.to_email]);
  return found ? token : null;
}

type Sent = 'sent' | 'failed' | 'dropped';

async function send(n: any): Promise<Sent> {
  const second = n.recipient === 'second';
  const main = second ? null : await mainEmail(String(n.tenant_id));
  const to = second ? text(n.to_email) : main?.email ?? null;
  if (!to) return 'dropped';
  const lang = second ? langOf(n.to_lang) : main!.lang;
  const kind = String(n.kind) as WebsiteEmailKind;
  let link: string | null = null;
  if (kind === 'invite' || kind === 'confirm') {
    const token = await makeLink(n);
    if (!token) return 'dropped'; // Answered, changed or over since.
    link = linkUrl(appBase(), 't', token, lang);
  }
  const render = (withLink: string | null) => renderWebsiteEmail({
    kind, website: String(n.website), recipient: n.recipient, about: String(n.about ?? ''), appBase: appBase(), link: withLink,
    // A request's first warning starts its wait, so it names the day that follows from being sent now.
    endsAt: text(n.ends_at) ? stampIso(String(n.ends_at)) : kind === 'started' ? stampIso(plusDays(toStamp(Date.now()), MOVE_DAYS)) : null,
    stop: second && text(n.stop_token) ? linkUrl(appBase(), 's', String(n.stop_token), lang) : null,
  }, lang);
  const out = render(link);
  const result = await sendMail({ to, subject: out.subject, text: out.text, html: out.html }).then(outcomeFromSendResult, outcomeFromError);
  // Only the account's own emails go in its Messages: the second address may be somebody else's.
  if (!second) {
    await recordAccountMessage({
      tenantId: String(n.tenant_id), userId: main!.userId, kind: MESSAGE_KINDS.verify_website, ref: `${kind}:${n.website}:${n.id}`,
      subject: out.subject, text: render(null).text, lang, templateVersion: VERIFY_WEBSITE_TEMPLATE_VERSION, to,
    }, result);
  }
  if (result.status !== 'sent') console.error('[verify] website email not sent', { kind, status: result.status, error: result.error });
  return result.status === 'sent' ? 'sent' : 'failed';
}

/** Sends what is due. Two requests never send the same row: the first to move its try date has it. */
export async function sendNotices(website?: string): Promise<{ sent: number; failed: number }> {
  const counts = { sent: 0, failed: 0 };
  try {
    await ensureUserLangColumn();
    const now = Date.now();
    const due = await rows(
      `SELECT * FROM verify_website_notices WHERE sent_at IS NULL AND try_at <= ? ${website ? 'AND website = ?' : ''} ORDER BY created_at LIMIT 200`,
      website ? [toStamp(now), website] : [toStamp(now)]);
    for (const n of due) {
      try {
        const mine = await write('UPDATE verify_website_notices SET try_at = ?, tries = tries + 1 WHERE id = ? AND sent_at IS NULL AND try_at = ?',
          [toStamp(now + RETRY_MS), n.id, n.try_at]);
        if (!mine) continue;
        const result = await send(n);
        if (result === 'dropped') { await write('DELETE FROM verify_website_notices WHERE id = ?', [n.id]); continue; }
        if (result === 'failed') { counts.failed++; continue; }
        counts.sent++;
        const at = toStamp(Date.now());
        await write('UPDATE verify_website_notices SET sent_at = ?, to_email = NULL, stop_token = NULL WHERE id = ?', [at, n.id]);
        // The wait starts with the first warning that went out, never before one did.
        if (n.kind === 'started') {
          await write(`UPDATE verify_website_changes SET ends_at = ? WHERE id = ? AND state = 'waiting' AND ends_at IS NULL`, [plusDays(at, MOVE_DAYS), n.change_id]);
        }
      } catch (e) {
        counts.failed++;
        console.error('[verify] website email not sent:', e instanceof Error ? e.name : e);
      }
    }
  } catch (e) {
    counts.failed++;
    console.error('[verify] website emails not read:', e instanceof Error ? e.name : e);
  }
  return counts;
}

export const purgeNotices = (now: number): Promise<number> =>
  write('DELETE FROM verify_website_notices WHERE sent_at IS NOT NULL AND sent_at < ?', [plusDays(toStamp(now), -KEEP_DAYS)]);

const TRIED_DAYS = 7;

/** Both addresses learn that another account's code is on their website. At most once a week. */
export async function tellTried(lock: WebsiteLock): Promise<void> {
  try {
    const at = toStamp(Date.now());
    const mine = await write('UPDATE verify_websites SET tried_told_at = ? WHERE website = ? AND tenant_id IS NOT NULL AND (tried_told_at IS NULL OR tried_told_at < ?)',
      [at, lock.website, plusDays(at, -TRIED_DAYS)]);
    if (!mine) return;
    await together(toBoth(lock, { kind: 'tried' }));
    await sendNotices(lock.website);
  } catch (e) {
    console.error('[verify] owner not told about an attempt:', e instanceof Error ? e.name : e);
  }
}

/**
 * The account's code is gone from its website. Told once, until the code is seen again. `mainTold`:
 * the main address already got the dashboard's own alert about it.
 */
export async function tellCodeMissing(tenantId: string, domain: string, opts: { mainTold: boolean }): Promise<boolean> {
  try {
    const lock = await lockFor(domain);
    if (lock?.tenantId !== tenantId) return false;
    const at = toStamp(Date.now());
    const mine = await write('UPDATE verify_domain_proofs SET missing_told_at = ? WHERE tenant_id = ? AND domain = ? AND missing_told_at IS NULL', [at, tenantId, domain]);
    if (!mine) return false;
    const both = toBoth(lock, { kind: 'code_missing' });
    const due = opts.mainTold ? both.slice(1) : both;
    if (due.length) await together(due);
    await sendNotices(lock.website);
    return true;
  } catch (e) {
    console.error('[verify] owner not told about a missing code:', e instanceof Error ? e.name : e);
    return false;
  }
}
