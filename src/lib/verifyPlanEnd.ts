/**
 * When a Verify plan ends or shrinks: the 14-day notice, the merchant's choice of what stays, the
 * pause on day 14 and the restore. The rules are pure, in ./verifyPlanEndRules.ts; this file reads
 * and writes the rows.
 *
 * One function decides, reconcileVerifyPlan: it compares an account's destinations with the plan
 * the account is on today (./verifyEntitlements.ts) and moves the rows to match.
 *   - Everything fits: any notice is cleared and every paused destination comes back, with its
 *     proof as it was. This is the restore, on a new plan or after the merchant removed enough.
 *   - It does not fit and no notice is running: the notice starts today and ends in 14 days.
 *   - It does not fit and the pause day has come: the destinations the rules keep stay, the rest
 *     are paused. A later change of choice or plan moves the line again.
 * It only ever acts on an account that has a row in verify_subscriptions, an account that had a
 * plan. An account that never had one is never touched, whatever it holds.
 *
 * It is called by the owner's switch (./verifyPlanAdmin.ts), by the merchant's keep choice and
 * removals (the destinations API) and by the Verify cron for every plan row, which is how a
 * paid_through date passing starts the notice. Billing (when it exists) calls it too.
 *
 * Pausing never deletes a destination or its proof, never frees the value for another account to
 * claim (the claim reads do not filter on paused_at) and never touches a payment. Each pause and
 * each restore writes one line to the account's activity, with the destination's id and kind only.
 */
import { db } from '@/lib/db';
import { isOwner } from '@/lib/owner';
import { logActivity } from '@/lib/activityLog';
import { deliverAccountMessage, messagesForRefs, MESSAGE_KINDS } from '@/lib/accountMessages';
import { resolveAlertRecipient } from '@/lib/verifyAlertRecipient';
import { getVerifyPlanNotice as noticeEmail, VERIFY_PLAN_NOTICE_TEMPLATE_VERSION } from '@/i18n/emails/verifyPlanNotice';
import { ensureVerifyTables } from './verifyRegistry';
import { getVerifyEntitlements } from './verifyEntitlements';
import { VERIFY_PLAN_ORDER, type VerifyPlanId } from './verifyPlans';
import {
  VERIFY_NOTICE_DAYS, addDaysUtc, dueNoticeEmail, fitsLimits, formatSentDays, keptIds, parseSentDays,
  type PlanEndItem,
} from './verifyPlanEndRules';

const nowUtc = (): string => new Date().toISOString().replace('T', ' ').slice(0, 19);
const todayUtc = (): string => new Date().toISOString().slice(0, 10);
const str = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));

/** A running notice, as the dashboard shows it. */
export interface VerifyPlanNotice {
  /** The day the notice started (YYYY-MM-DD). */
  startedOn: string;
  /** The day the destinations over the limits are paused (YYYY-MM-DD). */
  pauseOn: string;
  /** Whether that day has come: the pause is in force. */
  inForce: boolean;
}

export type ReconcileOutcome =
  /** The owner's account, or an account that never had a plan: nothing to do. */
  | 'no_plan'
  /** Everything fits and nothing was running. */
  | 'fits'
  /** Everything fits again: the notice was cleared and every paused destination restored. */
  | 'restored'
  /** The account is over its limits and the notice started today. */
  | 'notice_started'
  /** The notice is running; the pause day has not come. */
  | 'notice'
  /** The pause day has come and this run paused or restored at least one destination. */
  | 'paused'
  /** The pause is in force and every destination was already where the rules put it. */
  | 'held';

interface PlanRow {
  endedAt: string | null;
  pauseOn: string | null;
  sent: number[];
  /** The plan the running notice was given for. */
  noticePlan: string | null;
}

/** Smaller plans first; an unknown name ranks as the smallest, so it never skips a notice. */
const rank = (plan: string | null): number => Math.max(0, VERIFY_PLAN_ORDER.indexOf(plan as VerifyPlanId));

async function readPlanRow(tenantId: string): Promise<PlanRow | null> {
  const r = await db.execute({
    sql: `SELECT ended_at, pause_on, notice_sent, notice_plan FROM verify_subscriptions WHERE tenant_id = ? LIMIT 1`,
    args: [tenantId],
  });
  const row = r.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    endedAt: str(row.ended_at), pauseOn: str(row.pause_on), sent: parseSentDays(row.notice_sent),
    noticePlan: str(row.notice_plan),
  };
}

interface HeldRow extends PlanEndItem {
  pausedAt: string | null;
}

async function readHeld(tenantId: string): Promise<HeldRow[]> {
  const r = await db.execute({
    sql: `SELECT id, kind, registered_at, paused_at, keep_at FROM verify_destinations WHERE tenant_id = ?`,
    args: [tenantId],
  });
  return (r.rows as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    kind: String(row.kind) === 'qr' ? 'qr' : 'address',
    registeredAt: String(row.registered_at ?? ''),
    pausedAt: str(row.paused_at),
    keepAt: str(row.keep_at),
  }));
}

/** The notice running on an account, or null. */
export async function getVerifyPlanNotice(tenantId: string, today: string = todayUtc()): Promise<VerifyPlanNotice | null> {
  if (isOwner(tenantId)) return null;
  await ensureVerifyTables();
  const row = await readPlanRow(tenantId);
  if (!row?.endedAt || !row.pauseOn) return null;
  return { startedOn: row.endedAt, pauseOn: row.pauseOn, inForce: today >= row.pauseOn };
}

/** Compare the account's destinations with its plan today and move the rows to match. */
export async function reconcileVerifyPlan(tenantId: string, today: string = todayUtc()): Promise<ReconcileOutcome> {
  if (isOwner(tenantId)) return 'no_plan';
  await ensureVerifyTables();
  const row = await readPlanRow(tenantId);
  if (!row) return 'no_plan';
  const [{ plan, limits }, held] = await Promise.all([getVerifyEntitlements(tenantId), readHeld(tenantId)]);
  const now = nowUtc();

  if (fitsLimits(held, limits)) {
    const paused = held.filter((d) => d.pausedAt);
    if (!row.pauseOn && !paused.length && !held.some((d) => d.keepAt)) return 'fits';
    await db.execute({
      sql: `UPDATE verify_destinations SET paused_at = NULL, keep_at = NULL, updated_at = ?
            WHERE tenant_id = ? AND (paused_at IS NOT NULL OR keep_at IS NOT NULL)`,
      args: [now, tenantId],
    });
    await db.execute({
      sql: `UPDATE verify_subscriptions SET ended_at = NULL, pause_on = NULL, notice_sent = NULL, notice_plan = NULL WHERE tenant_id = ?`,
      args: [tenantId],
    });
    for (const d of paused) logActivity(tenantId, 'verify_destination_restored', 'Verify destination restored: the plan holds it again', { destinationId: d.id, kind: d.kind });
    return row.pauseOn || paused.length ? 'restored' : 'fits';
  }

  // A new notice: none runs yet, or the plan moved below the one the running notice was given for
  // (Pro to Business, then Business to Free). Every move down gets its own 14 days; what is already
  // paused stays paused meanwhile. A move up only records the larger plan, and the pause in force
  // follows its limits at once.
  if (row.pauseOn && rank(plan) > rank(row.noticePlan)) {
    await db.execute({
      sql: `UPDATE verify_subscriptions SET notice_plan = ? WHERE tenant_id = ?`,
      args: [plan, tenantId],
    });
  }
  if (!row.pauseOn || rank(plan) < rank(row.noticePlan)) {
    await db.execute({
      sql: `UPDATE verify_subscriptions SET ended_at = ?, pause_on = ?, notice_sent = ?, notice_plan = ? WHERE tenant_id = ?`,
      args: [today, addDaysUtc(today, VERIFY_NOTICE_DAYS), '', plan, tenantId],
    });
    logActivity(tenantId, 'verify_plan_notice', 'Verify plan notice started: destinations over the limits pause in 14 days', {
      pauseOn: addDaysUtc(today, VERIFY_NOTICE_DAYS), held: held.length,
    });
    return 'notice_started';
  }

  if (today < row.pauseOn) return 'notice';

  const kept = keptIds(held, limits);
  let moved = 0;
  for (const d of held) {
    const stays = kept.has(d.id);
    if (!stays && !d.pausedAt) {
      await db.execute({
        sql: `UPDATE verify_destinations SET paused_at = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`,
        args: [now, now, d.id, tenantId],
      });
      moved++;
      logActivity(tenantId, 'verify_destination_paused', 'Verify destination paused: over the plan\'s limits after the notice', { destinationId: d.id, kind: d.kind });
    } else if (stays && d.pausedAt) {
      await db.execute({
        sql: `UPDATE verify_destinations SET paused_at = NULL, updated_at = ? WHERE id = ? AND tenant_id = ?`,
        args: [now, d.id, tenantId],
      });
      moved++;
      logActivity(tenantId, 'verify_destination_restored', 'Verify destination restored: picked to stay', { destinationId: d.id, kind: d.kind });
    }
  }
  return moved ? 'paused' : 'held';
}

export type KeepChoiceResult =
  | { ok: true; outcome: ReconcileOutcome }
  | { ok: false; error: 'no_notice' | 'not_found' | 'over_limits' };

/**
 * The merchant's pick of which destinations stay. Only while a notice runs or a pause is in force.
 * The picks must be the account's own and fit the plan's limits; they replace any earlier pick.
 * After the pause day the change applies at once.
 */
export async function setVerifyKeepChoice(tenantId: string, ids: readonly string[], today: string = todayUtc()): Promise<KeepChoiceResult> {
  if (isOwner(tenantId)) return { ok: false, error: 'no_notice' };
  await ensureVerifyTables();
  const row = await readPlanRow(tenantId);
  if (!row?.pauseOn) return { ok: false, error: 'no_notice' };
  const wanted = [...new Set(ids.map(String))];
  const held = await readHeld(tenantId);
  const byId = new Map(held.map((d) => [d.id, d]));
  if (wanted.some((id) => !byId.has(id))) return { ok: false, error: 'not_found' };
  const { limits } = await getVerifyEntitlements(tenantId);
  if (!fitsLimits(wanted.map((id) => byId.get(id)!), limits)) return { ok: false, error: 'over_limits' };

  const now = nowUtc();
  await db.execute({
    sql: `UPDATE verify_destinations SET keep_at = NULL WHERE tenant_id = ? AND keep_at IS NOT NULL`,
    args: [tenantId],
  });
  // One second apart in the order given, so "the order picked" survives a store that keeps seconds.
  const base = Date.parse(`${now.replace(' ', 'T')}Z`);
  for (const [i, id] of wanted.entries()) {
    const at = new Date(base + i * 1000).toISOString().replace('T', ' ').slice(0, 19);
    await db.execute({
      sql: `UPDATE verify_destinations SET keep_at = ? WHERE id = ? AND tenant_id = ?`,
      args: [at, id, tenantId],
    });
  }
  return { ok: true, outcome: await reconcileVerifyPlan(tenantId, today) };
}

const APP_BASE = process.env.AUTH_URL ?? 'https://almstins.com';

/**
 * Send the notice email that is due today, if one is. The day is marked sent before the email goes
 * out, so a run that dies after the send never sends it twice; a send that fails stays failed in
 * account_messages, the record of what was tried. Returns true when the mail server took one.
 */
export async function sendDueVerifyPlanNotice(tenantId: string, today: string = todayUtc()): Promise<boolean> {
  if (isOwner(tenantId)) return false;
  await ensureVerifyTables();
  const row = await readPlanRow(tenantId);
  if (!row?.endedAt || !row.pauseOn) return false;
  const due = dueNoticeEmail(row.endedAt, row.pauseOn, today, row.sent);
  if (!due) return false;
  // Claimed only if nobody else changed the record since it was read: the /admin switch and the
  // cron can reach the same day at once, and only one of them sends. A running notice always holds
  // text here (empty when nothing is sent yet), never NULL.
  const claimed = await db.execute({
    sql: `UPDATE verify_subscriptions SET notice_sent = ? WHERE tenant_id = ? AND notice_sent = ?`,
    args: [formatSentDays([...row.sent, ...due.skipped, due.day]), tenantId, formatSentDays(row.sent)],
  });
  if (!claimed.rowsAffected) return false;
  // A notice ended and started again on the same day (a plan moved down, up and down again) has
  // the same date, so the same ref: the email it already sent is not sent again.
  const ref = `${row.endedAt}:day${due.day}`;
  const before = await messagesForRefs(tenantId, MESSAGE_KINDS.verify_plan_notice, [ref]);
  if (before.some((m) => m.status === 'sent')) return false;
  const { email, lang, userId } = await resolveAlertRecipient(tenantId);
  if (!email) return false;
  const [{ label, limits }, held] = await Promise.all([getVerifyEntitlements(tenantId), readHeld(tenantId)]);
  const { subject, text } = noticeEmail(lang).render({
    day: due.day, planName: label, limits, held: held.length, pauseOn: row.pauseOn, appBase: APP_BASE,
  });
  const outcome = await deliverAccountMessage({
    tenantId, userId, kind: MESSAGE_KINDS.verify_plan_notice, ref,
    subject, text, lang, templateVersion: VERIFY_PLAN_NOTICE_TEMPLATE_VERSION, to: email,
  });
  if (outcome.status !== 'sent') console.error('[verify] plan notice not sent', { status: outcome.status, error: outcome.error });
  return outcome.status === 'sent';
}

export interface PlanEndStepCounts {
  accounts: number;
  noticesStarted: number;
  paused: number;
  restored: number;
  emailsSent: number;
  errors: number;
}

/**
 * The Verify cron's plan-end step: every account with a plan row is reconciled, then sent the
 * notice email due today. A cross-account maintenance read, like the cron's other passes; one
 * account's failure never stops the rest.
 */
export async function runVerifyPlanEndStep(today: string = todayUtc()): Promise<PlanEndStepCounts> {
  const counts: PlanEndStepCounts = { accounts: 0, noticesStarted: 0, paused: 0, restored: 0, emailsSent: 0, errors: 0 };
  await ensureVerifyTables();
  const r = await db.execute({ sql: `SELECT tenant_id FROM verify_subscriptions`, args: [] });
  for (const row of r.rows as Array<Record<string, unknown>>) {
    const tenantId = String(row.tenant_id);
    counts.accounts++;
    try {
      const outcome = await reconcileVerifyPlan(tenantId, today);
      if (outcome === 'notice_started') counts.noticesStarted++;
      if (outcome === 'paused') counts.paused++;
      if (outcome === 'restored') counts.restored++;
      if (await sendDueVerifyPlanNotice(tenantId, today)) counts.emailsSent++;
    } catch (err) {
      counts.errors++;
      console.error('[verify] plan-end step failed for an account', { name: String((err as { name?: unknown })?.name ?? 'Error') });
    }
  }
  return counts;
}
