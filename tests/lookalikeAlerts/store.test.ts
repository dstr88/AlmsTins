import { readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [], rowsAffected: 0 }) } }));
// The app compiles JSX with the automatic runtime; under vitest the components need React in scope.
(globalThis as Record<string, unknown>).React = React;

import { LookalikeAlertSwitchView } from '../../src/components/lookalikeAlerts/LookalikeAlertSwitch';
import { getLookalikeAlerts } from '../../src/i18n/dashboard/lookalikeAlerts';
import { renderAgentLookalikes, renderBookLookalikes, renderLookalikeChange } from '../../src/i18n/emails/lookalikeAlert';
import { TENANT_TABLES } from '../../src/lib/accountDeleteTables';
import { LOOKALIKE_ALERTS_DDL } from '../../src/lib/lookalikeAlerts/ddl';
import type { LookalikeAbout } from '../../src/lib/lookalikeAlerts/rules';

/** Where the look-alike emails keep things, and what they say. */

const read = (p: string) => readFileSync(p, 'utf8');
const squash = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
const LANGS = ['en', 'es', 'fr'] as const;
const APP = 'https://almstins.example';
const seen = (over: Partial<LookalikeAbout> = {}): LookalikeAbout => ({ contact: 'Landlord', placeId: 'w1', place: 'Main wallet', arrivedAt: '2026-12-18T14:05:00.000Z', moneySent: false, ...over });

describe('the tables', () => {
	it('migrations-pg/0095 holds exactly the statements the code runs, in order', () => {
		const file = squash(read('migrations-pg/0095_lookalike_alerts.sql')).split(';').map((x) => x.trim()).filter(Boolean);
		expect(file).toEqual(LOOKALIKE_ALERTS_DDL.map(squash));
	});

	it('go with the account and have row-level policies', () => {
		for (const t of ['lookalike_alerts', 'lookalike_alert_accounts']) {
			expect(TENANT_TABLES).toContain(t);
			expect(read('src/scripts/genRlsPolicies.mjs')).toContain(`'${t}'`);
			expect(read('src/scripts/sql/20261218_lookalike_alerts.sql')).toContain(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
		}
	});
});

describe('the emails', () => {
	it('say which contact, which wallet and when, and where to look', () => {
		const { subject, text } = renderBookLookalikes([seen()], APP, 'en');
		expect(subject).toBe('⚠️ A look-alike of "Landlord" is in your history');
		expect(text).toContain('It looks like "Landlord". In Main wallet, 2026-12-18 14:05 UTC.');
		expect(text).toContain(`${APP}/dashboard/wallets#ab-danger-title`);
		expect(read('src/components/dashboard/addressBook/DangerZone.tsx')).toContain('id="ab-danger-title"');
		expect(text).toContain(`${APP}/dashboard/alerts#lookalike-emails`);
	});

	it('money sent to one is said first, in the subject and in the text', () => {
		for (const lang of LANGS) {
			const one = renderBookLookalikes([seen(), seen({ moneySent: true })], APP, lang);
			const none = renderBookLookalikes([seen(), seen()], APP, lang);
			expect(one.subject).not.toBe(none.subject);
			expect(one.text.split('\n')[0]).not.toBe(none.text.split('\n')[0]);
		}
		expect(renderBookLookalikes([seen({ moneySent: true })], APP, 'en').text).toMatch(/^You sent money to an address that only looks like one you know\./);
	});

	it('many at once are one email of a readable length', () => {
		const { subject, text } = renderBookLookalikes(Array.from({ length: 40 }, () => seen()), APP, 'en');
		expect(subject).toContain('40 look-alike addresses');
		expect(text.match(/•/g)).toHaveLength(11);
		expect(text).toContain('and 30 more');
	});

	it('the Agentics email names no contact and no agent, and links to each agent’s page', () => {
		const { text } = renderAgentLookalikes([seen({ place: 'Secret bot', placeId: 'tin-1' }), seen({ placeId: 'tin-2' })], APP);
		expect(text).not.toMatch(/Landlord|Secret bot/);
		for (const id of ['tin-1', 'tin-2']) expect(text).toContain(`${APP}/dashboard/agentics/tins/${id}`);
		expect(text).toContain(`${APP}/dashboard/agentics/reports`);
	});

	it('never call anything safe, and carry no address in any language', () => {
		for (const lang of LANGS) {
			const texts = [
				renderBookLookalikes([seen(), seen({ contact: null, moneySent: true })], APP, lang), renderAgentLookalikes([seen()], APP),
				...(['book', 'agents'] as const).map((s) => renderLookalikeChange(s, { lines: [{ to: 'off' }], by: null, when: 'w', appBase: APP }, lang)),
			].flatMap((e) => [e.subject, e.text]);
			for (const t of [...texts, JSON.stringify(getLookalikeAlerts(lang))]) {
				expect(t).not.toMatch(/\b(safe|secure|protected)\b|segur[ao]s?\b|protegid|\bsûre?s?\b|protégé|sécurisé/i);
				expect(t).not.toMatch(/0x[0-9a-f]{6}/i);
			}
		}
	});
});

describe('the switch on the Alerts page', () => {
	const log = [{ id: 'l1', batchId: 'b', at: '2026-12-18T14:05:00.000Z', email: 'manager@shop.example', change: 'switch', itemId: null, subject: null, from: 'on', to: 'off' }];
	const draw = (lang: (typeof LANGS)[number], state: { enabled: boolean; log: typeof log } | null) =>
		renderToStaticMarkup(React.createElement(LookalikeAlertSwitchView, { t: getLookalikeAlerts(lang), lang, state, busy: false, failed: false, onChange: () => {} }));

	it('shows on or off as saved, and who changed it in every language', () => {
		expect(draw('en', null)).toContain('disabled');
		expect(draw('en', { enabled: true, log: [] })).toContain('checked');
		expect(draw('en', { enabled: true, log: [] })).not.toContain('chg-log');
		for (const lang of LANGS) expect(draw(lang, { enabled: false, log })).toMatch(/manager@shop\.example/);
		expect(draw('en', { enabled: false, log })).toContain('The email about look-alike addresses was turned off.');
	});

	it('is on the page for a signed-in account, never the demo', () => {
		expect(read('src/pages/dashboard/alerts.astro')).toContain('{!_authSess.isDemo && <LookalikeAlertSwitch client:only="react" />}');
	});

	it('only design tokens for color', () => {
		for (const f of ['src/components/lookalikeAlerts/LookalikeAlertSwitch.css', 'src/components/settingChanges/ChangeLog.css']) expect(read(f)).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
	});
});

describe('the documents say what it does', () => {
	it('the policy names what is kept, in every language, and deletion with the account', async () => {
		const policy = await import('../../src/i18n/privacyPolicy');
		const ITEM = { en: 'Look-alike addresses and alert settings:', es: 'Direcciones parecidas y ajustes de alertas:', fr: "Adresses ressemblantes et réglages d'alertes :" };
		for (const lang of LANGS) expect(policy[lang].body).toContain(`<strong>${ITEM[lang]}</strong>`);
	});

	it('the FAQ, the Agentics docs and the changelog describe the email', () => {
		expect(read('src/i18n/faq/en.ts')).toContain('The address itself is never in the email, so nobody can copy it from there');
		expect(read('src/i18n/faq/es.ts')).toContain('La dirección nunca está en el correo');
		expect(read('src/i18n/faq/fr.ts')).toContain("L'adresse n'est jamais dans l'e-mail");
		expect(read('src/pages/agentics/docs.astro')).toContain('What happens when a look-alike address sends my agent money?');
		expect(read('src/pages/changelog.astro')).toContain('Almstins now emails you when a look-alike address turns up in one of your wallets.');
	});
});
