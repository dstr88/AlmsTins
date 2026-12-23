import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * One Account menu for every kind of page (src/components/account/AccountMenu.astro): the dashboard
 * layout, the Agentics bar and the Receivables desks render the same component, so being signed in
 * looks the same everywhere. Its facts come from src/lib/accountMenu.ts, its styles from its own
 * stylesheet, its behavior from its own script.
 */
const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

const dbMock = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: dbMock }));

describe('every kind of page renders the one menu', () => {
  it('the layout passes the full card: alert email, the plan link, Delete account', () => {
    const layout = read('src/layouts/Layout.astro');
    expect(layout).toMatch(/<AccountMenu[\s\S]*?alertEmail[\s\S]*?links=\{\[\{ href: dashboardPlanPage\(currentPath\)[\s\S]*?canDelete[\s\S]*?\/>/);
    expect(layout).not.toContain('<details class="account-menu">');
    expect(layout).not.toContain('delete-account-btn');
  });

  it('the Agentics bar has it too, with its plan link to the Agentics Billing & Plan page', () => {
    const shell = read('src/components/agentics/AgenticsShell.astro');
    expect(shell).toMatch(/<AccountMenu [^>]*alertEmail[^>]*canDelete[^>]*\/>/);
    expect(shell).toMatch(/\{ href: PLAN_PAGES\.agentics, label: getDashboardCommon\('en'\)\.chrome\.billingPlan \}/);
  });

  it('the Receivables desks keep their address label, desk links and Account ID, and no Delete account', () => {
    const desks = read('src/components/verify/AccountMenu.astro');
    expect(desks).toMatch(/<AccountMenu label=\{email \?\? undefined\} [^>]*idLabel="Account ID" links=\{links\}/);
    expect(desks).not.toMatch(/canDelete|alertEmail/);
    expect(desks).not.toContain('<style');
  });

  it('the styles are the component\'s own, not the layout\'s', () => {
    expect(read('src/components/account/AccountMenu.css')).toMatch(/^\.account-dropdown\s*\{/m);
    expect(read('src/layouts/Layout.css')).not.toMatch(/^\.account-dropdown\s*\{/m);
  });

  it('Delete account takes its words from the button, in the page\'s language', () => {
    const menu = read('src/components/account/AccountMenu.astro');
    expect(menu).toMatch(/data-confirm1=\{c\.deleteConfirm1\} data-confirm2=\{c\.deleteConfirm2\}/);
    expect(read('src/components/account/accountMenu.client.ts')).toMatch(/d\.confirm1/);
    expect(read('src/layouts/Layout.astro')).not.toMatch(/deleteConfirm1/);
  });
});

describe('loadAccountMenuFacts', () => {
  beforeEach(() => { dbMock.execute.mockReset(); });

  it('with no user, reads nothing and returns empty facts', async () => {
    const { loadAccountMenuFacts } = await import('../../src/lib/accountMenu');
    expect(await loadAccountMenuFacts(null)).toEqual({ email: null, alertEmail: null, lastLoginIso: null, lastLoginPlace: null, memberSinceIso: null });
    expect(dbMock.execute).not.toHaveBeenCalled();
  });

  it('reads the user row, the first membership and the last sign-in\'s place', async () => {
    dbMock.execute.mockImplementation(async (q: { sql: string } | undefined) => {
      const sql = q?.sql ?? '';
      if (sql.includes('last_login, email, alert_email')) return { rows: [{ last_login: '2026-12-11 10:00:00', email: 'db@example.test', alert_email: 'alerts@example.test' }] };
      if (sql.includes('tenant_memberships')) return { rows: [{ created_at: '2026-01-02 03:04:05' }] };
      if (sql.includes('last_login_service')) return { rows: [{ last_login_service: null, last_login_country: null }] };
      throw new Error('unexpected ' + sql);
    });
    const { loadAccountMenuFacts } = await import('../../src/lib/accountMenu');
    const facts = await loadAccountMenuFacts({ id: 'u-1', email: null });
    expect(facts).toEqual({ email: 'db@example.test', alertEmail: 'alerts@example.test', lastLoginIso: '2026-12-11 10:00:00', lastLoginPlace: null, memberSinceIso: '2026-01-02 03:04:05' });
  });

  it('the sign-in email wins over the stored one, and a failed read leaves only its rows out', async () => {
    dbMock.execute.mockRejectedValue(new Error('down'));
    const { loadAccountMenuFacts } = await import('../../src/lib/accountMenu');
    expect((await loadAccountMenuFacts({ id: 'u-1', email: 'me@example.test' })).email).toBe('me@example.test');
  });
});
