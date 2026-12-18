import { useEffect, useRef } from 'react';
import type { PetroTin } from './types';
import { registerTins } from '@/lib/petro-tins/register';
import SharedSheet from './SharedSheet';
import { deleteThing } from './deletedStore';
import { reloadSheets, useSheets } from './sheetsStore';
import { reloadTins } from './tinsStore';

const reloadAll = async () => { await Promise.all([reloadTins(), reloadSheets()]); };

/** The sheet has already asked "Are you sure?" (DeletePrompt.tsx). */
async function deleteSheet(id: string) {
  const saved = await deleteThing('/api/petro-tins/splits', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'delete_splits', splitsId: id }),
  });
  if (!saved.ok) alert(saved.message);
  await reloadAll();
}

/** The shared sheets, one tile each, under the register. Links to #splits open here. */
export default function SharedSheets({ tins }: { tins: PetroTin[] }) {
  const { sheets } = useSheets();
  const first = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);

  useEffect(() => {
    if (!sheets.length || scrolled.current || window.location.hash !== '#splits') return;
    scrolled.current = true;
    setTimeout(() => first.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
  }, [sheets.length]);

  if (!sheets.length) return null;
  const budgetEntries = registerTins(tins).flatMap((t) => t.entries ?? []);

  return (
    <div id="splits" className="pt-pair__sheets" ref={first}>
      {sheets.map((sheet) => (
        <section key={sheet.id} className="pt-pair__tile pt-pair__sheet" aria-label={sheet.name}>
          <SharedSheet tin={sheet} budgetEntries={budgetEntries} onRefresh={reloadAll} onRefreshSheets={reloadSheets} onDelete={deleteSheet} />
        </section>
      ))}
    </div>
  );
}
