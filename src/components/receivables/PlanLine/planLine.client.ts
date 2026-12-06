/**
 * PlanLine (tier T3): fills the desk's plan line from GET /api/verify/receivables/plan, the same
 * numbers the claim write counts, computed on load and stored nowhere. "1 of 1 contracts on the
 * Free plan"; the owner's account reads "No contract limit on this account". While the free plan
 * is locked (two claims lapsed within a year, T2) a second sentence names the two dates, in the
 * caution tone, and says the one way to clear it.
 *
 * Re-reads itself whenever the inline script announces a record (hostBridge.onRecordLoaded): a
 * claim recorded or released reloads the record, and the count changes with it. Reads are
 * coalesced through one timer, so the first load and the bridge's replay of the last record cost
 * one request, and a burst of reloads costs one.
 *
 * Where online billing is open to the account, a button opens Stripe: checkout on Free ("Move to
 * Standard"), Stripe's billing page on Standard ("Add or remove blocks"). Only an https address the
 * route returns is followed.
 *
 * Text is set with textContent only. Any failure leaves the line as it was, hidden on first load:
 * the desk works without it.
 */
import { onRecordLoaded } from '@/lib/receivables/client/hostBridge';
import { fillCopy } from '@/lib/receivables/fillCopy';
import {
	FREE_PLAN_LOCKED, PLAN_BILLING_BUSY, PLAN_BILLING_DONE, PLAN_BILLING_FAILED, PLAN_BUY, PLAN_LINE,
	PLAN_LINE_UNLIMITED, PLAN_MANAGE,
} from '@/lib/receivables/copy/plan';

const PLAN_URL = '/api/verify/receivables/plan';
const BILLING_URL = { buy: '/api/verify/receivables/billing/checkout', manage: '/api/verify/receivables/billing/portal' } as const;

/** What the billing button does: start checkout, open Stripe's billing page, or nothing (no button). */
export type BillingAction = 'buy' | 'manage' | null;

/** The plan route's answer, as the line reads it: every field checked, nothing trusted. */
export interface PlanAnswer {
	label: string;
	/** null: no limit (the deployment owner's account). */
	limit: number | null;
	used: number;
	lockedAt: string | null;
	lapsedAts: string[];
	billing: BillingAction;
}

export function readPlanAnswer(j: unknown): PlanAnswer | null {
	if (!j || typeof j !== 'object') return null;
	const o = j as Record<string, unknown>;
	if (o.ok !== true || typeof o.label !== 'string' || !o.label) return null;
	const limits = o.limits as Record<string, unknown> | undefined;
	const use = o.use as Record<string, unknown> | undefined;
	const rawLimit = limits?.contracts;
	if (rawLimit !== null && !(typeof rawLimit === 'number' && Number.isFinite(rawLimit))) return null;
	if (typeof use?.total !== 'number' || !Number.isFinite(use.total)) return null;
	const lockedAt = typeof o.freeLockedAt === 'string' && o.freeLockedAt ? o.freeLockedAt : null;
	const reason = o.freeLockedReason as Record<string, unknown> | null | undefined;
	const lapsedAts = Array.isArray(reason?.lapsedAts) ? reason!.lapsedAts.filter((s): s is string => typeof s === 'string') : [];
	return { label: o.label, limit: rawLimit as number | null, used: use.total, lockedAt, lapsedAts, billing: billingAction(o) };
}

/**
 * The button the answer allows. Only where billing is open to the account (the switch, never the
 * owner or the demo): Stripe's billing page when it has a subscription, checkout when it is on Free.
 */
export function billingAction(o: Record<string, unknown>): BillingAction {
	const b = o.billing as Record<string, unknown> | undefined;
	if (!b || b.available !== true) return null;
	if (b.manage === true) return 'manage';
	return o.plan === 'free' ? 'buy' : null;
}

export function planLineText(a: PlanAnswer): string {
	if (a.limit === null) return PLAN_LINE_UNLIMITED;
	return fillCopy(PLAN_LINE, { used: String(a.used), limit: String(a.limit), plan: a.label });
}

/** The lock sentence, or null when the plan is not locked. The dates are the two lapses' days. */
export function planLockText(a: PlanAnswer): string | null {
	if (!a.lockedAt) return null;
	const dates = a.lapsedAts.map((s) => s.slice(0, 10)).filter(Boolean);
	return FREE_PLAN_LOCKED.replace('{dates}', dates.length ? ` (${dates.join(', ')})` : '');
}

/**
 * The plan line's billing button, copied for a plan-limit refusal so the way out sits under the
 * sentence that stops the lender. A click on the copy is a click on the plan line's own button, so
 * there is one path to Stripe. Nothing where the line shows no button: billing closed to the
 * account, no plan line on the page (the registry), or the owner's account.
 */
export function planBillingCopy(given?: Document): HTMLElement | null {
	const doc = given ?? (typeof document !== 'undefined' ? document : null);
	if (!doc) return null;
	const source = doc.querySelector<HTMLButtonElement>('[data-plan-billing]');
	if (!source || source.hidden || !source.textContent) return null;
	const wrap = doc.createElement('div');
	wrap.className = 'plan-line__again';
	const copy = doc.createElement('button');
	copy.type = 'button';
	copy.className = 'plan-line__billing';
	copy.textContent = source.textContent;
	copy.addEventListener('click', () => {
		copy.disabled = true;
		copy.textContent = PLAN_BILLING_BUSY;
		source.click();
	});
	wrap.append(copy);
	return wrap;
}

export function mountPlanLine(root: HTMLElement): void {
	const text = root.querySelector<HTMLElement>('[data-plan-text]');
	const lock = root.querySelector<HTMLElement>('[data-plan-lock]');
	if (!text || !lock) return;
	const button = root.querySelector<HTMLButtonElement>('[data-plan-billing]');
	const note = root.querySelector<HTMLElement>('[data-plan-note]');
	let action: BillingAction = null;

	const say = (msg: string | null): void => {
		if (!note) return;
		note.textContent = msg ?? '';
		note.hidden = msg === null;
	};
	if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('billing') === 'done') say(PLAN_BILLING_DONE);

	button?.addEventListener('click', async () => {
		if (!action || button.disabled) return;
		const label = button.textContent;
		button.disabled = true;
		button.textContent = PLAN_BILLING_BUSY;
		try {
			const r = await fetch(BILLING_URL[action], { method: 'POST' });
			const j = (await r.json().catch(() => null)) as { ok?: unknown; url?: unknown } | null;
			if (j?.ok === true && typeof j.url === 'string' && j.url.startsWith('https://')) {
				location.assign(j.url);
				return;
			}
			say(PLAN_BILLING_FAILED);
		} catch {
			say(PLAN_BILLING_FAILED);
		}
		button.disabled = false;
		button.textContent = label;
	});

	const load = async (): Promise<void> => {
		try {
			const r = await fetch(PLAN_URL);
			if (!r.ok) return;
			const a = readPlanAnswer(await r.json());
			if (!a) return;
			text.textContent = planLineText(a);
			const lockText = planLockText(a);
			lock.textContent = lockText ?? '';
			lock.hidden = lockText === null;
			action = a.billing;
			if (button) {
				button.textContent = action === 'manage' ? PLAN_MANAGE : action === 'buy' ? PLAN_BUY : '';
				button.hidden = action === null;
			}
			root.hidden = false;
		} catch { /* stays as it was */ }
	};

	let queued = false;
	const schedule = (): void => {
		if (queued) return;
		queued = true;
		setTimeout(() => { queued = false; void load(); }, 0);
	};

	schedule();
	onRecordLoaded(() => schedule());
}
