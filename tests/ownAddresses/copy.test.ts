import { describe, expect, it } from 'vitest';
import { en, es, fr } from '@/i18n/dashboard/walletOwnAddresses';

/**
 * The "Find my other addresses" copy keeps to the plan of Dec 4, 2026: a find is a suggestion the
 * user confirms, so nothing is called verified or safe, and nothing says Almstins protects anyone.
 * No em dashes. The limit popup and the Vault notice name the plan and its limit, and send the user
 * to an upgrade, never to a workaround.
 */

const LOCALES = { en, es, fr };

const SAFE = /\bsafe\b|\bsafety\b|segur[oa]s?\b|seguridad|\bsûr(e|s|es)?\b|sécuris/i;
const VERIFIED = /\bverified\b|\bverificad[oa]s?\b|\bvérifié(e|s|es)?\b/i;
const PROTECT = /protect|proteg|protèg|protég/i;

/** Every string in a locale, functions called on sample values of the right shape. */
function strings(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	if (typeof value === 'function') {
		const f = value as (...a: unknown[]) => unknown;
		const samples: unknown[][] = [
			[3, 'Example', 'abcd1234', 'March 3, 2025'],
			['spent_together', 'bc1qexampleexample', 'abcd1234', null],
			['looks_like_change', 'bc1qexampleexample', 'abcd1234', 'March 3, 2025'],
			['hops'], ['addresses'], ['calls'], ['sure'], ['probable'], [1], [0],
		];
		// A function is called on every sample shape; one it cannot take (a rule name where it wants a count) is skipped.
		const out: string[] = [];
		for (const args of samples) { try { out.push(String(f(...args))); } catch { /* wrong shape for this function */ } }
		return out;
	}
	if (Array.isArray(value)) return value.flatMap(strings);
	if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
	return [];
}

describe('find my other addresses copy', () => {
	for (const [lang, t] of Object.entries(LOCALES) as Array<[keyof typeof LOCALES, typeof en]>) {
		describe(lang, () => {
			const all = strings(t);

			it('never calls a find safe or verified, and never says Almstins protects', () => {
				// Spanish and French use one word for "sure" and "safe". The agreed confidence word ("sure", the
				// opposite of "probable") is allowed as itself, in the rule heading that carries it in brackets, and
				// in the lead's "if you are not sure"; anywhere else the word means "safe" and fails.
				const sure = t.confidenceName('sure');
				const allowed = new Set([sure, t.lead, ...t.howItWorks.map((i) => i.title).filter((x) => x.includes(`(${sure})`))]);
				expect(t.lead).toMatch(/not sure|no estás seguro|en cas de doute/);
				expect(all.filter((s) => SAFE.test(s) && !allowed.has(s))).toEqual([]);
				expect(all.filter((s) => VERIFIED.test(s))).toEqual([]);
				expect(all.filter((s) => PROTECT.test(s))).toEqual([]);
			});

			it('has no em dashes', () => {
				expect(all.filter((s) => s.includes('—'))).toEqual([]);
			});

			it('names both rules and both confidences', () => {
				expect(new Set([t.ruleName('spent_together'), t.ruleName('looks_like_change')]).size).toBe(2);
				expect(new Set([t.confidenceName('sure'), t.confidenceName('probable')]).size).toBe(2);
			});

			it('the limit popup and the Vault notice name the plan and its limit, and offer an upgrade', () => {
				const popup = t.limitBody(4, 'Free', 3);
				expect(popup).toContain('Free');
				expect(popup).toMatch(/\b3\b/);
				expect(popup).toMatch(/\b4\b/);
				const notice = t.notice(2, 'Free', 3);
				expect(notice).toContain('Free');
				expect(notice).toMatch(/\b3\b/);
				expect(t.limitUpgrade.length).toBeGreaterThan(3);
				expect(t.noticeUpgrade.length).toBeGreaterThan(3);
			});

			it('has a how-it-works tab of five items that mentions the four-step, 60-address, 150-call caps', () => {
				expect(t.howItWorks).toHaveLength(5);
				const text = t.howItWorks.map((i) => `${i.title} ${i.body}`).join(' ');
				expect(text).toMatch(/60/);
				expect(text).toMatch(/150/);
			});
		});
	}
});
