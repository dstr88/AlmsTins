/**
 * GET /api/cron/promo-expiry
 *
 * Sends warning emails to users whose promo access is expiring soon.
 * Runs daily via GitHub Actions.
 *
 * Sends two warnings per redemption:
 *   - 30-day warning  (warning_30d_sent_at)
 *   - 7-day warning   (warning_7d_sent_at)
 *
 * Each warning is recorded in account_messages (kind promo_expiry, ref the redemption id) with the
 * hand-off result. A failed warning is not retried on its row; the column stays empty, so the next
 * daily run sends it again, with a row of its own. No mail server stamps the column as a send did
 * before, so the warning is not rebuilt every day for nothing.
 *
 * Protected by CRON_SECRET header or ?secret= query param.
 */

import type { APIRoute } from 'astro';
import { db } from '@/lib/db';
import { deliverAccountMessage, MESSAGE_KINDS } from '@/lib/accountMessages';
import { isLang } from '@/lib/i18n/locale';
import { ensureUserLangColumn } from '@/lib/i18n/userLang';
import { getPromoExpiry, PROMO_EXPIRY_TEMPLATE_VERSION } from '@/i18n/emails/promoExpiry';
import { formatDate } from '@/lib/format';
import { json } from '@/lib/http';

export const prerender = false;

const APP_BASE = process.env.AUTH_URL ?? 'https://almstins.com';
const SENTINEL = '9999-12-31T23:59:59Z';

function daysUntil(isoDate: string): number {
  const ms = new Date(isoDate).getTime() - Date.now();
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

const fmtDate = (iso: string): string => formatDate(iso, 'en', { style: 'long' });

export const GET: APIRoute = async ({ request }) => {
  // ── Auth ───────────────────────────────────────────────────────────────────
  const secret   = process.env.CRON_SECRET;
  const provided =
    request.headers.get('x-cron-secret') ??
    new URL(request.url).searchParams.get('secret');

  if (!secret || provided !== secret) {
    console.warn('[cron/promo-expiry] Unauthorized');
    return json({ error: 'Unauthorized' }, 401, { pretty: true });
  }

  console.log('[cron/promo-expiry] Starting promo expiry check');
  const results: Array<{ redemptionId: string; email: string; days: number; type: '30d' | '7d'; sent: boolean }> = [];

  // ── Ensure auth_users.lang column exists ──────────────────────────────────
  await ensureUserLangColumn();

  // ── Find redemptions needing a warning email ───────────────────────────────
  // Join through tenant_memberships → auth_users to get email and lang.
  // Only promos that actually expire (not the sentinel) and are still active.
  // access_expires_at is ISO-8601 UTC text, so the 30/7-day windows compare it
  // as text against now() + N days rendered in the same format. A sent 7-day
  // warning supersedes the 30-day one, so it also closes the 30-day branch.
  const rows = await db.execute(`
    SELECT
      pr.id                  AS redemption_id,
      pr.tenant_id,
      pr.code,
      pr.access_expires_at,
      pr.warning_30d_sent_at,
      pr.warning_7d_sent_at,
      COALESCE(au.alert_email, au.email) AS email,
      au.id                  AS user_id,
      au.lang                AS lang
    FROM promo_redemptions pr
    JOIN tenant_memberships tm ON tm.tenant_id = pr.tenant_id AND tm.role = 'owner'
    JOIN auth_users au ON au.id = tm.user_id
    WHERE pr.access_expires_at != '${SENTINEL}'
      AND pr.access_expires_at > to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
      AND (
           (pr.access_expires_at <= to_char((now() + interval '30 days') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AND pr.warning_30d_sent_at IS NULL AND pr.warning_7d_sent_at IS NULL)
        OR (pr.access_expires_at <= to_char((now() + interval '7 days')  AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AND pr.warning_7d_sent_at  IS NULL)
      )
  `).then(r => r.rows as Array<Record<string, unknown>>).catch(() => []);

  for (const row of rows) {
    const redemptionId = String(row.redemption_id);
    const expiresAt    = String(row.access_expires_at);
    const email        = row.email ? String(row.email) : null;
    const days         = daysUntil(expiresAt);

    if (!email || days <= 0) continue;

    // Determine which warning to send (7d takes priority if both are due; once
    // the 7d warning has gone out, a 30d one would only repeat it)
    const need7d  = days <= 7  && !row.warning_7d_sent_at;
    const need30d = days <= 30 && !row.warning_30d_sent_at && !row.warning_7d_sent_at;
    const type: '30d' | '7d' = need7d ? '7d' : '30d';

    if (!need7d && !need30d) continue;

    // Resolve language and render the locale
    const rawLang = row.lang;
    const lang = isLang(rawLang) ? rawLang : 'en';
    const expiryDisplay = fmtDate(expiresAt);
    const urgency = days <= 7 ? '🚨' : '⏳';
    const { subject, text, html } = getPromoExpiry(lang).render({
      days,
      expiryDisplay,
      urgency,
      billingUrl: `${APP_BASE}/dashboard/billing`,
      dashboardUrl: `${APP_BASE}/dashboard`,
    });

    const outcome = await deliverAccountMessage({
      tenantId: String(row.tenant_id ?? ''),
      userId: String(row.user_id ?? ''),
      kind: MESSAGE_KINDS.promo_expiry,
      ref: redemptionId,
      subject,
      text,
      html,
      lang,
      templateVersion: PROMO_EXPIRY_TEMPLATE_VERSION,
      to: email,
    });
    const sent = outcome.status === 'sent';
    if (outcome.status === 'failed') {
      console.error(`[cron/promo-expiry] Failed to send to ${email} (${outcome.error})`);
    } else {
      // Mark as sent (a skip for no mail server counts too, as it did before). The 7d warning also stamps the 30d column when it is still
      // empty (a promo that entered the 7-day window without a 30d warning), so the
      // next run does not send a 30d warning after it.
      const now = `to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
      const set = type === '7d'
        ? `warning_7d_sent_at = ${now}, warning_30d_sent_at = COALESCE(warning_30d_sent_at, ${now})`
        : `warning_30d_sent_at = ${now}`;
      await db.execute({
        sql: `UPDATE promo_redemptions SET ${set} WHERE id = ?`,
        args: [redemptionId],
      });

      console.log(`[cron/promo-expiry] ${type} warning ${outcome.status} to ${email} (${days} days left)`);
    }

    results.push({ redemptionId, email, days, type, sent });
  }

  console.log(`[cron/promo-expiry] Done — processed ${results.length} warning(s)`);
  return json({ ok: true, checked: rows.length, sent: results.filter(r => r.sent).length, results }, 200, { pretty: true });
};
