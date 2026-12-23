import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Two faults: income marked "repeats monthly" lost the mark at every server start, because a
 * one-time correction for the is_default column ran each time; and Net Cash Flow showed no minus
 * sign when more went out than came in. Every figure here is invented.
 */
const h = vi.hoisted(() => ({ columnExists: true, ran: [] as string[] }));

vi.mock('@/lib/db', () => {
  const run = async (stmt: any) => {
    const sql = String(stmt.sql).replace(/\s+/g, ' ').trim();
    if (h.columnExists && /ADD COLUMN is_default/.test(sql)) throw new Error('column "is_default" already exists');
    h.ran.push(sql);
    return { rows: [], rowsAffected: 0 };
  };
  return { db: { execute: run, batch: async (all: any[]) => { const out = []; for (const s of all) out.push(await run(s)); return out; } } };
});
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => ({ tenantId: 'tenant-1' }) }));
vi.mock('@/lib/petroSubscription', () => ({ getPetroSubscription: async () => 'free' }));

const clears = () => h.ran.filter((s) => /UPDATE petro_tin_entries SET is_default = 0/.test(s));

/** What the first visit after a server start runs: the module is loaded fresh each time. */
async function firstVisit() {
  vi.resetModules();
  const { GET } = await import('@/pages/api/petro-tins/index');
  const res = await GET({ request: new Request('http://localhost/api/petro-tins') } as any);
  expect((res as Response).status).toBe(200);
}

beforeEach(() => { h.ran = []; });

describe('the "repeats monthly" mark on income', () => {
  it('survives a server start', async () => {
    h.columnExists = true;
    await firstVisit();
    await firstVisit();
    expect(clears()).toEqual([]);
  });

  it('stored income is set to one-time once, when the column is first added', async () => {
    h.columnExists = false;
    await firstVisit();
    expect(clears()).toHaveLength(1);
  });
});

describe('Net Cash Flow', () => {
  const read = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');
  const page = read('src/pages/dashboard/petro-tins.astro');

  it('the page writes a minus sign before the dollar sign', () => {
    const source = page.match(/const fmt {2}= (n => .*);/)![1];
    const fmt = new Function(`return ${source}`)() as (n: number) => string;
    expect([-1180, 1180.5, 0, -0].map(fmt)).toEqual(['-$1,180.00', '$1,180.50', '$0.00', '$0.00']);
  });

  it('neither place drops the sign', () => {
    expect(page).not.toContain('Math.abs(netCashflow)');
    expect(read('src/components/petro-tins/PetroTinsGrid.tsx')).not.toContain('Math.abs(net)');
  });
});
