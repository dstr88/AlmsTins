import { describe, it, expect } from 'vitest';
import { demoAccountMessages, DEMO_MESSAGE_SENT_TO } from '../../src/lib/demoAccountMessages';

/** The demo's Messages sample: invented, rendered from the real templates, newest first. */
describe('the demo sample', () => {
	it('is three messages, newest first, to the example-domain address', () => {
		const rows = demoAccountMessages('en');
		expect(rows.map((r) => r.id)).toEqual(['demo-msg-0003', 'demo-msg-0002', 'demo-msg-0001']);
		const times = rows.map((r) => Date.parse(r.attempted_at));
		expect(times[0]).toBeGreaterThan(times[1]);
		expect(times[1]).toBeGreaterThan(times[2]);
		expect(rows.every((r) => r.sent_to === DEMO_MESSAGE_SENT_TO)).toBe(true);
		expect(DEMO_MESSAGE_SENT_TO).toMatch(/@example\.com$/);
	});

	it('has one unread and one send the server refused, so the dialog shows both lines', () => {
		const rows = demoAccountMessages('en');
		expect(rows.filter((r) => !r.read_at)).toHaveLength(1);
		expect(rows.filter((r) => r.status === 'failed')).toHaveLength(1);
		expect(rows.find((r) => r.status === 'failed')!.message_id).toBeNull();
	});

	it('renders from the real templates in the visitor’s language', () => {
		expect(demoAccountMessages('en')[0].subject).toBe('Aave liquidation recorded');
		expect(demoAccountMessages('es')[0].subject).not.toBe(demoAccountMessages('en')[0].subject);
		expect(demoAccountMessages('fr')[2].body_text).toContain('ETH');
		expect(demoAccountMessages('en')[0].body_text).toContain('0.4125 WETH');
	});
});
