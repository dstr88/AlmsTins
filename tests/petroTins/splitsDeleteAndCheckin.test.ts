import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');

/**
 * Two PetroTins fixes, pinned so they don't quietly come undone.
 *
 * 1. The Monthly Bills Check-In builds its rows with innerHTML. Rules for those rows inside
 *    the page's scoped <style> block never reach them (Astro scopes the selectors to markup
 *    written in the page), so the rows showed with the browser's default look. The rules
 *    live in a plain imported stylesheet instead.
 * 2. Deleting a row or a person on a shared sheet took several seconds to show: the page
 *    waited for the delete and a reload of everything. The sheet now hides it at once, and
 *    the server runs each delete as one transaction.
 */
describe('Monthly Bills Check-In styles', () => {
  const page = read('src/pages/dashboard/petro-tins.astro');
  const css = read('src/components/petro-tins/MonthlyCheckin.css');

  it('imports MonthlyCheckin.css on the page', () => {
    expect(page).toContain("import '../../components/petro-tins/MonthlyCheckin.css';");
  });

  it('keeps no dt-monthly- rules in the page\'s scoped <style> block', () => {
    const style = page.slice(page.indexOf('<style>'), page.indexOf('</style>'));
    expect(style).not.toMatch(/\.dt-monthly-/);
  });

  it('styles the JavaScript-built rows from the stylesheet', () => {
    for (const cls of ['row', 'check', 'desc', 'tin-name', 'amount-input', 'log-btn', 'logged-badge', 'empty']) {
      expect(css).toMatch(new RegExp(`^\\.dt-monthly-${cls}[ .:{]`, 'm'));
    }
  });

  it('uses design tokens only', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });
});

describe('Shared sheet deletes', () => {
  const api = read('src/pages/api/petro-tins/splits.ts');
  const sheet = read('src/components/petro-tins/SharedSheet.tsx');

  const block = (action: string) => {
    const start = api.indexOf(`if (action === '${action}')`);
    return api.slice(start, api.indexOf('return json', start));
  };

  it.each(['delete_bill', 'delete_person'])('%s runs as one db.batch transaction', (action) => {
    const b = block(action);
    expect(b).toContain('db.batch(');
    expect(b).not.toContain('db.execute(');
  });

  it('hides a deleted row or person before the server answers, and checks the answer', () => {
    expect(sheet).toContain("removeNow('row', billId, { action: 'delete_bill', billId })");
    expect(sheet).toContain("removeNow('person', person.id, { action: 'delete_person', personId: person.id })");
    expect(sheet).toMatch(/writeToApi\('\/api\/petro-tins\/splits'/);
  });
});
