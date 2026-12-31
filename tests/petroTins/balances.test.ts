import { readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BALANCES_DDL, DEBT_COLUMNS_DDL } from '@/lib/petro-tins/balancesDdl';
import type { PetroTin } from '@/components/petro-tins/types';
import { debt } from './fixtures';

/** Saving a month, and the lines it is typed on. The saving itself runs in tests/pgPetroBalances.test.ts. */
const read = (f: string) => readFileSync(f, 'utf8');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const UI = 'src/components/petro-tins';

beforeAll(() => { (globalThis as any).React = React; });

describe('the table', () => {
  it('the migration creates what the app creates, and nothing else', () => {
    const sql = squash(read('migrations-pg/0099_petro_tin_balances.sql').replace(/^--.*$/gm, ''));
    expect(sql.split(';').map((s) => s.trim()).filter(Boolean)).toEqual([...BALANCES_DDL, ...DEBT_COLUMNS_DDL].map(squash));
  });

  it('is limited to its own account', () => {
    const sql = read('src/scripts/sql/20261230_petro_tin_balances.sql');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain("USING (tenant_id = current_setting('app.tenant_id', true))");
    expect(sql).toContain("WITH CHECK (tenant_id = current_setting('app.tenant_id', true))");
  });

  it('no month is ever deleted, except with its card', () => {
    for (const f of ['src/lib/petro-tins/server/balances.ts', 'src/pages/api/petro-tins/balances.ts']) expect(read(f)).not.toMatch(/DELETE FROM/);
  });
});

describe('only the balance typed on the line counts', () => {
  it('logging an entry and editing a card do not write one', () => {
    expect(read('src/pages/api/petro-tins/entries.ts')).not.toMatch(/UPDATE petro_tins/);
    expect(read('src/pages/api/petro-tins/[id].ts')).not.toMatch(/'balance = \?'/);
  });
});

describe('the page', () => {
  const nothing = () => {};
  const draw = async (tins: PetroTin[]) => {
    vi.useFakeTimers({ now: new Date('2027-01-15T12:00:00Z') });
    try {
      const { default: Debts } = await import('@/components/petro-tins/Debts');
      return renderToStaticMarkup(React.createElement(Debts, { tins, onEdit: nothing, onDelete: nothing, onAddEntry: nothing, onRefresh: nothing }))
        .replace(/&#x27;/g, "'");
    } finally { vi.useRealTimers(); }
  };

  it('puts cards and loans in their own sections, each with its totals', async () => {
    const html = await draw([debt('Bluebird', { apr: 0.24, creditLimit: 1000 }, { '2027-01': [950, 19, 19] }), debt('Hilltop', { debtKind: 'loan', apr: 0.06, creditLimit: 5000 }, { '2027-01': [6000, null, 30] })]);
    expect(html).toContain('$950.00 owed, $19.00 a month in interest');
    expect(html).toContain('$6,000.00 owed, about $30.00 a month in interest');
    expect(html).toContain('pt-line__bar--near');
    expect(html).toContain('<b>95% of $1,000.00</b><span>$50.00 to the max</span>');
    expect(html).toContain('pt-line__bar--over');
    expect(html).toContain('$1,000.00 over the original amount');
    expect(html).toContain('placeholder="about $30.00"');
    expect(html).toContain('6.00% interest');
    expect(html).toContain('Cards, last six months');
    expect(html).toContain('Loans, last six months');
  });

  it("shows last month's balance faded, and asks for this one", async () => {
    const html = await draw([debt('Bluebird', { creditLimit: 1000 }, { '2026-12': 950 })]);
    const box = html.match(/<input[^>]*January balance[^>]*>/)![0];
    expect(box).toContain('placeholder="$950.00"');
    expect(box).toContain('value=""');
    expect(html).toContain('Enter balance');
  });

  it('a card paid in full shows no interest, and a debt with no max asks for one', async () => {
    const html = await draw([debt('Bluebird', { apr: 0.24, paysInFull: true }, { '2027-01': 100 }), debt('Hilltop', { debtKind: 'loan' }, { '2027-01': 100 })]);
    expect(html).toContain('No interest if you pay it all by the due date');
    expect(html).toContain('Add the credit limit');
    expect(html).toContain('Add the original amount');
    expect(html).toContain('Add the interest rate');
  });

  it('uses the shared colors and no styles of its own in the markup', () => {
    for (const f of ['Debts', 'DebtChart', 'DebtDetails', 'SummaryBanner']) {
      expect(read(`${UI}/${f}.css`), f).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
      expect(read(`${UI}/${f}.tsx`), f).not.toMatch(/style=\{/);
    }
  });
});
