import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getSignInContext, runWithSignInContext, serviceLabelForId } from '../../src/lib/signupService';

/**
 * Each sign-in stamps the product it was headed for and the country the request came from, so the
 * owner's list of last logins can say "Verify · Singapore". Pinned here: the label for each stored
 * product id (Unknown for anything else), the country carried into the sign-in context, the stamp's
 * own write in the auth route, the list reading the two columns, and the migrations that add them.
 */

const read = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');

describe('serviceLabelForId', () => {
	it.each([
		['wallet-watcher', 'Wallet Watcher (almstins.com)'],
		['verify', 'Verify'],
		['receivables', 'Receivables'],
		['agent-vault', 'Agent Vault'],
	])('%s reads as its product', (id, label) => {
		expect(serviceLabelForId(id)).toBe(label);
	});

	it('a missing or unknown id reads Unknown', () => {
		for (const v of [null, undefined, '', 'nonsense', 'constructor', 'toString']) {
			expect(serviceLabelForId(v as any)).toBe('Unknown');
		}
	});
});

describe('the sign-in context carries the country', () => {
	it('is the country the request came from, and null when none was given', () => {
		runWithSignInContext('/verify', () => {
			expect(getSignInContext()?.country).toBe('SG');
		}, 'SG');
		runWithSignInContext('/verify', () => {
			expect(getSignInContext()?.country).toBeNull();
		});
	});
});

describe('the sign-in stamp', () => {
	const route = read('src/pages/api/auth/[...auth].ts');
	// The stamp moved out of the route's signIn callback, which runs before a new account exists
	// and never sees an emailed link's real account. tests/auth/signInRecorded.test.ts holds the
	// behavior; this holds the two statements.
	const stamp = read('src/lib/accountActivity.ts');

	it('writes the product and country in its own statement', () => {
		expect(stamp).toContain('UPDATE auth_users SET last_login_service = ?, last_login_country = ? WHERE id = ?');
		expect(stamp).toContain('getSignInContext()');
	});

	it('is separate from the last_login write, so a missing column does not stop last_login', () => {
		const service = stamp.indexOf('last_login_service = ?');
		const lastLoginOnly = stamp.indexOf('UPDATE auth_users SET last_login = ? WHERE id = ?');
		expect(service).toBeGreaterThan(-1);
		expect(lastLoginOnly).toBeGreaterThan(-1);
		expect(stamp.slice(service, lastLoginOnly)).toContain('} catch (error) {');
	});

	it('both sign-in handlers pass the request country into the context', () => {
		expect(route.match(/getClientCountry\(request\)/g)?.length).toBe(2);
	});
});

describe('the owner list', () => {
	const admin = read('src/pages/admin/index.astro');

	it('reads both columns and shows the product and country under the time', () => {
		expect(admin).toContain('u.last_login_service, u.last_login_country');
		expect(admin).toContain('serviceLabelForId(u.last_login_service)');
		expect(admin).toContain('countryName(u.last_login_country)');
	});
});

describe('the migration', () => {
	it('adds both columns to the Postgres database', () => {
		const pg = read('migrations-pg/0074_auth_last_login_service.sql');
		expect(pg).toContain('ALTER TABLE auth_users ADD COLUMN');
		expect(pg).toContain('last_login_service TEXT');
		expect(pg).toContain('last_login_country TEXT');
	});
});

describe('the account menu', () => {
	// The menu is one component (src/components/account/AccountMenu.astro); its facts are read in
	// src/lib/accountMenu.ts.
	const facts = read('src/lib/accountMenu.ts');
	const menu = read('src/components/account/AccountMenu.astro');
	it('reads the product and country of the last sign-in on its own, and shows them after the time', () => {
		expect(facts).toContain('SELECT last_login_service, last_login_country FROM auth_users WHERE id = ?');
		expect(facts).toContain('serviceLabelForId(');
		expect(facts).toContain('countryName(');
		expect(menu).toContain("{lastLogin}{facts.lastLoginPlace ? ` · ${facts.lastLoginPlace}` : ''}");
	});
});

describe('the abandoned-account outline', () => {
	// The rule moved to src/lib/personRecords.ts (the New accounts list reads the same records);
	// tests/admin/abandonedAccounts.test.ts holds it in full.
	const rule = read('src/lib/personRecords.ts');
	it('marks an account that never came back, with the records a person makes, and logs a failed check', () => {
		expect(rule).toContain("'wallets', 'transactions', 'import_transactions'");
		expect(rule).toContain("'receivables', 'receivable_claims', 'receivable_attestations', 'receivable_documents'");
		expect(rule).toContain("u.last_login::timestamp <= u.created_at::timestamp + interval '1 hour'");
		expect(rule).toContain("console.warn('[admin] abandoned-account check failed'");
		expect(read('src/components/admin/adminSection.css')).toContain('border: 1.5px solid #d33');
	});
});
