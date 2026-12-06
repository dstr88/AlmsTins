import { describe, it, expect } from 'vitest';
import { planBillingCopy } from '../../src/components/receivables/PlanLine/planLine.client';
import { PLAN_BILLING_BUSY, PLAN_BUY } from '../../src/lib/receivables/copy/plan';

/**
 * The plan line's billing button, copied under a plan-limit refusal on the desk. No DOM here: a
 * fake document hands back a fake source button and records what the copy builds.
 */

type Fake = {
	tag: string; className: string; type: string; textContent: string; disabled: boolean; hidden: boolean;
	children: Fake[]; clicks: number; listeners: Array<() => void>;
	append(...c: Fake[]): void; addEventListener(t: string, f: () => void): void; click(): void;
};

function el(tag: string): Fake {
	const f: Fake = {
		tag, className: '', type: '', textContent: '', disabled: false, hidden: false, children: [], clicks: 0, listeners: [],
		append(...c) { f.children.push(...c); },
		addEventListener(_t, fn) { f.listeners.push(fn); },
		click() { f.clicks++; f.listeners.forEach((fn) => fn()); },
	};
	return f;
}

function doc(source: Fake | null) {
	return { querySelector: () => source, createElement: (t: string) => el(t) } as unknown as Document;
}

describe('the billing button under a plan-limit refusal', () => {
	it('copies the plan line button, and a click on the copy clicks the original', () => {
		const source = el('button');
		source.textContent = PLAN_BUY;
		const wrap = planBillingCopy(doc(source)) as unknown as Fake;
		expect(wrap.className).toBe('plan-line__again');
		const copy = wrap.children[0];
		expect(copy.className).toBe('plan-line__billing');
		expect(copy.textContent).toBe(PLAN_BUY);
		copy.click();
		expect(source.clicks).toBe(1);
		expect(copy.disabled).toBe(true);
		expect(copy.textContent).toBe(PLAN_BILLING_BUSY);
	});

	it('nothing where the plan line shows no button: hidden, empty, or no plan line at all', () => {
		const hidden = el('button');
		hidden.textContent = PLAN_BUY;
		hidden.hidden = true;
		expect(planBillingCopy(doc(hidden))).toBeNull();
		expect(planBillingCopy(doc(el('button')))).toBeNull();
		expect(planBillingCopy(doc(null))).toBeNull();
	});

	it('no document (a test or a server render): nothing, and no throw', () => {
		expect(planBillingCopy()).toBeNull();
	});

	it('the buy button names the price', () => {
		expect(PLAN_BUY).toBe('Move to Standard, $95 a month');
	});
});
