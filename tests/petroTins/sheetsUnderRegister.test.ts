import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** The shared sheets sit under the register, and are loaded once for everything that shows them. */
const read = (f: string) => readFileSync(`src/components/petro-tins/${f}`, 'utf8');

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('where the sheets are', () => {
  it('under the register, in its half of the row, and nowhere else on the page', () => {
    const row = read('BillsAndRegister.tsx');
    const at = ['<MonthlyCheckin', 'pt-pair__side', '<RegisterTile', '<SharedSheets'].map((part) => row.indexOf(part));
    expect(at.every((n) => n > -1)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(read('PetroTinsGrid.tsx')).not.toContain('<SharedSheet');
  });

  it('a link to #splits still finds them', () => {
    expect(read('SharedSheets.tsx')).toContain('id="splits"');
    expect(read('PetroTinsGrid.tsx')).not.toContain('id="splits"');
  });
});

describe('loading them', () => {
  it('an older load that answers late does not bring back what a newer one removed', async () => {
    const answers: ((ids: string[]) => void)[] = [];
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('fetch', () => new Promise((resolve) => {
      answers.push((ids) => resolve(new Response(JSON.stringify({ ok: true, splits: ids.map((id) => ({ id })) }))));
    }));
    vi.doMock('react', () => ({ useSyncExternalStore: (_s: unknown, get: () => unknown) => get() }));
    const { reloadSheets, useSheets } = await import('@/components/petro-tins/sheetsStore');
    const older = reloadSheets();
    const newer = reloadSheets();
    answers[1](['house']);
    await newer;
    answers[0](['house', 'deleted']);
    await older;
    expect(useSheets()).toMatchObject({ loaded: true, sheets: [{ id: 'house' }] });
    vi.doUnmock('react');
  });
});
