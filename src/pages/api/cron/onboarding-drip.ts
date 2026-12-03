/**
 * GET /api/cron/onboarding-drip — sends the email drip campaigns (hourly).
 *
 * For each campaign (onboarding, business, verify-welcome): enroll newly-eligible users, then
 * send each enrolled/subscribed/unfinished user the NEXT email that's due (one per user per run,
 * so a backlog catches up gently). Each campaign is isolated — one failing never blocks
 * the other. Every email carries an unsubscribe link + List-Unsubscribe header, and a campaign
 * that names its own reply mailbox (campaignReplyTo) sends with it. Each email, sent or not, is
 * recorded in account_messages (kind campaign_drip, ref "<campaign>:<step>") under the user's owner
 * tenant; a failed step is tried again by the next hourly run as before, with a row each time.
 * Protected by CRON_SECRET. Safe no-op if RESEND_API_KEY isn't set or nobody is due.
 */
import type { APIRoute } from 'astro';
import {
  CAMPAIGN_IDS, enrollForCampaign, getDueDrips, markStepSent, campaignLocale, campaignReplyTo, campaignTemplateVersion,
} from '@/lib/onboardingDrip';
import { MESSAGE_KINDS, outcomeFromCampaignResult, recordAccountMessage } from '@/lib/accountMessages';
import { renderDrip } from '@/i18n/emails/dripTemplate';
import { sendCampaignEmail, campaignEmailAvailable } from '@/lib/campaignEmail';
import { json } from '@/lib/http';

export const prerender = false;

const APP_BASE = process.env.APP_URL ?? 'https://almstins.com';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const GET: APIRoute = async ({ request }) => {
  const secret = process.env.CRON_SECRET;
  const provided =
    request.headers.get('x-cron-secret') ?? new URL(request.url).searchParams.get('secret');
  if (!secret || provided !== secret) {
    console.warn('[cron/onboarding-drip] Unauthorized attempt');
    return json({ error: 'Unauthorized' }, 401, { pretty: true });
  }

  const startedAt = Date.now();
  if (!campaignEmailAvailable()) {
    console.warn('[cron/onboarding-drip] RESEND_API_KEY not set — nothing sent');
    return json({ ok: false, error: 'resend_not_configured' }, 200, { pretty: true });
  }

  const campaigns: Record<string, { enrolled: number; sent: number; failed: number }> = {};

  for (const campaign of CAMPAIGN_IDS) {
    let enrolled = 0;
    let sent = 0;
    let failed = 0;
    try {
      enrolled = await enrollForCampaign(campaign);
    } catch (err) {
      console.error(`[cron/onboarding-drip] enroll ${campaign} failed`, err);
    }
    try {
      const due = await getDueDrips(campaign, 200);
      for (const d of due) {
        const unsubscribeUrl = `${APP_BASE}/api/email/unsubscribe?token=${encodeURIComponent(d.unsubToken)}`;
        const { subject, html, text } = renderDrip(
          campaignLocale(d.campaign, d.lang), d.nextStep, APP_BASE, unsubscribeUrl,
        );
        const res = await sendCampaignEmail({
          to: d.email, subject, html, text, unsubscribeUrl, replyTo: campaignReplyTo(d.campaign),
        });
        await recordAccountMessage(
          {
            userId: d.userId, kind: MESSAGE_KINDS.campaign_drip, ref: `${d.campaign}:${d.nextStep}`,
            subject, text, lang: d.lang, templateVersion: campaignTemplateVersion(d.campaign), to: d.email,
          },
          outcomeFromCampaignResult(res),
        );
        if (res.ok) {
          await markStepSent(d.campaign, d.userId, d.nextStep);
          sent++;
        } else {
          failed++;
        }
        await sleep(400); // gentle pacing — stay well under Resend rate limits
      }
    } catch (err) {
      console.error(`[cron/onboarding-drip] send ${campaign} failed`, err);
    }
    campaigns[campaign] = { enrolled, sent, failed };
  }

  const elapsed_ms = Date.now() - startedAt;
  console.log(`[cron/onboarding-drip] done in ${elapsed_ms}ms —`, campaigns);
  return json({ ok: true, elapsed_ms, campaigns }, 200, { pretty: true });
};
