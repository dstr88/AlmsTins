import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * POST /api/verify/receivables/offer-respond: the client accepts or declines an offer.
 *
 * The route's own contract: what it hands to respondToOffer. It once passed the name, role and
 * reason but not the initials the page sends, so respondToOffer answered initials_required to
 * every accept and no offer could be accepted (found Dec 9, 2026, on the live site). The registry
 * and the Bitcoin stamp are mocked; respondToOffer's own rules are tested with the registry.
 */

const reg = vi.hoisted(() => ({
	respond: vi.fn<(token: string, outcome: string, answers: Record<string, unknown>) => Promise<any>>(),
	anchor: vi.fn<(id: string) => Promise<{ anchored: boolean }>>(),
}));
vi.mock('@/lib/receivablesRegistry', () => ({
	respondToOffer: (token: string, outcome: string, answers: Record<string, unknown>) => reg.respond(token, outcome, answers),
}));
vi.mock('@/lib/receivables/server/anchorNow', () => ({ anchorAnswerNow: (id: string) => reg.anchor(id) }));

import { POST } from '../../src/pages/api/verify/receivables/offer-respond';

const post = async (body: unknown) => {
	const request = new Request('https://almstins.com/api/verify/receivables/offer-respond', {
		method: 'POST', headers: { 'Content-Type': 'application/json' },
		body: typeof body === 'string' ? body : JSON.stringify(body),
	});
	const res: Response = await (POST as any)({ request });
	return { res, body: await res.json() };
};

beforeEach(() => {
	reg.respond.mockReset().mockResolvedValue({ ok: true, attestationId: 'att-1', receivableId: 'rcv-1', offerId: 'off-1' });
	reg.anchor.mockReset().mockResolvedValue({ anchored: true });
});

describe('offer-respond: what reaches respondToOffer', () => {
	it('an accept carries the initials, with the name and role', async () => {
		const { res, body } = await post({ token: 'tok', outcome: 'accept', by: 'Chris Example', title: 'Owner', reason: null, initials: 'CE' });
		expect(res.status).toBe(200);
		expect(body).toMatchObject({ ok: true, attestationId: 'att-1', anchored: true });
		expect(reg.respond).toHaveBeenCalledTimes(1);
		expect(reg.respond).toHaveBeenCalledWith('tok', 'accept', { by: 'Chris Example', title: 'Owner', reason: null, initials: 'CE' });
		expect(reg.anchor).toHaveBeenCalledWith('att-1');
	});

	it('an accept with no initials passes null, and the registry\'s refusal comes back as a 400', async () => {
		reg.respond.mockResolvedValue({ ok: false, error: 'initials_required' });
		const { res, body } = await post({ token: 'tok', outcome: 'accept', by: 'Chris Example' });
		expect(reg.respond).toHaveBeenCalledWith('tok', 'accept', { by: 'Chris Example', title: null, reason: null, initials: null });
		expect(res.status).toBe(400);
		expect(body).toEqual({ ok: false, error: 'initials_required' });
		expect(reg.anchor).not.toHaveBeenCalled();
	});

	it('a decline carries the reason', async () => {
		await post({ token: 'tok', outcome: 'decline', by: 'Chris Example', title: 'Owner', reason: 'The charge is higher than we discussed' });
		expect(reg.respond).toHaveBeenCalledWith('tok', 'decline', { by: 'Chris Example', title: 'Owner', reason: 'The charge is higher than we discussed', initials: null });
	});

	it('initials arrive as text whatever was sent', async () => {
		await post({ token: 'tok', outcome: 'accept', by: 'Chris Example', initials: 42 });
		expect(reg.respond.mock.calls[0][2].initials).toBe('42');
	});
});

describe('offer-respond: refusals before the registry is asked', () => {
	it('bad JSON, no token and an unknown outcome are 400s', async () => {
		expect((await post('{not json')).body).toEqual({ ok: false, error: 'invalid_json' });
		expect((await post({ outcome: 'accept', by: 'x' })).body).toEqual({ ok: false, error: 'token_required' });
		expect((await post({ token: 'tok', outcome: 'maybe', by: 'x' })).body).toEqual({ ok: false, error: 'invalid_outcome' });
		expect(reg.respond).not.toHaveBeenCalled();
	});

	it('a spent or expired link is a 410 and an unknown one a 404', async () => {
		for (const [error, status] of [['used', 410], ['expired', 410], ['offer_expired', 410], ['withdrawn', 410], ['not_found', 404]] as const) {
			reg.respond.mockResolvedValue({ ok: false, error });
			expect((await post({ token: 'tok', outcome: 'accept', by: 'x', initials: 'X' })).res.status, error).toBe(status);
		}
	});
});

describe('offer-respond: the page and the route agree on the body', () => {
	const src = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

	it('every field the offer page sends is one the route reads', () => {
		const page = src('src/pages/verify/offer.astro');
		const sent = page.slice(page.indexOf("fetch('/api/verify/receivables/offer-respond'"));
		const block = sent.slice(sent.indexOf('JSON.stringify({'), sent.indexOf('}),'));
		const keys = [...block.matchAll(/^\s*([a-zA-Z]+)(?=[:,])/gm)].map((m) => m[1]).concat(['token', 'outcome', 'by']);
		const route = src('src/pages/api/verify/receivables/offer-respond.ts');
		expect(new Set(keys)).toEqual(new Set(['token', 'outcome', 'by', 'title', 'reason', 'initials']));
		for (const k of new Set(keys)) expect(route, k).toContain(`body.${k}`);
	});

	it('every answer respondToOffer takes is one the route passes', () => {
		const lib = src('src/lib/receivablesRegistry.ts');
		const sig = lib.slice(lib.indexOf('export async function respondToOffer('));
		const answers = sig.slice(sig.indexOf('answers: {'), sig.indexOf('},'));
		const fields = [...answers.matchAll(/([a-zA-Z]+)\??:/g)].map((m) => m[1]).filter((k) => k !== 'answers');
		expect(fields.sort()).toEqual(['by', 'initials', 'reason', 'title']);
		const route = src('src/pages/api/verify/receivables/offer-respond.ts');
		for (const k of fields) expect(route, k).toMatch(new RegExp(`\\b${k}: `));
	});
});
