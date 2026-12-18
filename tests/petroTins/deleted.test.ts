import { readFileSync, readdirSync } from 'node:fs';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { entryText, tinKind } from '@/lib/petro-tins/deletedText';
import { DELETED_DDL } from '@/lib/petro-tins/deletedDdl';

/**
 * Deleting in PetroTins takes two steps (Donnie, Dec 18, 2026, after a sheet and a register were
 * deleted by one press each). What comes back, row by row, is checked against a real Postgres in
 * tests/pgPetroDeleted.test.ts.
 */
const read = (f: string) => readFileSync(f, 'utf8');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const API = 'src/pages/api/petro-tins';
const UI = 'src/components/petro-tins';
const ui = readdirSync(UI).filter((f) => f.endsWith('.tsx'));

beforeAll(() => { (globalThis as any).React = React; });
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('the table', () => {
  it('the migration creates what the app creates', () => {
    const sql = squash(read('migrations-pg/0096_petro_deleted.sql').replace(/^--.*$/gm, ''));
    for (const ddl of DELETED_DDL) expect(sql).toContain(squash(ddl));
  });

  it('is limited to its own account, and a copy can not be changed', () => {
    const sql = read('src/scripts/sql/20261218_petro_deleted.sql');
    expect(sql).toContain("WITH CHECK (tenant_id = current_setting('app.tenant_id', true))");
    expect(sql).toContain('GRANT SELECT, INSERT, DELETE ON petro_deleted TO almstins_web;');
    expect(read('src/lib/petro-tins/server/deleted.ts')).not.toMatch(/UPDATE petro_deleted/);
  });
});

describe('the first step', () => {
  it.each([
    ['[id].ts', 'removeTin('], ['entries.ts', 'removeEntry('], ['receipts/index.ts', 'removeReceipt('],
    ['shared-cc.ts', 'removeSharedCard('], ['splits.ts', 'removeSheet('],
  ])('%s keeps a copy of what it deletes', (file, remove) => {
    // Changing a deposit on a sheet replaces the one before it: a correction, not a delete.
    const src = read(`${API}/${file}`).replace(/if \(action === 'delete_payment'\) \{[\s\S]*?\n  \}/, '');
    expect(src).toContain(remove);
    expect(src).not.toMatch(/DELETE FROM petro_(tins|tin_entries|receipts|shared_cc|splits|splits_people|splits_bills|splits_assignments|splits_carried)\b/);
  });

  it('every delete button offers Undo, and none opens a browser box', () => {
    for (const f of ui) {
      expect(read(`${UI}/${f}`), f).not.toMatch(/\bconfirm\(|window\.confirm|method: 'DELETE' \}\);\s*onRefresh|fetch\([^)]*method: 'DELETE'/);
    }
    expect(read('src/pages/dashboard/petro-tins.astro')).not.toMatch(/\bconfirm\(|deleteTin/);
  });

  it('no line on the page still says a first delete is final', () => {
    for (const f of ui) expect(read(`${UI}/${f}`), f).not.toMatch(/can(no|')t be undone/i);
  });
});

describe('what the list says', () => {
  const entry = { kind: 'expense', amount: 84.5, description: 'Water', entryDate: '2026-12-01', isDefault: true, checked: false };
  const home = { type: 'budget', isSlush: false, name: 'Home' };
  it.each([
    [entry, home, 'Bill for December 2026'],
    [{ ...entry, checked: true }, home, 'Bill for December 2026, paid'],
    [{ ...entry, isDefault: false }, home, 'Register line, Dec 1, 2026'],
    [{ ...entry, kind: 'income' }, home, 'Deposit, Dec 1, 2026, repeats monthly'],
    [{ ...entry, kind: 'charge' }, { type: 'debt', isSlush: false, name: 'Store card' }, 'Charge on Store card, Dec 1, 2026'],
    [{ ...entry, kind: 'income' }, { type: 'budget', isSlush: true, name: 'Slush Fund' }, 'Slush Fund, Dec 1, 2026'],
  ])('%#', (e, tin, detail) => expect(entryText(e, tin)).toEqual({ name: 'Water, $84.50', detail }));

  it('a slush fund is not called a register', () => {
    expect(tinKind({ type: 'budget', isSlush: true })).toBe('slush');
    expect(tinKind(home)).toBe('register');
  });
});

describe('the page', () => {
  const item = (o = {}) => ({ id: 'd1', kind: 'sheet', name: 'House', detail: 'Shared sheet: Ann, 1 row', deletedAt: '2026-12-18 15:04:05.678', needs: null, already: null, ...o });
  const draw = async (state: unknown) => {
    vi.doMock('../../src/components/petro-tins/deletedStore', () => ({ useDeleted: () => state, bringBack: vi.fn(), deleteForever: vi.fn(), closeUndo: vi.fn() }));
    const Deleted = (await import('../../src/components/petro-tins/Deleted')).default;
    return renderToStaticMarkup(React.createElement(Deleted));
  };

  it('shows nothing when nothing has been deleted', async () => {
    expect(await draw({ items: [], last: null })).toBe('');
  });

  it('lists what was deleted, closed, with both ways out of it', async () => {
    const html = await draw({ items: [item()], last: null });
    expect(html).toContain('<summary>Deleted (1)</summary>');
    expect(html).not.toContain('<details open');
    expect(html).toMatch(/Deleted Dec 1[789], 2026/);
    expect(html).toContain('aria-label="Bring back House"');
    expect(html).toContain('aria-label="Delete House forever"');
    expect(html).not.toContain('Are you sure?');
    expect(html).not.toMatch(/delete (all|everything)|empty the list/i);
  });

  it('says what has to come back first', async () => {
    const html = await draw({ items: [item({ name: 'Ann', needs: 'House' })], last: null });
    expect(html).toContain('Bring back House first.');
    expect(html).not.toContain('aria-label="Bring back Ann"');
  });

  it('the bar names what went and offers Undo', async () => {
    const html = await draw({ items: [item()], last: { id: 'd1', name: 'House' } });
    expect(html).toMatch(/role="status".*Deleted <strong>House<\/strong>.*>Undo<\/button>/);
  });

  it('the last button asks first, and says it is for good', () => {
    const src = read(`${UI}/Deleted.tsx`);
    expect(src).toContain("onClick={() => setAsking('forever')}");
    expect(src.match(/run\(deleteForever\)/g)).toHaveLength(1);
    expect(src).toContain('after="There is no way back after this."');
  });
});

describe('Undo', () => {
  const load = async (answer: (url: string, init?: RequestInit) => [number, unknown]) => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const [status, body] = answer(url, init);
      return new Response(JSON.stringify(body), { status });
    });
    vi.doMock('react', () => ({ useSyncExternalStore: (_s: unknown, get: () => unknown) => get() }));
    vi.doUnmock('../../src/components/petro-tins/deletedStore');
    const store = await import('../../src/components/petro-tins/deletedStore');
    vi.doUnmock('react');
    return { store, win };
  };

  it('a delete offers Undo; bringing it back closes the bar and reloads the page', async () => {
    const { store, win } = await load((_u, init) => [200, init?.method === 'DELETE' ? { ok: true, deleted: { id: 'd1', name: 'Rent' } } : { ok: true, items: [] }]);
    const changed = vi.fn();
    win.addEventListener('petro-tins-changed', changed);
    await store.deleteEntry('e1');
    expect(store.useDeleted().last).toEqual({ id: 'd1', name: 'Rent' });
    expect(await store.bringBack('d1')).toEqual({ ok: true });
    expect(store.useDeleted().last).toBeNull();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('a delete the server refused says nothing was deleted, and offers no Undo', async () => {
    const { store } = await load(() => [500, { ok: false }]);
    expect(await store.deleteEntry('e1')).toEqual({ ok: false, message: expect.stringMatching(/^Nothing was deleted\./) });
    expect(store.useDeleted().last).toBeNull();
  });

  it('says what has to come back first, and keeps the bar', async () => {
    const { store } = await load((_u, init) => (init?.method === 'DELETE' ? [200, { ok: true, deleted: { id: 'd1', name: 'Ann' } }] : init?.method === 'POST' ? [409, { ok: false, error: 'needs', name: 'House' }] : [200, { ok: true, items: [] }]));
    await store.deleteEntry('e1');
    expect(await store.bringBack('d1')).toEqual({ ok: false, message: 'Bring back House first.' });
    expect(store.useDeleted().last?.id).toBe('d1');
  });
});
