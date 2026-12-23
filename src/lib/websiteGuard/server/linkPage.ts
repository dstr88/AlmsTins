/**
 * What the page behind an emailed link shows (src/pages/verify/website.astro), and the only thing it
 * does. Opening a link reads and nothing else; a button POSTs the same token back. No sign-in: the
 * person at a website's second address may have no account.
 */
import { ensureVerifyTables } from '@/lib/verifyRegistry';
import { runWithoutDbContext } from '@/lib/dbContext';
import { isLang, type Lang } from '@/lib/i18n/locale';
import { hashToken, isToken } from '../links';
import { LINK_DAYS, leavesOwner, plusDays, toStamp, walletsShown, type ChangeKind } from '../rules';
import { confirmByEmail, factsOf } from './changes';
import { answerInvitation, invitationFor, stopEmails, stopTarget } from './secondEmail';
import { rows, toChange, type WebsiteChange } from './store';

export type LinkView =
  /** An invitation to be the second address, and its two answers. */
  | 'invite' | 'accepted' | 'declined'
  /** Confirm that the website may leave its account. */
  | 'confirm' | 'confirmed'
  | 'stop' | 'stopped'
  /** Used, wrong, too old or settled: all look the same. */
  | 'over'
  | 'failed';

export interface LinkPage { view: LinkView; website: string; kind: ChangeKind | null; param: 't' | 's'; token: string; lang: Lang }

/** The open request a confirmation link is for. Reads only. */
async function changeToConfirm(token: string): Promise<WebsiteChange | null> {
  const hash = hashToken(token);
  const [r] = await rows(`SELECT * FROM verify_website_changes WHERE state = 'open' AND confirmed_by IS NULL AND position(? in confirm_links) > 0`, [hash]);
  const change = r ? toChange(r) : null;
  if (!change || !leavesOwner(change.kind) || !change.confirmLinks.includes(hash)) return null;
  if (!change.confirmSentAt || change.confirmSentAt < plusDays(toStamp(Date.now()), -LINK_DAYS)) return null;
  const facts = await factsOf(change);
  return facts && walletsShown(facts.lock.wallets.map((w) => w.print), facts.shown) ? change : null;
}

export async function linkPage(request: Request): Promise<LinkPage> {
  const form = request.method === 'POST' ? await request.formData().catch(() => null) : null;
  const query = new URL(request.url).searchParams;
  const value = (name: string) => String(form?.get(name) ?? query.get(name) ?? '').slice(0, 128);
  const lang = value('lang');
  const param = value('s') ? 's' as const : 't' as const;
  const page: LinkPage = { view: 'over', website: '', kind: null, param, token: value(param), lang: isLang(lang) ? lang : 'en' };
  if (!isToken(page.token)) return page;
  try {
    await ensureVerifyTables();
    return await runWithoutDbContext(async () => {
      if (param === 's') {
        const target = await stopTarget(page.token);
        if (!target) return page;
        return { ...page, website: target.website, view: !form ? 'stop' : await stopEmails(page.token) ? 'stopped' : 'over' };
      }
      const invitation = await invitationFor(page.token);
      if (invitation) {
        page.website = invitation.website;
        if (!form) return { ...page, view: 'invite' };
        const yes = value('answer') === 'yes';
        return { ...page, view: await answerInvitation(page.token, yes) ? (yes ? 'accepted' : 'declined') : 'over' };
      }
      const change = await changeToConfirm(page.token);
      if (!change) return page;
      return { ...page, website: change.website, kind: change.kind, view: !form ? 'confirm' : await confirmByEmail(change) ? 'confirmed' : 'over' };
    });
  } catch (e) {
    console.error('[verify/website] link not read or used:', e instanceof Error ? e.name : e);
    return { ...page, view: 'failed' };
  }
}
