import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');

/**
 * Deleting a row or a person on a shared sheet took several seconds to show: the page waited for
 * the delete and a reload of everything. The sheet now hides it at once, and the server moves it to
 * the Deleted list in one step. (The check-in's pins moved to monthlyCheckin.test.ts.)
 */
describe('Shared sheet deletes', () => {
  const api = read('src/pages/api/petro-tins/splits.ts');
  const sheet = read('src/components/petro-tins/SharedSheet.tsx');

  it.each([['delete_bill', 'removeSheetRow('], ['delete_person', 'removePerson('], ['delete_splits', 'removeSheet(']])('%s moves it to the Deleted list, in one step', (action, remove) => {
    const b = api.slice(api.indexOf(`if (action === '${action}')`)).split('\n  }')[0];
    expect(b).toContain(remove);
    expect(b).not.toMatch(/db\.(batch|execute)\(/);
  });

  it('hides a deleted row or person before the server answers, and checks the answer', () => {
    expect(sheet).toContain("removeNow('row', billId, { action: 'delete_bill', billId })");
    expect(sheet).toContain("removeNow('person', person.id, { action: 'delete_person', personId: person.id })");
    expect(sheet).toMatch(/deleteThing\('\/api\/petro-tins\/splits'/);
  });
});
