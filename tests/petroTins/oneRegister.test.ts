import { existsSync, readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildRegister } from '@/lib/petro-tins/register';
import { nextMonth } from '@/lib/petro-tins/months';
import { dueTin, entry, tin } from './fixtures';

/**
 * Bills and register are in one place. A second box under them held the same entries; deleting it as
 * a duplicate deleted the bills and the register too (Dec 18, 2026). It is gone, and what only it
 * could do is in the two tiles.
 */
const read = (f: string) => readFileSync(`src/components/petro-tins/${f}`, 'utf8');
let MonthlyCheckin: any;
let payLink: (typed: string) => string | null;

beforeAll(async () => {
  (globalThis as any).React = React;
  MonthlyCheckin = (await import('../../src/components/petro-tins/MonthlyCheckin')).default;
  ({ payLink } = await import('../../src/components/petro-tins/BillEditor'));
});
const draw = (tins: unknown[]) => renderToStaticMarkup(React.createElement(MonthlyCheckin, { tins }));

describe('the page', () => {
  it('has no second box of the same entries, so no button there deletes the register', () => {
    expect(existsSync('src/components/petro-tins/BudgetTin.tsx')).toBe(false);
    expect(read('PetroTinsGrid.tsx')).not.toMatch(/type === 'budget'/);
  });

  it('no tile at the top can delete the register itself', () => {
    for (const f of ['MonthlyCheckin.tsx', 'BillEditor.tsx', 'RegisterTile.tsx', 'BillsAndRegister.tsx']) {
      expect(read(f), f).not.toMatch(/deleteTin|api\/petro-tins\/\$\{/);
    }
  });
});

describe('bills', () => {
  const now = new Date().toISOString().slice(0, 7);
  const home = () => { const t = dueTin(); t.entries.forEach((e) => { e.entryDate = `${now}-01`; }); return t; };

  it('each one can be edited, and there is a line to add another', () => {
    const html = draw([home()]);
    expect(html).toContain('aria-label="Edit or delete Rent"');
    expect(html).toContain('aria-label="Edit or delete Electric"');
    expect(html).toContain('placeholder="Add a bill"');
  });

  it('names the register, and asks which one, only when there are two', () => {
    expect(draw([home()])).not.toContain('Home Budget');
    expect(draw([home()])).not.toContain('Which register pays it');
    expect(draw([home(), tin({ id: 'two', name: 'Second' })])).toContain('Which register pays it');
  });

  it('next month shows once it is set up, so it can be paid early', () => {
    const t = home();
    expect(draw([t])).not.toContain('pay ahead');
    t.entries.push(entry({ id: 'n', entryDate: `${nextMonth(now)}-01`, description: 'Rent next' }));
    expect(draw([t])).toContain('pay ahead');
    expect([nextMonth('2026-12'), nextMonth('2026-01')]).toEqual(['2027-01', '2026-02']);
  });

  it('a delete is asked first, and a refused save keeps the editor open', () => {
    const src = read('BillEditor.tsx');
    expect(src).toContain('onClick={() => setAsking(true)}');
    expect(src).toContain('if (saved.ok) onClose();');
    expect(src).not.toMatch(/\bfetch\(|confirm\(/);
  });

  it('a payment link is a web address or nothing', () => {
    expect(payLink('')).toBe('');
    expect(payLink(' example.com/pay ')).toBe('https://example.com/pay');
    expect(['javascript:alert(1)', 'data:text/html,x', 'pay me', 'ftp://example.com'].map((l) => payLink(l))).toEqual([null, null, null, null]);
  });
});

describe('deposits', () => {
  it('any deposit of your own can be deleted, a repeating one too; a payback and a bill can not', () => {
    const rows = buildRegister([
      entry({ kind: 'income', isDefault: true, entryDate: '2026-12-01', createdAt: '1' }),
      entry({ id: 'copy-x', kind: 'income', isDefault: true, checked: true, paidOn: '2026-12-02' }),
      entry({ kind: 'income', isDefault: false, isPayback: true, entryDate: '2026-12-03' }),
      entry({ checked: true, paidOn: '2026-12-04' }),
    ], '2026-12-18').rows;
    expect(rows.map((r) => r.removable)).toEqual([true, true, false, false]);
  });

  it('only a deposit can be set to repeat', () => {
    expect(read('RegisterTile.tsx')).toContain("...(line.in && line.repeats ? { isDefault: true } : { oneTime: true }),");
  });
});
