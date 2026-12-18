import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { markPaid } from '@/components/petro-tins/markPaid';
import { dueTin, entry } from './fixtures';

/** What paying a bill sends, and what the page shows while the answer is on its way. */
const MONTH = '2026-12';
const ok = () => new Response(JSON.stringify({ ok: true }));
let sent: string[];

beforeEach(() => { sent = []; });
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

const server = (answer: (path: string) => Response) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    sent.push(`${init?.method ?? 'GET'} ${url}`);
    return answer(url);
  }));

describe('markPaid', () => {
  it('sends the paid mark, and nothing else while another bill is open', async () => {
    server(ok);
    expect(await markPaid(dueTin(), 'rent', true, MONTH)).toEqual({ ok: true, finished: false, warning: null });
    expect(sent).toEqual(['PATCH /api/petro-tins/entries']);
  });

  it('the last bill sets up next month, and sweeps only when the register is set to', async () => {
    server(ok);
    const home = dueTin();
    home.entries[1].checked = true;
    home.entries.push(entry({ kind: 'income', amount: 2000 }));
    expect(await markPaid(home, 'rent', true, MONTH)).toMatchObject({ ok: true, finished: true });
    expect(sent.slice(1)).toEqual(['POST /api/petro-tins/rollover']);

    sent = [];
    await markPaid({ ...home, surplusMode: 'slush' }, 'rent', true, MONTH);
    expect(sent.slice(1)).toEqual(['POST /api/petro-tins/rollover', 'POST /api/petro-tins/sweep']);
  });

  it('a refused mark is a refusal, and starts nothing else', async () => {
    server(() => new Response('{"ok":false}', { status: 500 }));
    const home = dueTin();
    home.entries[1].checked = true;
    expect(await markPaid(home, 'rent', true, MONTH)).toMatchObject({ ok: false });
    expect(sent).toHaveLength(1);
  });

  it('a follow-up that fails does not say the bill was not saved', async () => {
    server((url) => (url.endsWith('rollover') ? new Response('{"ok":false}', { status: 500 }) : ok()));
    const home = dueTin();
    home.entries[1].checked = true;
    const result = await markPaid(home, 'rent', true, MONTH);
    expect(result).toMatchObject({ ok: true, finished: true });
    expect((result as any).warning).toMatch(/^The bill is marked paid/);
  });
});

describe('changeEntry', () => {
  async function store(tins: () => unknown) {
    vi.stubGlobal('window', new EventTarget());
    server(() => new Response(JSON.stringify({ ok: true, tins: [tins()] })));
    const mod = await import('@/components/petro-tins/tinsStore');
    let shown: any[] = [];
    window.addEventListener('petro-tins-loaded', (e) => { shown = (e as CustomEvent).detail; });
    await mod.reloadTins();
    return { mod, paid: (id: string) => shown[0].entries.find((e: any) => e.id === id).checked };
  }

  it('shows the change at once and keeps it through a load that began before the save', async () => {
    const { mod, paid } = await store(dueTin); // the server still answers "not paid"
    let finish!: (v: { ok: boolean }) => void;
    const saving = mod.changeEntry('rent', { checked: true }, () => new Promise<{ ok: boolean }>((r) => { finish = r; }));
    expect(paid('rent')).toBe(true);
    await mod.reloadTins();
    expect(paid('rent')).toBe(true);
    expect(paid('electric')).toBe(false);
    finish({ ok: true });
    await saving;
    await mod.reloadTins(); // the load that follows the save ends before the page is taken away
    await Promise.resolve();
  });

  it('goes back to what the server has when the save is refused', async () => {
    const { mod, paid } = await store(dueTin);
    await mod.changeEntry('rent', { checked: true }, async () => ({ ok: false }));
    expect(paid('rent')).toBe(false);
  });

  it('a reload asked for while one is running starts another after it', async () => {
    const { mod } = await store(dueTin);
    sent = [];
    await Promise.all([mod.reloadTins(), mod.reloadTins(), mod.reloadTins()]);
    expect(sent).toHaveLength(2);
  });
});
