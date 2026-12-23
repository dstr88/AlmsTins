/**
 * Claims recorded while the duplicate check could not run: the hourly pass that runs the check for
 * them once it works again, and tells the lender when it finds a match. Called by the anchor cron
 * (/api/cron/upgrade-anchors) right after the fingerprint backfill, which is what brings the check back.
 *
 *   - An answer is written once per claim. While the check still can't run, or an error stops it,
 *     nothing is written: the claim stays waiting and never reads as "no match".
 *   - A match is emailed once, to the claim's own lender (resolveAlertRecipient). The email is
 *     marked sent only after the send succeeded, so a failed one goes out on a later run.
 *   - The wording is the same for every account and every match: it never says whether the other
 *     record is financed, and names nothing about it.
 *   - A practice record gets its answer on the desk and no email. A claim released, or a receivable
 *     settled, before its email went out gets none.
 *
 * Never throws. Counts only in the answer: never an ID, an address or an account.
 */
import { sendMail } from '@/lib/email';
import { resolveAlertRecipient } from '@/lib/verifyAlertRecipient';
import {
	listRecheckNotices,
	markRecheckEmailed,
	recheckUncheckedClaims,
	type RecheckNotice,
} from '@/lib/receivablesRegistry';
import { NOTICE_FACTS_DATED, NOTICE_FACTS_UNDATED, NOTICE_FOOTER, NOTICE_LENDER_DEAL } from '@/lib/receivables/copy/notices';
import { RECHECK_EMAIL_MATCH, RECHECK_EMAIL_OPEN, RECHECK_SUBJECT } from '@/lib/receivables/copy/claimRecheck';
import { fillCopy } from '@/lib/receivables/fillCopy';
import { formatMoney } from '@/lib/format';

export interface RecheckRunCounts {
	/** Claims whose later check answered this run. */
	rechecked: number;
	/** Of those, how many matched another record. */
	recheckMatches: number;
	/** Claims still waiting: the check could not run for them. */
	recheckWaiting: number;
	/** Emails sent this run (one per lender, however many claims it covers). */
	recheckEmails: number;
	/** Emails whose send failed, or lenders with no address: tried again next run. */
	recheckUnsent: number;
	/** True when a step of the pass failed outright; it runs again next hour. */
	recheckFailed: boolean;
}

const baseUrl = (): string => (process.env.AUTH_URL ?? 'https://almstins.com').replace(/\/+$/, '');

/** One claim's paragraph: the lender's own deal, the match line, and the link to the lender's desk. */
export function recheckBlock(n: Omit<RecheckNotice, 'claimId' | 'lenderTenantId'>, base: string): string {
	const amount = formatMoney(n.face, n.currency);
	const facts = n.promisedDate
		? fillCopy(NOTICE_FACTS_DATED, { amount, promised: n.promisedDate })
		: fillCopy(NOTICE_FACTS_UNDATED, { amount });
	const deal = fillCopy(NOTICE_LENDER_DEAL, { invoice: n.invoiceNo, facts, recorded: n.recordedDay });
	const url = `${base}/verify/desk?id=${encodeURIComponent(n.receivableId)}`;
	return `${fillCopy(RECHECK_EMAIL_MATCH, { deal })}\n${fillCopy(RECHECK_EMAIL_OPEN, { url })}`;
}

export async function runClaimRechecks(now: Date = new Date(), budgetMs = 60_000): Promise<RecheckRunCounts> {
	const counts: RecheckRunCounts = {
		rechecked: 0, recheckMatches: 0, recheckWaiting: 0, recheckEmails: 0, recheckUnsent: 0, recheckFailed: false,
	};
	try {
		const r = await recheckUncheckedClaims(now, budgetMs);
		counts.rechecked = r.answered;
		counts.recheckMatches = r.matched;
		counts.recheckWaiting = r.waiting;
	} catch (err) {
		counts.recheckFailed = true;
		console.error('[claim-recheck] check pass failed:', err instanceof Error ? err.message : 'unknown error');
	}

	// Emails still owed, this run's and any a past run could not send.
	try {
		const byLender = new Map<string, RecheckNotice[]>();
		for (const n of await listRecheckNotices()) {
			byLender.set(n.lenderTenantId, [...(byLender.get(n.lenderTenantId) ?? []), n]);
		}
		const base = baseUrl();
		for (const [tenantId, notices] of byLender) {
			const { email } = await resolveAlertRecipient(tenantId);
			if (!email) { counts.recheckUnsent++; continue; }
			const text = [...notices.map((n) => recheckBlock(n, base)), NOTICE_FOOTER].join('\n\n');
			try {
				await sendMail({ to: email, subject: RECHECK_SUBJECT, text });
			} catch (err) {
				counts.recheckUnsent++;
				console.error('[claim-recheck] send failed:', err instanceof Error ? err.message : 'unknown error');
				continue;
			}
			counts.recheckEmails++;
			for (const n of notices) await markRecheckEmailed(n.claimId, now);
		}
	} catch (err) {
		counts.recheckFailed = true;
		console.error('[claim-recheck] email pass failed:', err instanceof Error ? err.message : 'unknown error');
	}
	return counts;
}
